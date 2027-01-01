import { z } from "zod";

import {
  type Day,
  type DaysResponse,
  type Exercise,
  type Goals,
  goalsSchema,
  type Health,
  healthPatchSchema,
  loginSchema,
  mealPatchSchema,
  type MyMenu,
  myMenuPatchSchema,
  myMenuSchema,
  newWorkoutSchema,
  type PlanExercises,
  planExercisesSchema,
  planSchema,
  profileSchema,
  rangeSchema,
  type Schedule,
  scheduleSchema,
  type Workout,
  workoutPatchSchema,
} from "../shared/schema.ts";
import { authenticate, createSession, LOGOUT_COOKIE, type Role } from "./auth.ts";
import { type Env, HttpError } from "./env.ts";
import {
  deleteEvent,
  disconnect,
  finishOAuth,
  isConnected,
  readCalendar,
  startOAuth,
  updateDescription,
  upsertEvent,
} from "./google.ts";
import { healthkitSchema, readHealthkit } from "./healthkit.ts";
import { fetchMenus } from "./housekeeper.ts";
import { verifyOwner } from "./owner.ts";
import { importWorkouts } from "./watch.ts";

const MAX_BODY_BYTES = 500_000;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

const readBody = async <T extends z.ZodType>(req: Request, schema: T): Promise<z.output<T>> => {
  // UTF-8 の文字数ではなく受信したバイト数を数え、上限を超える前に全本文を読み込まない。
  let text = "";
  const reader = req.body?.getReader();
  if (reader) {
    const decoder = new TextDecoder();
    let bytes = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > MAX_BODY_BYTES) {
          void reader.cancel().catch(() => undefined);
          throw new HttpError(413, "Payload too large");
        }
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
    } finally {
      reader.releaseLock();
    }
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new HttpError(400, "Invalid JSON body");
  }
  return schema.parse(value);
};

type WorkoutRow = Omit<Workout, "exercises" | "on_calendar"> & {
  exercises: string;
  on_calendar: number;
};

const toWorkout = (row: WorkoutRow): Workout => ({
  ...row,
  exercises: JSON.parse(row.exercises),
  on_calendar: row.on_calendar === 1,
});

const getWorkout = async (env: Env, id: string): Promise<Workout> => {
  const row = await env.DB.prepare("SELECT * FROM workouts WHERE id = ?")
    .bind(id)
    .first<WorkoutRow>();
  if (!row) throw new HttpError(404, "Workout not found");
  return toWorkout(row);
};

/** patch にある列だけを書く。列名は strictObject で検証済みのキーに限る。 */
const upsert = async (
  env: Env,
  table: "meals" | "health",
  key: { column: "recipe_id" | "date"; value: string },
  patch: object,
) => {
  const columns = Object.keys(patch);
  await env.DB.prepare(
    `INSERT INTO ${table} (${[key.column, ...columns].join(", ")})
     VALUES (?${", ?".repeat(columns.length)})
     ON CONFLICT (${key.column}) DO UPDATE SET ${columns.map((c) => `${c} = excluded.${c}`).join(", ")}`,
  )
    .bind(key.value, ...Object.values(patch))
    .run();
};

const listDates = (from: string, to: string): string[] => {
  const dates: string[] = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += 86_400_000) {
    dates.push(new Date(t).toISOString().slice(0, 10));
  }
  return dates;
};

const toHealth = ({ date: _date, ...health }: Health & { date: string }): Health => health;

const NO_GOALS: Goals = {
  intake_kcal: null,
  protein_g: null,
  steps: null,
  weekly_minutes: null,
  weight_kg: null,
};

const getDays = async (env: Env, from: string, to: string): Promise<DaysResponse> => {
  const [menus, workouts, health, settings] = await Promise.all([
    fetchMenus(env, from, to),
    env.DB.prepare(
      "SELECT * FROM workouts WHERE date BETWEEN ? AND ? ORDER BY start_time IS NULL, start_time, rowid",
    )
      .bind(from, to)
      .all<WorkoutRow>(),
    env.DB.prepare("SELECT * FROM health WHERE date BETWEEN ? AND ?")
      .bind(from, to)
      .all<Health & { date: string }>(),
    env.DB.prepare("SELECT key, value FROM settings WHERE key IN ('profile', 'goals')").all<{
      key: string;
      value: string;
    }>(),
  ]);
  const setting = (key: string) => settings.results.find((s) => s.key === key)?.value;
  const { results: records } = await env.DB.prepare(
    "SELECT * FROM meals WHERE recipe_id IN (SELECT value FROM json_each(?))",
  )
    .bind(JSON.stringify(menus.meals.map((m) => m.recipe_id)))
    .all<{
      recipe_id: string;
      portion: number | null;
      kcal: number | null;
      protein_g: number | null;
    }>();
  const recordById = new Map(records.map((r) => [r.recipe_id, r]));

  const days = listDates(from, to).map((date): Day => {
    const meals = menus.meals
      .filter((m) => m.date === date)
      .map(({ date: _date, ...m }) => {
        const record = recordById.get(m.recipe_id);
        return {
          ...m,
          // 作った料理は、記録が無ければ 1 人前食べたとみなす
          portion: record?.portion ?? (m.cooked ? 1 : 0),
          kcal: record?.kcal ?? null,
          protein_g: record?.protein_g ?? null,
        };
      });
    const dayWorkouts = workouts.results.filter((w) => w.date === date).map(toWorkout);
    const healthRow = health.results.find((h) => h.date === date);
    const sum = (values: number[]) => Math.round(values.reduce((a, b) => a + b, 0));
    return {
      date,
      meals,
      workouts: dayWorkouts,
      health: healthRow ? toHealth(healthRow) : null,
      intake_kcal: sum(meals.map((m) => m.portion * (m.kcal ?? 0))),
      intake_protein_g: sum(meals.map((m) => m.portion * (m.protein_g ?? 0))),
      unestimated_meals: meals.filter((m) => m.portion > 0 && m.kcal === null).length,
      burned_kcal: sum(dayWorkouts.map((w) => (w.status === "done" ? (w.kcal ?? 0) : 0))),
    };
  });
  const goals = { ...NO_GOALS, ...JSON.parse(setting("goals") ?? "{}") };
  return { profile: setting("profile") ?? "", goals, housekeeper: menus.status, days };
};

/** 指定日の「提案」を置き換える。本人が確定・実施・見送りにした運動には触れない。 */
const putPlan = async (env: Env, plan: z.output<typeof planSchema>) => {
  const rows = plan.days.flatMap((d) =>
    d.workouts.map((w) => ({
      ...w,
      id: crypto.randomUUID(),
      date: d.date,
    })),
  );
  await env.DB.batch([
    env.DB.prepare(
      "DELETE FROM workouts WHERE status = 'proposed' AND date IN (SELECT value FROM json_each(?))",
    ).bind(JSON.stringify(plan.days.map((d) => d.date))),
    env.DB.prepare(
      `INSERT INTO workouts (id, date, title, start_time, minutes, kcal, exercises, reason)
       SELECT value ->> 'id', value ->> 'date', value ->> 'title', value ->> 'start_time',
              value ->> 'minutes', value ->> 'kcal', value -> 'exercises', value ->> 'reason'
       FROM json_each(?)`,
    ).bind(JSON.stringify(rows)),
    env.DB.prepare(
      `INSERT INTO meals (recipe_id, kcal, protein_g)
       SELECT value ->> 'recipe_id', value ->> 'kcal', value ->> 'protein_g'
       FROM json_each(?) WHERE true
       ON CONFLICT (recipe_id) DO UPDATE SET kcal = excluded.kcal, protein_g = excluded.protein_g`,
    ).bind(JSON.stringify(plan.meals)),
  ]);
  return {
    workouts: rows.map(({ id, date, title }) => ({ id, date, title })),
    meals: plan.meals.length,
  };
};

const schedule = async (env: Env, id: string, at: Schedule) => {
  const workout = await getWorkout(env, id);
  if (workout.status === "done" || workout.status === "skipped") {
    throw new HttpError(409, "Workout is already finished");
  }
  const save = async () => {
    const { meta } = await env.DB.prepare(
      // 通信を待つ間に Muse が記録した実施・見送りは、予定に戻さない
      `UPDATE workouts SET status = CASE status WHEN 'proposed' THEN 'planned' ELSE status END,
         date = ?, start_time = ?, minutes = ? WHERE id = ?`,
    )
      .bind(at.date, at.start_time, at.minutes, id)
      .run();
    if (meta.changes === 0) throw new HttpError(404, "Workout not found");
  };
  // 未登録なら先に確定する。登録を待つ間に Muse の再提案で消されるのを防ぎ、登録に失敗しても予定は残る
  if (!workout.on_calendar) await save();
  try {
    if (!(await upsertEvent(env, workout, at))) return { calendar: "disconnected" };
  } catch (error) {
    console.error("[google] upsert", error);
    if (!workout.on_calendar) return { calendar: "error" };
    // 登録済みなら、カレンダーと時刻がずれないよう何も変えない
    throw new HttpError(502, "カレンダーを更新できなかったため、時刻は変えていません");
  }
  if (workout.on_calendar) await save();
  else await env.DB.prepare("UPDATE workouts SET on_calendar = 1 WHERE id = ?").bind(id).run();
  return { calendar: "ok" };
};

/** 始める前の予定の種目だけを直す。別の操作で実施・見送りになっていたら、その記録を上書きしない。 */
const putExercises = async (env: Env, id: string, { exercises, title }: PlanExercises) => {
  const { meta } = await env.DB.prepare(
    "UPDATE workouts SET exercises = ?, title = COALESCE(?, title) WHERE id = ? AND status = 'planned'",
  )
    .bind(JSON.stringify(exercises), title ?? null, id)
    .run();
  const workout = await getWorkout(env, id);
  if (meta.changes === 0) {
    throw new HttpError(409, "この運動は予定ではなくなっているため、種目は変えていません");
  }
  if (!workout.on_calendar) return { calendar: "disconnected" };
  try {
    const result = await updateDescription(env, workout, title !== undefined);
    if (result !== "gone") return { calendar: result };
  } catch (error) {
    console.error("[google] description", error);
    return { calendar: "error" };
  }
  // 確認中に日時を決め直して登録された予定の印は外さない
  await env.DB.prepare(
    "UPDATE workouts SET on_calendar = 0 WHERE id = ? AND date = ? AND start_time = ? AND minutes = ?",
  )
    .bind(id, workout.date, workout.start_time, workout.minutes)
    .run();
  return { calendar: "disconnected" };
};

/** null と省略、入力したキーの順番によらず、同じ種目として比べられる形 */
const comparable = (exercises: Exercise[]) =>
  exercises.map((e) => ({
    name: e.name,
    sets: e.sets ?? null,
    reps: e.reps ?? null,
    weight_kg: e.weight_kg ?? null,
    minutes: e.minutes ?? null,
    note: e.note ?? null,
  }));

const route = async (req: Request, env: Env, url: URL, role: Role): Promise<Response> => {
  const [resource, id, action, extra] = url.pathname.split("/").slice(2);
  if (extra !== undefined) throw new HttpError(404, "Not found");
  const key = [req.method, resource, id && ":id", action].filter(Boolean).join(" ");

  if (role === "health") {
    if (key !== "POST healthkit") throw new HttpError(403, "Not allowed for this token");
    const body = await readBody(req, healthkitSchema);
    const { days, message } = readHealthkit(body);
    for (const { date, patch } of days) {
      await upsert(env, "health", { column: "date", value: date }, patch);
    }
    const saved = await importWorkouts(env, body.workouts);
    return json({ message: saved ? `ワークアウト ${saved} 件を記録\n${message}` : message });
  }

  // Muse と本人の両方が使える操作
  switch (key) {
    case "GET days": {
      const { from, to } = rangeSchema.parse(Object.fromEntries(url.searchParams));
      return json(await getDays(env, from, to));
    }
    case "GET history": {
      const { results } = await env.DB.prepare(
        "SELECT * FROM workouts WHERE status = 'done' ORDER BY date DESC, start_time DESC, rowid DESC LIMIT 300",
      ).all<WorkoutRow>();
      return json({ workouts: results.map(toWorkout) });
    }
    case "GET workout-days": {
      const [{ results }, weight] = await Promise.all([
        env.DB.prepare(
          "SELECT date, SUM(minutes) AS minutes FROM workouts WHERE status = 'done' GROUP BY date ORDER BY date ASC",
        ).all<{ date: string; minutes: number }>(),
        env.DB.prepare("SELECT MIN(date) AS date FROM health WHERE weight_kg IS NOT NULL").first<{
          date: string | null;
        }>(),
      ]);
      const workoutFirst = results[0]?.date ?? null;
      const weightFirst = weight?.date ?? null;
      const earliest_date =
        workoutFirst && weightFirst
          ? workoutFirst < weightFirst
            ? workoutFirst
            : weightFirst
          : (workoutFirst ?? weightFirst);
      return json({ days: results, earliest_date });
    }
    case "PUT plans":
      return json(await putPlan(env, await readBody(req, planSchema)));
    case "PATCH workouts :id": {
      const { exercises, ...rest } = await readBody(req, workoutPatchSchema);
      const patch = { ...rest, ...(exercises && { exercises: JSON.stringify(exercises) }) };
      if (role === "agent" && patch.status === "planned") {
        throw new HttpError(403, "Use PUT /api/workouts/{id}/schedule to confirm a plan");
      }
      const columns = Object.keys(patch);
      const { meta } = await env.DB.prepare(
        `UPDATE workouts SET ${columns.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`,
      )
        .bind(...Object.values(patch), id)
        .run();
      if (meta.changes === 0) throw new HttpError(404, "Workout not found");
      return json({ ok: true });
    }
    case "PUT health :id": {
      const date = z.iso.date().parse(id);
      await upsert(
        env,
        "health",
        { column: "date", value: date },
        await readBody(req, healthPatchSchema),
      );
      return json({ ok: true });
    }
    case "PUT workouts :id schedule":
      return json(await schedule(env, id ?? "", await readBody(req, scheduleSchema)));
    case "GET calendar :id":
      return json(await readCalendar(env, z.iso.date().parse(id)));
  }

  if (role !== "app") throw new HttpError(403, "Not allowed for agents");
  switch (key) {
    case "GET my-menus": {
      const value = await env.DB.prepare(
        "SELECT value FROM settings WHERE key = 'my_menus'",
      ).first<string>("value");
      return json({ menus: Object.values(JSON.parse(value ?? "{}") as Record<string, MyMenu>) });
    }
    case "POST my-menus": {
      const menu = await readBody(req, myMenuSchema);
      const newId = crypto.randomUUID();
      const exercises = comparable(menu.exercises);
      const entry = JSON.stringify({ ...menu, exercises, id: newId });
      const { meta } = await env.DB.prepare(
        `
        INSERT INTO settings (key, value) VALUES ('my_menus', json_object(?, json(?)))
        ON CONFLICT(key) DO UPDATE SET value = json_set(settings.value, ?, json(?))
        WHERE (SELECT count(*) FROM json_each(settings.value)) < 30
          AND NOT EXISTS (SELECT 1 FROM json_each(settings.value)
            WHERE json_extract(value, '$.minutes') = ?
              AND json_extract(value, '$.kcal') IS ?
              AND json_extract(value, '$.exercises') = json(?)
              AND (json_array_length(json_extract(value, '$.exercises')) > 0
                OR json_extract(value, '$.title') = ?))
      `,
      )
        .bind(
          newId,
          entry,
          `$."${newId}"`,
          entry,
          menu.minutes,
          menu.kcal,
          JSON.stringify(exercises),
          menu.title,
        )
        .run();
      if (meta.changes === 0)
        throw new HttpError(409, "同じ内容は保存済みです。または上限の30件に達しています");
      return json({ id: newId }, 201);
    }
    case "PATCH my-menus :id": {
      const menuId = z.uuid().parse(id);
      const { exercises, ...rest } = await readBody(req, myMenuPatchSchema);
      const fields = Object.entries({
        ...rest,
        ...(exercises && { exercises: comparable(exercises) }),
      });
      const path = `$."${menuId}"`;
      const { meta } = await env.DB.prepare(
        `UPDATE settings SET value = json_set(value${", ?, json(?)".repeat(fields.length)})
        WHERE key = 'my_menus' AND json_type(value, ?) = 'object'`,
      )
        .bind(...fields.flatMap(([k, v]) => [`${path}.${k}`, JSON.stringify(v)]), path)
        .run();
      if (meta.changes === 0) throw new HttpError(404, "メニューが見つかりません");
      return json({ ok: true });
    }
    case "DELETE my-menus :id": {
      const path = `$."${z.uuid().parse(id)}"`;
      const { meta } = await env.DB.prepare(
        `UPDATE settings SET value = json_remove(value, ?)
        WHERE key = 'my_menus' AND json_type(value, ?) = 'object'`,
      )
        .bind(path, path)
        .run();
      if (meta.changes === 0) throw new HttpError(404, "メニューが見つかりません");
      return json({ ok: true });
    }
    case "POST workouts": {
      const w = await readBody(req, newWorkoutSchema);
      const newId = crypto.randomUUID();
      await env.DB.prepare(
        `INSERT INTO workouts (id, date, title, start_time, minutes, kcal, exercises, reason, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          newId,
          w.date,
          w.title,
          w.start_time ?? null,
          w.minutes,
          w.kcal ?? null,
          JSON.stringify(w.exercises),
          w.reason ?? null,
          w.status,
        )
        .run();
      return json({ id: newId }, 201);
    }
    case "PUT workouts :id exercises":
      return json(await putExercises(env, id ?? "", await readBody(req, planExercisesSchema)));
    case "DELETE workouts :id": {
      const workout = await getWorkout(env, id ?? "");
      if (workout.on_calendar) {
        try {
          await deleteEvent(env, workout.id);
        } catch (error) {
          console.error("[google] delete", error);
          throw new HttpError(502, "カレンダーの予定を消せなかったため、削除を中止しました");
        }
      }
      await env.DB.prepare("DELETE FROM workouts WHERE id = ?").bind(workout.id).run();
      return json({ ok: true });
    }
    case "PUT meals :id": {
      const recipeId = z.uuid().parse(id);
      await upsert(
        env,
        "meals",
        { column: "recipe_id", value: recipeId },
        await readBody(req, mealPatchSchema),
      );
      return json({ ok: true });
    }
    case "PUT profile": {
      const { profile } = await readBody(req, profileSchema);
      await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('profile', ?)")
        .bind(profile)
        .run();
      return json({ ok: true });
    }
    case "PUT goals":
      await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('goals', ?)")
        .bind(JSON.stringify(await readBody(req, goalsSchema)))
        .run();
      return json({ ok: true });
    case "GET google":
      return json({ connected: await isConnected(env) });
    case "GET google :id":
      if (id === "start") return startOAuth(env, url);
      if (id === "callback") return finishOAuth(env, req, url);
      break;
    case "DELETE google":
      await disconnect(env);
      return json({ ok: true });
    case "DELETE session":
      return json({ ok: true }, 200, { "Set-Cookie": LOGOUT_COOKIE });
  }
  throw new HttpError(404, "Not found");
};

export default {
  fetch: async (req: Request, env: Env): Promise<Response> => {
    const url = new URL(req.url);
    try {
      // 無いファイルに画面の HTML を返すと、_headers の長期キャッシュで JS として残ってしまう
      if (!url.pathname.startsWith("/api/")) throw new HttpError(404, "Not found");
      if (req.method === "POST" && url.pathname === "/api/session") {
        const result = await verifyOwner(env, await readBody(req, loginSchema));
        if (result === "mfa") return json({ mfa: true });
        return json({ mfa: false }, 200, { "Set-Cookie": await createSession(env) });
      }
      const role = await authenticate(req, env);
      if (!role) throw new HttpError(401, "Unauthorized");
      return await route(req, env, url, role);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      if (error instanceof z.ZodError) {
        const issues = error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
        return json({ error: "Invalid request", issues }, 400);
      }
      console.error("[api]", error);
      return json({ error: "Internal server error" }, 500);
    }
  },
};

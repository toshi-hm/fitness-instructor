import { z } from "zod";

import type { Exercise } from "../shared/schema.ts";
import type { Env } from "./env.ts";

/** 先頭が記録に使う名前。残りは、手入力の記録や予定と照らし合わせるための別名 */
const NAMES = {
  running: ["ランニング", "ジョギング"],
  walking: ["ウォーキング", "散歩"],
  cycling: ["サイクリング", "自転車"],
  hiking: ["ハイキング"],
  swimming: ["水泳", "スイミング"],
} as const;

const clamp = (value: number, max: number) => Math.min(max, Math.max(1, Math.round(value)));

export const watchWorkoutsSchema = z
  .array(
    z.strictObject({
      id: z.guid(),
      type: z.enum(["running", "walking", "cycling", "hiking", "swimming"]),
      /** 現地の時刻を日本時間として送る（ios/App/Payload.swift） */
      start: z.iso.datetime({ offset: true }),
      minutes: z
        .number()
        .positive()
        .transform((v) => clamp(v, 600)),
      distance_km: z.number().nonnegative().nullish(),
      kcal: z
        .number()
        .nonnegative()
        .nullish()
        .transform((v) => (v ? clamp(v, 5000) : null)),
    }),
  )
  .max(1000)
  .default([]);

interface Row {
  id: string;
  date: string;
  title: string;
  exercises: string;
  status: "proposed" | "planned" | "done";
}

/**
 * まだ取り込んでいないワークアウトを、実施済みの運動として保存し、件数を返す。
 * 同じ日の手入力の記録があれば何も変えずに結び付け、予定や提案があればそれを実施済みにする
 */
export const importWorkouts = async (env: Env, items: z.output<typeof watchWorkoutsSchema>) => {
  if (items.length === 0) return 0;
  const readCandidates = () =>
    Promise.all([
      env.DB.prepare("SELECT id, workout_id FROM imported_workouts").all<{
        id: string;
        workout_id: string;
      }>(),
      env.DB.prepare(
        `SELECT id, date, title, exercises, status FROM workouts
       WHERE status != 'skipped' AND date IN (SELECT value FROM json_each(?))`,
      )
        .bind(JSON.stringify([...new Set(items.map((w) => w.start.slice(0, 10)))]))
        .all<Row>(),
    ]);
  let [imported, existing] = await readCandidates();
  const seen = new Set(imported.results.map((r) => r.id));
  const linked = new Set(imported.results.map((r) => r.workout_id));
  let saved = 0;
  for (const w of items) {
    if (seen.has(w.id)) continue;
    seen.add(w.id);
    const date = w.start.slice(0, 10);
    const names: readonly string[] = NAMES[w.type];
    const name = NAMES[w.type][0];
    const km = w.distance_km ? Number(w.distance_km.toFixed(2)) : 0;
    const exercises = JSON.stringify([{ name, ...(km && { note: `${km}km` }) }]);
    const isNew = "NOT EXISTS (SELECT 1 FROM imported_workouts WHERE id = ?)";
    const unlinked = "NOT EXISTS (SELECT 1 FROM imported_workouts WHERE workout_id = ?)";
    // 候補が他の送信や編集で変わったら、現在の照合先を再評価する。
    // 競合が続いたときは取り込み済みとせず失敗を返すので、再送しても記録を失わない。
    let finished = false;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const same = existing.results.filter((row) => {
        if (row.date !== date || linked.has(row.id)) return false;
        const exercises: Exercise[] = JSON.parse(row.exercises);
        if (exercises.length === 0) return names.some((n) => row.title.includes(n));
        // ほかの種目もある予定は、全部を終えたとは限らない
        if (row.status !== "done" && exercises.length > 1) return false;
        return exercises.some((e) => names.includes(e.name));
      });
      const match = same.find((row) => row.status === "done") ?? same[0];
      if (!match) {
        const id = crypto.randomUUID();
        const save = env.DB.prepare(
          `INSERT INTO workouts (id, date, title, start_time, minutes, kcal, exercises, status, note)
           SELECT ?, ?, ?, ?, ?, ?, ?, 'done', 'Apple Watch の記録' WHERE ${isNew}`,
        ).bind(id, date, name, w.start.slice(11, 16), w.minutes, w.kcal, exercises, w.id);
        const link = env.DB.prepare(
          "INSERT OR IGNORE INTO imported_workouts (id, workout_id) SELECT ?, id FROM workouts WHERE id = ?",
        ).bind(w.id, id);
        const result = await env.DB.batch([save, link]);
        saved += result[0]?.meta.changes ?? 0;
        finished = true;
        break;
      }
      const wasDone = match.status === "done";
      // 「ランニング3km」のような予定の題名は、実際の距離と食い違うことがある
      const title = wasDone || !/\d\s*(?:km|㎞|キロ)/i.test(match.title) ? match.title : name;
      const update = !wasDone
        ? env.DB.prepare(
            `UPDATE workouts SET status = 'done', title = ?, minutes = ?, kcal = COALESCE(?, kcal),
             start_time = COALESCE(start_time, ?), exercises = ?
             WHERE id = ? AND date = ? AND title = ? AND exercises = ? AND status = ?
               AND ${isNew} AND ${unlinked}`,
          ).bind(
            title,
            w.minutes,
            w.kcal,
            w.start.slice(11, 16),
            exercises,
            match.id,
            match.date,
            match.title,
            match.exercises,
            match.status,
            w.id,
            match.id,
          )
        : null;
      // 同一トランザクションで、照合時の内容（予定なら更新後の内容）に一致する
      // 実施済み記録だけをリンクする。削除済みのIDも再送で復活させない。
      const linkMatch = env.DB.prepare(
        `INSERT OR IGNORE INTO imported_workouts (id, workout_id)
         SELECT ?, id FROM workouts WHERE id = ? AND date = ? AND title = ? AND exercises = ?
           AND status = 'done' AND ${unlinked}`,
      ).bind(w.id, match.id, match.date, title, wasDone ? match.exercises : exercises, match.id);
      const result = await env.DB.batch(update ? [update, linkMatch] : [linkMatch]);
      if (result[update ? 1 : 0]?.meta.changes) {
        linked.add(match.id);
        saved += update ? (result[0]?.meta.changes ?? 0) : 0;
        finished = true;
        break;
      }
      [imported, existing] = await readCandidates();
      for (const row of imported.results) {
        seen.add(row.id);
        linked.add(row.workout_id);
      }
      if (imported.results.some((row) => row.id === w.id)) {
        finished = true;
        break;
      }
    }
    if (!finished) throw new Error("Watch workout matching repeatedly conflicted");
  }
  return saved;
};

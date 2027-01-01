import { readdirSync, readFileSync } from "node:fs";

import { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, test } from "bun:test";

import { BODY_FIELDS, type BodyKey } from "../shared/body.ts";
import type { CalendarResponse, DaysResponse, MyMenu, Workout } from "../shared/schema.ts";
import type { Env } from "./env.ts";
import worker from "./index.ts";

const APP = "a".repeat(32);
const MUSE = "m".repeat(32);
const HEALTH = "h".repeat(32);
const OWNER = "22222222-2222-4222-8222-222222222222";
const LOGIN = { email: "me@example.com", password: "pw" };
const RECIPE = "11111111-1111-4111-8111-111111111111";
const DATE = "2099-01-10";
const realFetch = globalThis.fetch;

let afterSelect: ((sql: string) => Promise<void>) | null = null;

/** D1 のうち、このアプリが使う部分だけを本物の SQLite で動かす */
const createDb = (): Env["DB"] => {
  const db = new Database(":memory:");
  const migrations = new URL("../migrations/", import.meta.url);
  for (const file of readdirSync(migrations).sort()) {
    db.exec(readFileSync(new URL(file, migrations), "utf8"));
  }
  const prepare = (sql: string, args: (string | number | null)[] = []) => ({
    bind: (...next: (string | number | null)[]) => prepare(sql, next),
    all: async () => {
      const results = db.query(sql).all(...args);
      await afterSelect?.(sql);
      return { results };
    },
    first: async (column?: string) => {
      const row = db.query(sql).get(...args) as Record<string, unknown> | null;
      return row && column ? row[column] : row;
    },
    run: async () => ({ meta: db.query(sql).run(...args) }),
  });
  const batch = async (statements: ReturnType<typeof prepare>[]) => {
    db.exec("BEGIN");
    const results = [];
    for (const s of statements) results.push(await s.run());
    db.exec("COMMIT");
    return results;
  };
  return { prepare, batch } as unknown as Env["DB"];
};

let env: Env;
let cookie: string;
let calls: { method: string; url: string; body: string }[];
/** housekeeper の Supabase Auth の代役 */
let account: { id: string; factors?: object[] };
let google: (method: string, url: URL) => Response | Promise<Response>;

const call = async <T = Record<string, unknown>>(
  as: "app" | "muse" | "health" | "none",
  method: string,
  path: string,
  body?: unknown,
) => {
  const headers: Record<string, string> =
    as === "app"
      ? { Cookie: cookie }
      : as === "none"
        ? {}
        : { Authorization: `Bearer ${as === "muse" ? MUSE : HEALTH}` };
  const res = await worker.fetch(
    new Request(`https://fit.test/api/${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
    env,
  );
  return { res, status: res.status, body: (await res.json().catch(() => null)) as T };
};

const getDay = async () => {
  const { body } = await call<DaysResponse>("app", "GET", `days?from=${DATE}&to=${DATE}`);
  const day = body.days[0];
  if (!day) throw new Error("no day");
  return { ...day, housekeeper: body.housekeeper };
};

const addWorkout = async () => {
  const { body } = await call<{ id: string }>("app", "POST", "workouts", {
    date: DATE,
    title: "ラン",
    minutes: 30,
    kcal: 250,
  });
  return body.id;
};

const connectGoogle = () =>
  env.DB.prepare("INSERT INTO settings VALUES ('google_refresh_token', 'refresh')").run();

beforeEach(async () => {
  afterSelect = null;
  env = {
    DB: createDb(),
    APP_TOKEN: APP,
    MUSE_TOKEN: MUSE,
    HEALTH_TOKEN: HEALTH,
    HOUSEKEEPER_API_URL: "https://hk.test/menu-api",
    HOUSEKEEPER_TOKEN: "hkp_x",
    HOUSEKEEPER_PUBLISHABLE_KEY: "pk",
    HOUSEKEEPER_USER_ID: OWNER,
    GOOGLE_CLIENT_ID: "id",
    GOOGLE_CLIENT_SECRET: "secret",
  };
  calls = [];
  account = { id: OWNER };
  google = () => Response.json({});
  globalThis.fetch = (async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    const method = init?.method ?? "GET";
    calls.push({ method, url: input, body: String(init?.body ?? "") });
    if (url.pathname.startsWith("/auth/v1/")) {
      const body = String(init?.body ?? "");
      if (url.pathname.endsWith("/token")) {
        return body.includes('"pw"')
          ? Response.json({ access_token: "jwt" })
          : Response.json({}, { status: 400 });
      }
      if (url.pathname.endsWith("/user")) return Response.json(account);
      if (url.pathname.endsWith("/challenge")) return Response.json({ id: "challenge" });
      if (url.pathname.endsWith("/verify")) {
        return Response.json({}, { status: body.includes("123456") ? 200 : 422 });
      }
      return new Response(null, { status: 204 });
    }
    if (url.host === "hk.test") {
      const recipe = {
        id: RECIPE,
        name: "親子丼",
        servings: 2,
        ingredients: [{ name: "鶏もも肉", quantity: 300, unit: "g" }],
        cooked_at: "2099-01-10T10:00:00Z",
      };
      return Response.json({
        days: [{ date: DATE, meals: { breakfast: [], lunch: [], dinner: [recipe] } }],
      });
    }
    if (url.host === "oauth2.googleapis.com") {
      return Response.json({
        access_token: "access",
        refresh_token: "refresh",
        scope: "https://www.googleapis.com/auth/calendar.events.owned",
      });
    }
    return google(method, url);
  }) as unknown as typeof fetch;
  const { res } = await call("none", "POST", "session", LOGIN);
  cookie = (res.headers.get("Set-Cookie") ?? "").split(";")[0] ?? "";
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

test("リクエスト: 日本語を含む本文もバイト数の上限を認証前に適用する", async () => {
  const before = calls.length;
  const { status, body } = await call("none", "POST", "session", {
    ...LOGIN,
    extra: "あ".repeat(170_000),
  });
  expect(status).toBe(413);
  expect(body).toEqual({ error: "Payload too large" });
  expect(calls.length).toBe(before);
});

test("リクエスト: 長いストリームは上限を超えた時点で読み取りを中止する", async () => {
  let reads = 0;
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      reads++;
      controller.enqueue(new Uint8Array(200_000).fill(32));
      if (reads === 10) controller.close();
    },
    cancel() {
      cancelled = true;
    },
  });
  const res = await worker.fetch(
    new Request("https://fit.test/api/session", { method: "POST", body: stream }),
    env,
  );
  expect(res.status).toBe(413);
  expect(cancelled).toBe(true);
  expect(reads).toBeLessThan(10);
});

test("リクエスト: 上限ちょうどのUTF-8本文を分割しても読み取れる", async () => {
  const text = new TextEncoder().encode(JSON.stringify({ profile: "日本語" }));
  const padded = new Uint8Array(500_000).fill(32);
  padded.set(text);
  const split = text.indexOf(0xe6) + 1;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(padded.slice(0, split));
      controller.enqueue(padded.slice(split));
      controller.close();
    },
  });
  const res = await worker.fetch(
    new Request("https://fit.test/api/profile", {
      method: "PUT",
      headers: { Cookie: cookie },
      body: stream,
    }),
    env,
  );
  expect(res.status).toBe(200);
  expect(
    (await call<DaysResponse>("app", "GET", `days?from=${DATE}&to=${DATE}`)).body.profile,
  ).toBe("日本語");
});

test("認証: 未ログイン・誤ったトークン・短い秘密値を拒否する", async () => {
  expect((await call("none", "GET", `days?from=${DATE}&to=${DATE}`)).status).toBe(401);
  env.APP_TOKEN = "short";
  expect((await call("none", "POST", "session", LOGIN)).status).toBe(503);
  expect((await call("app", "GET", `days?from=${DATE}&to=${DATE}`)).status).toBe(401);
  env.MUSE_TOKEN = undefined;
  expect((await call("muse", "GET", `days?from=${DATE}&to=${DATE}`)).status).toBe(401);
});

const login = (input: object) => call("none", "POST", "session", input);

test("無いファイル: 画面の HTML も API の答えも返さず、キャッシュもさせない", async () => {
  const res = await worker.fetch(
    new Request("https://fit.test/assets/old.js", { headers: { Cookie: cookie } }),
    env,
  );
  expect(res.status).toBe(404);
  expect(res.headers.get("Cache-Control")).toBe("no-store");
});

test("ログイン: housekeeper の本人だけが入れる", async () => {
  expect((await login(LOGIN)).res.headers.get("Set-Cookie")).toContain("__Host-session=");
  expect((await login({ ...LOGIN, password: "bad" })).status).toBe(401);
  account = { id: "33333333-3333-4333-8333-333333333333" };
  const other = await login(LOGIN);
  expect(other.status).toBe(401);
  expect(other.res.headers.get("Set-Cookie")).toBeNull();
  // 確認に使ったセッションは残さない
  expect(calls.at(-1)?.url).toContain("/auth/v1/logout?scope=local");
  env.HOUSEKEEPER_USER_ID = undefined;
  expect((await login(LOGIN)).status).toBe(503);
});

test("ログイン: 2 段階認証が有効なら、正しいコードが揃うまで cookie を渡さない", async () => {
  account = { id: OWNER, factors: [{ id: "f", factor_type: "totp", status: "verified" }] };
  const first = await login(LOGIN);
  expect(first.body).toEqual({ mfa: true });
  expect(first.res.headers.get("Set-Cookie")).toBeNull();
  expect((await login({ ...LOGIN, code: "000000" })).status).toBe(401);
  expect((await login({ ...LOGIN, code: "123456" })).res.headers.get("Set-Cookie")).toBeTruthy();
  account.factors = [{ id: "f", factor_type: "phone", status: "verified" }];
  expect((await login({ ...LOGIN, code: "123456" })).status).toBe(401);
  // 設定途中の 2 段階認証は無視する
  account.factors = [{ id: "f", factor_type: "totp", status: "unverified" }];
  expect((await login(LOGIN)).body).toEqual({ mfa: false });
});

test("認証: Muse は時刻なしの確定・削除・設定・Google の接続操作ができない", async () => {
  const id = await addWorkout();
  expect((await call("muse", "PATCH", `workouts/${id}`, { status: "planned" })).status).toBe(403);
  expect((await call("muse", "DELETE", `workouts/${id}`)).status).toBe(403);
  expect((await call("muse", "PUT", "profile", { profile: "x" })).status).toBe(403);
  expect((await call("muse", "GET", "google/start")).status).toBe(403);
  expect((await call("muse", "DELETE", "google")).status).toBe(403);
});

test("カレンダー: Muse が提案を登録し、アプリで時刻を変えても予定は 1 件のまま", async () => {
  await connectGoogle();
  const { body } = await call<{ workouts: { id: string }[] }>("muse", "PUT", "plans", {
    days: [{ date: DATE, workouts: [{ title: "A", minutes: 20 }] }],
  });
  const id = body.workouts[0]?.id ?? "";
  const at = { date: DATE, start_time: "07:00", minutes: 20 };
  const first = await call("muse", "PUT", `workouts/${id}/schedule`, at);
  expect(first.body).toEqual({ calendar: "ok" });
  expect((await getDay()).workouts).toMatchObject([
    { id, status: "planned", start_time: "07:00", on_calendar: true },
  ]);
  google = (method) => new Response("{}", { status: method === "POST" ? 409 : 200 });
  await call("app", "PUT", `workouts/${id}/schedule`, { ...at, start_time: "08:00" });
  expect(calls.at(-1)).toMatchObject({ method: "PATCH" });
  expect(calls.at(-1)?.url).toEndWith(`/${id.replaceAll("-", "")}`);
  google = () =>
    Response.json({ items: [{ summary: "会議", start: { dateTime: `${DATE}T09:00:00+09:00` } }] });
  const calendar = await call<CalendarResponse>("muse", "GET", `calendar/${DATE}`);
  expect(calendar.body).toMatchObject({
    status: "ok",
    events: [{ title: "会議", start: "09:00" }],
  });
});

test("食事: 摂取 kcal は 1 人前の推定値 × 食べた量", async () => {
  expect(await getDay()).toMatchObject({ intake_kcal: 0, unestimated_meals: 1 });
  await call("muse", "PUT", "plans", { meals: [{ recipe_id: RECIPE, kcal: 700, protein_g: 35 }] });
  expect(await getDay()).toMatchObject({ intake_kcal: 700, unestimated_meals: 0 });
  await call("app", "PUT", `meals/${RECIPE}`, { portion: 1.5 });
  expect(await getDay()).toMatchObject({ intake_kcal: 1050, intake_protein_g: 53 });
});

test("食事: housekeeper が落ちていても運動は読める", async () => {
  await addWorkout();
  env.HOUSEKEEPER_API_URL = "https://down.test/menu-api";
  google = () => new Response("", { status: 500 });
  const day = await getDay();
  expect(day.housekeeper).toBe("error");
  expect(day.workouts).toHaveLength(1);
});

test("提案: 送り直すと提案だけが置き換わり、確定した運動は残る", async () => {
  await addWorkout();
  const plan = (title: string) => ({
    days: [
      {
        date: DATE,
        workouts: [{ title, minutes: 20, exercises: [{ name: "スクワット", reps: 10 }] }],
      },
    ],
  });
  await call("muse", "PUT", "plans", plan("A"));
  expect((await call("muse", "PUT", "plans", plan("B"))).status).toBe(200);
  const { workouts } = await getDay();
  expect(workouts.map((w) => [w.title, w.status])).toEqual([
    ["ラン", "planned"],
    ["B", "proposed"],
  ]);
  expect(workouts[1]?.exercises).toEqual([{ name: "スクワット", reps: 10 }]);
  expect((await call("muse", "PUT", "plans", { days: [{ date: "2099-02-31" }] })).status).toBe(400);
});

test("実施: Muse の記録が消費 kcal に入る", async () => {
  const id = await addWorkout();
  expect((await getDay()).burned_kcal).toBe(0);
  await call("muse", "PATCH", `workouts/${id}`, { status: "done", effort: 2, note: "快調" });
  const day = await getDay();
  expect(day.burned_kcal).toBe(250);
  expect(day.workouts[0]).toMatchObject({ status: "done", effort: 2, note: "快調" });
  expect((await call("muse", "PATCH", "workouts/none", { status: "done" })).status).toBe(404);
});

test("健康: 送った項目だけを更新する", async () => {
  await call("app", "PUT", `health/${DATE}`, { weight_kg: 60.5, condition: 4 });
  await call("muse", "PUT", `health/${DATE}`, { sleep_hours: 7, condition: null });
  expect((await getDay()).health).toEqual({
    weight_kg: 60.5,
    sleep_hours: 7,
    condition: null,
    note: null,
    steps: null,
    active_kcal: null,
    ...(Object.fromEntries(BODY_FIELDS.map((f) => [f.key, null])) as Record<BodyKey, null>),
  });
});

test("健康: 体重計の値を記録し、範囲の外は断る", async () => {
  const body = { weight_kg: 61, body_fat_pct: 12.4, muscle_kg: 50.8, bmr_kcal: 1445, body_age: 23 };
  expect((await call("muse", "PUT", `health/${DATE}`, body)).status).toBe(200);
  expect((await getDay()).health).toMatchObject({ ...body, bone_kg: null });
  expect((await call("app", "PUT", `health/${DATE}`, { body_fat_pct: 124 })).status).toBe(400);
  expect((await call("app", "PUT", `health/${DATE}`, { body_age: 23.5 })).status).toBe(400);
});

test("ヘルスケア: 体重計の値は、その日の最後のものを使う", async () => {
  const at = `${DATE}T07:00:00+09:00\n${DATE}T21:00:00+09:00`;
  const { body } = await call("health", "POST", "healthkit", {
    date: DATE,
    body_fat_pct: "13.0\n12.4",
    body_fat_date: at,
    bmi: "20.1\n19.94",
    bmi_date: at,
    lean_mass_kg: 53.5,
    heart_rate: "63",
    bmr_kcal: 1445,
  });
  expect(body.message).toContain("体脂肪率 12.4%");
  expect((await getDay()).health).toMatchObject({
    body_fat_pct: 12.4,
    bmi: 19.9,
    lean_mass_kg: 53.5,
    heart_rate: 63,
    bmr_kcal: 1445,
  });
});

test("運動: 実際の重量と回数を記録し、履歴は実施した分だけを新しい順に返す", async () => {
  const add = async (date: string) =>
    (
      await call<{ id: string }>("app", "POST", "workouts", {
        date,
        title: "筋トレ",
        minutes: 30,
        exercises: [{ name: "スクワット", sets: 3, reps: 12, weight_kg: 20 }],
      })
    ).body.id;
  const [old, recent] = [await add("2098-12-01"), await add(DATE)];
  await add("2099-01-12");
  const actual = [{ name: "スクワット", sets: 2, reps: 10, weight_kg: 22.5 }];
  await call("app", "PATCH", `workouts/${old}`, { status: "done" });
  await call("app", "PATCH", `workouts/${recent}`, { status: "done", exercises: actual });
  const { body } = await call<{ workouts: { id: string; exercises: object[] }[] }>(
    "muse",
    "GET",
    "history",
  );
  expect(body.workouts.map((w) => w.id)).toEqual([recent, old]);
  expect(body.workouts[0]?.exercises).toEqual(actual);
  const again = await add(DATE);
  await call("app", "PATCH", `workouts/${again}`, { status: "done" });
  const { body: after } = await call<{ workouts: { id: string }[] }>("app", "GET", "history");
  expect(after.workouts.map((w) => w.id)).toEqual([again, recent, old]);
  expect(
    (await call("app", "PATCH", `workouts/${old}`, { exercises: [{ name: "" }] })).status,
  ).toBe(400);
});

test("目標: 本人だけが変えられ、Muse も読める", async () => {
  const goals = {
    intake_kcal: 2000,
    protein_g: 90,
    steps: 8000,
    weekly_minutes: null,
    weight_kg: 58.5,
  };
  const read = async () =>
    (await call<DaysResponse>("muse", "GET", `days?from=${DATE}&to=${DATE}`)).body.goals;
  expect((await read()).steps).toBeNull();
  expect((await call("muse", "PUT", "goals", goals)).status).toBe(403);
  expect((await call("app", "PUT", "goals", { ...goals, steps: -1 })).status).toBe(400);
  await call("app", "PUT", "goals", goals);
  expect(await read()).toEqual(goals);
});

test("ヘルスケア: 専用トークンは記録を送れるだけで、読み取りも他の操作もできない", async () => {
  expect((await call("health", "GET", `days?from=${DATE}&to=${DATE}`)).status).toBe(403);
  expect((await call("health", "PUT", `health/${DATE}`, { weight_kg: 60 })).status).toBe(403);
  expect((await call("health", "GET", `calendar/${DATE}`)).status).toBe(403);
  expect((await call("muse", "POST", "healthkit", { steps: 1 })).status).toBe(403);
  env.HEALTH_TOKEN = undefined;
  expect((await call("health", "POST", "healthkit", { steps: 1 })).status).toBe(401);
});

test("運動: 同じ日に 2 回した記録は、別々に残って合計される", async () => {
  const run = { date: DATE, title: "ラン", minutes: 30, kcal: 250 };
  await call("app", "POST", "workouts", { ...run, status: "done" });
  await call("app", "POST", "workouts", { ...run, status: "done" });
  await call("app", "POST", "workouts", run);
  const day = await getDay();
  expect(day.workouts.map((w) => w.status)).toEqual(["done", "done", "planned"]);
  expect(day.burned_kcal).toBe(500);
  expect((await call("app", "POST", "workouts", { ...run, status: "skipped" })).status).toBe(400);
});

test("ヘルスケア: 空と 0 は手入力の値を消さず、届いた値だけを上書きする", async () => {
  await call("app", "PUT", `health/${DATE}`, { weight_kg: 60.5, sleep_hours: 7, note: "快調" });
  const send = (body: object) => call("health", "POST", "healthkit", { date: DATE, ...body });
  await send({ weight_kg: "", steps: "8,123 歩", active_kcal: 412.6, sleep_start: "" });
  expect((await getDay()).health).toMatchObject({
    weight_kg: 60.5,
    sleep_hours: 7,
    note: "快調",
    steps: 8123,
    active_kcal: 413,
  });
  expect((await getDay()).burned_kcal).toBe(0);
  expect((await send({ weight_kg: 0 })).body).toEqual({ message: "保存できるデータがありません" });
});

test("ヘルスケア: 読めない値だけを飛ばして知らせ、残りは保存する", async () => {
  await call("app", "PUT", `health/${DATE}`, { weight_kg: 60.5 });
  const { status, body } = await call("health", "POST", "healthkit", {
    date: DATE,
    weight_kg: "体重",
    steps: 8123,
    active_kcal: "100\n200",
  });
  expect(status).toBe(200);
  expect(body.message).toContain("歩数 8123");
  expect(body.message).toContain("体重は保存せず（20〜400 の数値でない）: 体重");
  expect(body.message).toContain("アクティブは保存せず（値が 2 件）: 100、200");
  expect((await getDay()).health).toMatchObject({
    weight_kg: 60.5,
    steps: 8123,
    active_kcal: null,
  });
});

test("ヘルスケア: 指数表記の数値を途中で切り取らずに保存する", async () => {
  await call("health", "POST", "healthkit", { date: DATE, active_kcal: 410 });
  const { status } = await call("health", "POST", "healthkit", {
    date: DATE,
    steps: "8e3",
    active_kcal: 1e-7,
  });
  expect(status).toBe(200);
  expect((await getDay()).health).toMatchObject({ steps: 8000, active_kcal: 410 });
});

test("ヘルスケア: 日付付きの空の行を無視し、残りの行を対応する日付に保存する", async () => {
  await call("health", "POST", "healthkit", { date: "2099-01-09", steps: 7000 });
  await call("health", "POST", "healthkit", { date: DATE, steps: 5500 });
  const { status, body } = await call("health", "POST", "healthkit", {
    date: DATE,
    days: 3,
    steps: ["", 8000],
    steps_date: ["2099-01-09T00:00:00+09:00", "2099-01-10T00:00:00+09:00"],
  });
  expect(status).toBe(200);
  expect(body.message).toContain("歩数 8000");
  expect((await getDay()).health?.steps).toBe(8000);
  const prior = await call<DaysResponse>("app", "GET", "days?from=2099-01-09&to=2099-01-09");
  expect(prior.body.days[0]?.health?.steps).toBe(7000);
});

test("ヘルスケア: 空欄の位置がずれている日付付きの値を別の日に保存しない", async () => {
  await call("health", "POST", "healthkit", { date: DATE, steps: 5500 });
  const { status, body } = await call("health", "POST", "healthkit", {
    date: DATE,
    days: 3,
    steps: "8000\n",
    steps_date: "\n2099-01-10T00:00:00+09:00",
  });
  expect(status).toBe(200);
  expect(body.message).toContain("ISO 8601");
  expect((await getDay()).health?.steps).toBe(5500);
});

test("ヘルスケア: 行数が異なっても日付の空欄を詰めず、余分な末尾の改行は許す", async () => {
  await call("health", "POST", "healthkit", { date: DATE, steps: 5500 });
  const send = (body: object) =>
    call("health", "POST", "healthkit", { date: DATE, days: 3, ...body });
  const past = "2099-01-09T00:00:00+09:00";
  const now = "2099-01-10T00:00:00+09:00";
  const rejected = await send({ steps: ["8000", "", "9000"], steps_date: ["", past, now, ""] });
  expect(rejected.status).toBe(200);
  expect(rejected.body.message).toContain("ISO 8601");
  expect((await getDay()).health?.steps).toBe(5500);
  const accepted = await send({ steps: "8000\n9000\n", steps_date: [past, now] });
  expect(accepted.body.message).toContain("歩数 9000");
  expect((await getDay()).health?.steps).toBe(9000);
});

test("ヘルスケア: days を付けると抜けた日も埋め、範囲の端の日は変えない", async () => {
  const past = async (date: string) =>
    (await call<DaysResponse>("app", "GET", `days?from=${date}&to=${date}`)).body.days[0]?.health;
  await call("health", "POST", "healthkit", { date: "2099-01-08", steps: 9000 });
  const send = (body: object) =>
    call("health", "POST", "healthkit", { date: DATE, days: "3", ...body });
  const { body } = await send({
    steps: "50\n7000\n8000",
    steps_date: "2099-01-08T00:00:00+09:00\n2099-01-08T15:00:00Z\n2099-01-10T00:00:00+09:00",
    weight_kg: "61\n60.2",
    weight_date: "2099-01-09T07:00:00+09:00\n2099-01-09T21:00:00+09:00",
    sleep_start: "2099-01-08T23:00:00+09:00\n2099-01-09T23:00:00+09:00",
    sleep_end: "2099-01-09T05:00:00+09:00\n2099-01-10T06:00:00+09:00",
    sleep_value: "コア\nコア",
  });
  expect(body.message).toContain("2099-01-10 に保存: 睡眠 7時間・歩数 8000");
  expect(body.message).toContain("過去 1 日分も更新");
  expect(await past("2099-01-08")).toMatchObject({ steps: 9000, sleep_hours: null });
  expect(await past("2099-01-09")).toMatchObject({ steps: 7000, weight_kg: 60.2, sleep_hours: 6 });
  const at = "2099-01-10T00:00:00+09:00";
  expect((await send({ steps: "1\n2", steps_date: `${at}\n${at}` })).body.message).toContain(
    "同じ日に値が複数",
  );
  expect((await send({ steps: "1", steps_date: "2099/01/10" })).body.message).toContain("ISO 8601");
  expect((await getDay()).health?.steps).toBe(8000);
});

test("ヘルスケア: iPhone アプリの形（30 日分を days 31 で送る）で、手で入れた歩数を置き換える", async () => {
  await call("app", "PUT", `health/${DATE}`, { steps: 11007 });
  expect((await getDay()).health?.steps).toBe(11007);
  const dates = Array.from({ length: 30 }, (_, i) =>
    new Date(Date.parse(DATE) - i * 86_400_000).toISOString().slice(0, 10),
  );
  const { body } = await call("health", "POST", "healthkit", {
    date: DATE,
    days: 31,
    steps: dates.map((_, i) => 5602 + i).join("\n"),
    steps_date: dates.map((d) => `${d}T12:00:00+09:00`).join("\n"),
    active_kcal: "",
    active_date: "",
  });
  expect(body.message).toContain(`過去 29 日分も更新（${dates[29]} から）`);
  expect((await getDay()).health?.steps).toBe(5602);
});

test("ヘルスケア: 睡眠は重なりと覚醒を除き、前日 18 時からの分だけを数える", async () => {
  const sleep = (rows: [string, string, string][]) =>
    call("health", "POST", "healthkit", {
      date: DATE,
      sleep_start: rows.map((r) => r[0]).join("\n"),
      sleep_end: rows.map((r) => r[1]).join("\n"),
      sleep_value: rows.map((r) => r[2]).join("\n"),
    });
  const { body } = await sleep([
    ["2099-01-09T01:00:00+09:00", "2099-01-09T07:00:00+09:00", "コア"],
    ["2099-01-10T01:00:00+09:00", "2099-01-10T06:00:00+09:00", "Core"],
    ["2099-01-09T23:00:00+09:00", "2099-01-10T02:00:00+09:00", "睡眠"],
    ["2099-01-10T06:00:00+09:00", "2099-01-10T06:30:00+09:00", "覚醒"],
    ["2099-01-09T22:00:00+09:00", "2099-01-10T08:00:00+09:00", "In Bed"],
    ["2099-01-10T08:00:00+09:00", "2099-01-10T09:00:00+09:00", "なにか"],
  ]);
  expect((await getDay()).health?.sleep_hours).toBe(7);
  expect(body.message).toContain("数えなかった種類: なにか");
  expect((await sleep([["2099/01/10 1:00", "2099/01/10 6:00", "コア"]])).status).toBe(400);
});

test("ヘルスケア: 睡眠の開始・終了・種類が別行にある場合は組み合わせない", async () => {
  await call("app", "PUT", `health/${DATE}`, { sleep_hours: 6 });
  const { status } = await call("health", "POST", "healthkit", {
    date: DATE,
    sleep_start: ["2099-01-09T23:00:00+09:00", ""],
    sleep_end: ["", "2099-01-10T07:00:00+09:00"],
    sleep_value: ["睡眠", ""],
  });
  expect(status).toBe(400);
  expect((await getDay()).health?.sleep_hours).toBe(6);
});

test("ヘルスケア: 睡眠の対応する空行と余分な末尾改行は無視する", async () => {
  const { status } = await call("health", "POST", "healthkit", {
    date: DATE,
    sleep_start: "2099-01-09T23:00:00+09:00\n\n2099-01-10T04:00:00+09:00\n",
    sleep_end: ["2099-01-10T02:00:00+09:00", "", "2099-01-10T07:00:00+09:00"],
    sleep_value: ["睡眠", "", "コア"],
  });
  expect(status).toBe(200);
  expect((await getDay()).health?.sleep_hours).toBe(6);
});

test("カレンダー: 日付をまたぐ終了時刻で登録し、再登録は更新になる", async () => {
  await connectGoogle();
  const id = await addWorkout();
  const at = { date: DATE, start_time: "23:45", minutes: 30 };
  expect((await call("app", "PUT", `workouts/${id}/schedule`, at)).body).toEqual({
    calendar: "ok",
  });
  expect(JSON.parse(calls.at(-1)?.body ?? "")).toMatchObject({
    id: id.replaceAll("-", ""),
    start: { dateTime: "2099-01-10T23:45:00+09:00" },
    end: { dateTime: "2099-01-11T00:15:00+09:00" },
  });
  google = (method) => new Response("{}", { status: method === "POST" ? 409 : 200 });
  await call("app", "PUT", `workouts/${id}/schedule`, at);
  expect(calls.at(-1)?.method).toBe("PATCH");
});

test("カレンダー: 色・通知・場所は指定した項目だけを送る", async () => {
  await connectGoogle();
  const id = await addWorkout();
  const at = { date: DATE, start_time: "07:00", minutes: 30 };
  const put = async (options: object) => {
    const { status } = await call("muse", "PUT", `workouts/${id}/schedule`, { ...at, ...options });
    return { status, event: JSON.parse(calls.at(-1)?.body ?? "") };
  };
  expect(
    (await put({ color: "tomato", reminder_minutes: 10, location: "ジム" })).event,
  ).toMatchObject({
    colorId: "11",
    location: "ジム",
    reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 10 }] },
  });
  const { event } = await put({ reminder_minutes: null });
  expect(event.reminders).toEqual({ useDefault: false, overrides: [] });
  expect(event).not.toHaveProperty("colorId");
  expect(event).not.toHaveProperty("location");
  expect((await put({})).event).not.toHaveProperty("reminders");
  expect(
    (await call("muse", "PUT", `workouts/${id}/schedule`, { ...at, color: "red" })).status,
  ).toBe(400);
});

test("カレンダー: 失敗時、未登録なら予定を残し、登録済みなら時刻を変えない", async () => {
  await connectGoogle();
  const id = await addWorkout();
  const put = (start_time: string) =>
    call("app", "PUT", `workouts/${id}/schedule`, { date: DATE, start_time, minutes: 30 });
  google = () => new Response("", { status: 500 });
  expect((await put("07:00")).body).toEqual({ calendar: "error" });
  expect((await getDay()).workouts[0]).toMatchObject({ start_time: "07:00", on_calendar: false });
  google = () => Response.json({});
  await put("08:00");
  google = () => new Response("", { status: 500 });
  expect((await put("09:00")).status).toBe(502);
  expect((await getDay()).workouts[0]).toMatchObject({ start_time: "08:00", on_calendar: true });
  expect((await call("app", "DELETE", `workouts/${id}`)).status).toBe(502);
  expect((await getDay()).workouts).toHaveLength(1);
});

const EXERCISES = [{ name: "スクワット", reps: 12, sets: 3 }];

test("予定の種目を直す: 種目だけを変え、本人だけが使え、カレンダー未登録なら Google に送らない", async () => {
  await connectGoogle();
  const id = await addWorkout();
  const path = `workouts/${id}/exercises`;
  expect((await call("muse", "PUT", path, { exercises: EXERCISES })).status).toBe(403);
  expect((await call("app", "PUT", path, {})).status).toBe(400);
  expect((await call("app", "PUT", path, { exercises: EXERCISES, minutes: 5 })).status).toBe(400);
  const before = (await getDay()).workouts[0];
  calls = [];
  expect((await call("app", "PUT", path, { exercises: EXERCISES })).body).toEqual({
    calendar: "disconnected",
  });
  expect(calls).toEqual([]);
  expect((await getDay()).workouts).toEqual([{ ...before, exercises: EXERCISES } as Workout]);
  const missing = `workouts/${crypto.randomUUID()}/exercises`;
  expect((await call("app", "PUT", missing, { exercises: EXERCISES })).status).toBe(404);
});

test("予定の種目を直す: 別の操作で実施済み・見送りになっていたら 409 で、記録を変えない", async () => {
  await connectGoogle();
  const id = await addWorkout();
  await call("app", "PUT", `workouts/${id}/schedule`, {
    date: DATE,
    start_time: "07:00",
    minutes: 30,
  });
  for (const status of ["done", "skipped"]) {
    const actual = { status, effort: 3, exercises: [{ name: "スクワット", reps: 4, sets: 1 }] };
    await call("muse", "PATCH", `workouts/${id}`, actual);
    calls = [];
    const saved = await call("app", "PUT", `workouts/${id}/exercises`, { exercises: EXERCISES });
    expect(saved.status).toBe(409);
    expect(saved.body.error).toContain("予定ではなくなっている");
    expect(calls).toEqual([]);
    expect((await getDay()).workouts[0]).toMatchObject(actual);
  }
  // 実施済みの記録の編集は今までどおり
  await call("app", "PATCH", `workouts/${id}`, { status: "done", exercises: EXERCISES });
  expect((await getDay()).workouts[0]).toMatchObject({ status: "done", exercises: EXERCISES });
});

test("予定の種目を直す: カレンダーには説明文だけを送り、日時を戻さず、失敗してもやり直せる", async () => {
  await connectGoogle();
  const id = await addWorkout();
  const at = { date: DATE, start_time: "07:00", minutes: 30 };
  await call("app", "PUT", `workouts/${id}/schedule`, at);
  // 編集画面を開いたあとに、別の場所で日時を変えた
  const moved = { ...at, start_time: "10:00", minutes: 60 };
  await call("muse", "PUT", `workouts/${id}/schedule`, moved);
  const save = () => call("app", "PUT", `workouts/${id}/exercises`, { exercises: EXERCISES });
  const saved = { ...moved, status: "planned", exercises: EXERCISES, on_calendar: true };

  google = () => new Response("", { status: 500 });
  expect((await save()).body).toEqual({ calendar: "error" });
  expect((await getDay()).workouts[0]).toMatchObject(saved);

  google = () => Response.json({ status: "confirmed" });
  calls = [];
  expect((await save()).body).toEqual({ calendar: "ok" });
  const sent = calls.filter((c) => c.url.includes("/calendar/v3/"));
  expect(sent.map((c) => c.method)).toEqual(["PATCH"]);
  expect(JSON.parse(sent[0]?.body ?? "")).toEqual({ description: "・スクワット 12回 3セット" });
  expect((await getDay()).workouts).toEqual([expect.objectContaining(saved)]);

  // 距離を直して題名が変わったときは、題名も送る
  calls = [];
  const run = { title: "ランニング2km", exercises: [{ name: "ランニング", note: "2km" }] };
  await call("app", "PUT", `workouts/${id}/exercises`, run);
  const event = calls.find((c) => c.url.includes("/calendar/v3/"));
  expect(JSON.parse(event?.body ?? "")).toEqual({
    summary: "🏃 ランニング2km",
    description: "・ランニング 2km",
  });
  expect((await getDay()).workouts[0]).toMatchObject({ ...moved, ...run });
});

test("予定の種目を直す: Google 側で消された予定は復活させず、登録済みの印を外す", async () => {
  await connectGoogle();
  const at = { date: DATE, start_time: "07:00", minutes: 30 };
  const id = await addWorkout();
  for (const gone of [
    () => new Response("", { status: 404 }),
    () => new Response("", { status: 410 }),
    () => Response.json({ status: "cancelled" }),
  ]) {
    google = () => Response.json({});
    await call("app", "PUT", `workouts/${id}/schedule`, at);
    google = gone;
    calls = [];
    const saved = await call("app", "PUT", `workouts/${id}/exercises`, { exercises: EXERCISES });
    expect(saved.body).toEqual({ calendar: "disconnected" });
    expect(calls.filter((c) => c.method === "POST" && c.url.includes("/calendar/v3/"))).toEqual([]);
    expect((await getDay()).workouts[0]).toMatchObject({
      ...at,
      status: "planned",
      exercises: EXERCISES,
      on_calendar: false,
    });
  }
});

test("カレンダー: Google 側の変更と削除を取り込む", async () => {
  await connectGoogle();
  const id = await addWorkout();
  await call("app", "PUT", `workouts/${id}/schedule`, {
    date: DATE,
    start_time: "07:00",
    minutes: 30,
  });
  const moved = {
    start: { dateTime: "2099-01-09T23:00:00Z" },
    end: { dateTime: "2099-01-09T23:45:00Z" },
  };
  google = (_method, url) =>
    url.pathname.endsWith("/events")
      ? Response.json({ items: [{ summary: "会議", ...moved }] })
      : Response.json(moved);
  const { body } = await call<CalendarResponse>("app", "GET", `calendar/${DATE}`);
  expect(body).toEqual({
    status: "ok",
    changed: true,
    events: [{ title: "会議", start: "08:00", end: "08:45" }],
  });
  expect((await getDay()).workouts[0]).toMatchObject({ start_time: "08:00", minutes: 45 });
  google = (_method, url) =>
    url.pathname.endsWith("/events") ? Response.json({}) : Response.json({ status: "cancelled" });
  const deleted = await call<CalendarResponse>("app", "GET", `calendar/${DATE}`);
  expect(deleted.body.changed).toBe(true);
  expect((await getDay()).workouts[0]).toMatchObject({ status: "planned", on_calendar: false });
});

test("カレンダー: 空のページも含めて次のページから他の予定を読む", async () => {
  await connectGoogle();
  const pages: (string | null)[] = [];
  google = (_method, url) => {
    const token = url.searchParams.get("pageToken");
    pages.push(token);
    expect(url.searchParams.get("timeZone")).toBe("Asia/Tokyo");
    expect(url.searchParams.get("singleEvents")).toBe("true");
    if (token === null) return Response.json({ items: [], nextPageToken: "page-2" });
    if (token === "page-2")
      return Response.json({
        items: [
          { summary: "運動", extendedProperties: { private: { app: "fitness-instructor" } } },
        ],
        nextPageToken: "page-3",
      });
    return Response.json({ items: [{ summary: "会議" }] });
  };
  const { body } = await call<CalendarResponse>("app", "GET", `calendar/${DATE}`);
  expect(body).toEqual({
    status: "ok",
    changed: false,
    events: [{ title: "会議", start: null, end: null }],
  });
  expect(pages).toEqual([null, "page-2", "page-3"]);
});

test("カレンダー: 一覧の取得に失敗しても取り込んだ運動の変更を通知する", async () => {
  await connectGoogle();
  const id = await addWorkout();
  await call("app", "PUT", `workouts/${id}/schedule`, {
    date: DATE,
    start_time: "07:00",
    minutes: 30,
  });
  google = (_method, url) =>
    url.pathname.endsWith("/events")
      ? new Response("", { status: 500 })
      : Response.json({
          start: { dateTime: "2099-01-10T08:00:00+09:00" },
          end: { dateTime: "2099-01-10T08:45:00+09:00" },
        });
  const { body } = await call<CalendarResponse>("app", "GET", `calendar/${DATE}`);
  expect(body).toEqual({ status: "error", changed: true, events: [] });
  expect((await getDay()).workouts[0]).toMatchObject({ start_time: "08:00", minutes: 45 });
});

test("カレンダー: 途中のページ取得に失敗したら不完全な予定一覧を返さない", async () => {
  await connectGoogle();
  google = (_method, url) =>
    url.searchParams.get("pageToken") === null
      ? Response.json({ items: [{ summary: "一部の予定" }], nextPageToken: "page-2" })
      : new Response("", { status: 500 });
  const { body } = await call<CalendarResponse>("app", "GET", `calendar/${DATE}`);
  expect(body).toEqual({ status: "error", changed: false, events: [] });
});

test("カレンダー: 次のページトークンが繰り返されたら読み取りを止める", async () => {
  await connectGoogle();
  let requests = 0;
  google = () => {
    requests++;
    return Response.json({ items: [], nextPageToken: "repeat" });
  };
  const { body } = await call<CalendarResponse>("app", "GET", `calendar/${DATE}`);
  expect(body).toEqual({ status: "error", changed: false, events: [] });
  expect(requests).toBe(2);
});

test("カレンダー: 多すぎるページは通信上限の前にエラーにする", async () => {
  await connectGoogle();
  let requests = 0;
  google = () => Response.json({ items: [], nextPageToken: String(++requests) });
  const { body } = await call<CalendarResponse>("app", "GET", `calendar/${DATE}`);
  expect(body).toEqual({ status: "error", changed: false, events: [] });
  expect(requests).toBe(20);
});

test("Google OAuth: state が一致したときだけトークンを保存する", async () => {
  const { res } = await call("app", "GET", "google/start");
  const state = new URL(res.headers.get("Location") ?? "").searchParams.get("state");
  expect((await call("app", "GET", `google/callback?code=c&state=${state}`)).status).toBe(400);
  cookie += `; __Host-oauth-state=${state}`;
  const done = await call("app", "GET", `google/callback?code=c&state=${state}`);
  expect(done.res.headers.get("Location")).toBe("/?google=connected");
  expect((await call("app", "GET", "google")).body).toEqual({ connected: true });
  // どの API からもトークンは読めない
  expect(JSON.stringify(await getDay())).not.toContain("refresh");
});

test("カレンダー: 登録待ちの間に Muse が再提案しても、確定した運動は消えない", async () => {
  await connectGoogle();
  const plan = { days: [{ date: DATE, workouts: [{ title: "A", minutes: 20 }] }] };
  await call("muse", "PUT", "plans", plan);
  const id = (await getDay()).workouts[0]?.id;
  google = async () => {
    await call("muse", "PUT", "plans", { days: [{ date: DATE, workouts: [] }] });
    return Response.json({});
  };
  const at = { date: DATE, start_time: "07:00", minutes: 20 };
  await call("app", "PUT", `workouts/${id}/schedule`, at);
  expect((await getDay()).workouts).toMatchObject([{ id, status: "planned", on_calendar: true }]);
});

test("カレンダー: 取り込み中にアプリで変えた時刻は上書きされない", async () => {
  await connectGoogle();
  const id = await addWorkout();
  const at = { date: DATE, start_time: "07:00", minutes: 30 };
  await call("app", "PUT", `workouts/${id}/schedule`, at);
  google = async (method, url) => {
    if (method !== "GET") return Response.json({});
    if (url.pathname.endsWith("/events")) return Response.json({});
    await call("app", "PUT", `workouts/${id}/schedule`, { ...at, start_time: "11:00" });
    return Response.json({
      start: { dateTime: "2099-01-10T10:00:00+09:00" },
      end: { dateTime: "2099-01-10T10:30:00+09:00" },
    });
  };
  const { body } = await call<CalendarResponse>("app", "GET", `calendar/${DATE}`);
  expect(body.changed).toBe(false);
  expect((await getDay()).workouts[0]?.start_time).toBe("11:00");
});

test("カレンダー: 取り込み中に記録した実施は古い予定の日時で上書きしない", async () => {
  await connectGoogle();
  const id = await addWorkout();
  const at = { date: DATE, start_time: "07:00", minutes: 30 };
  await call("app", "PUT", `workouts/${id}/schedule`, at);
  google = async (method, url) => {
    if (method !== "GET" || url.pathname.endsWith("/events")) return Response.json({});
    await call("muse", "PATCH", `workouts/${id}`, { status: "done" });
    return Response.json({
      start: { dateTime: "2099-01-10T10:00:00+09:00" },
      end: { dateTime: "2099-01-10T10:45:00+09:00" },
    });
  };
  const { body } = await call<CalendarResponse>("app", "GET", `calendar/${DATE}`);
  expect(body.changed).toBe(false);
  expect((await getDay()).workouts[0]).toMatchObject({
    status: "done",
    start_time: "07:00",
    minutes: 30,
  });
});

test("カレンダー: 取り込み中に接続を解除した運動は変更しない", async () => {
  await connectGoogle();
  const id = await addWorkout();
  const at = { date: DATE, start_time: "07:00", minutes: 30 };
  await call("app", "PUT", `workouts/${id}/schedule`, at);
  google = async (method, url) => {
    if (method !== "GET" || url.pathname.endsWith("/events")) return Response.json({});
    await call("app", "DELETE", "google");
    return Response.json({
      start: { dateTime: "2099-01-10T10:00:00+09:00" },
      end: { dateTime: "2099-01-10T10:45:00+09:00" },
    });
  };
  const { body } = await call<CalendarResponse>("app", "GET", `calendar/${DATE}`);
  expect(body.changed).toBe(false);
  expect((await getDay()).workouts[0]).toMatchObject({
    on_calendar: false,
    start_time: "07:00",
    minutes: 30,
  });
});

test("カレンダー: 運動の入力範囲外の時間は取り込まない", async () => {
  await connectGoogle();
  const id = await addWorkout();
  const at = { date: DATE, start_time: "07:00", minutes: 30 };
  await call("app", "PUT", `workouts/${id}/schedule`, at);
  google = (_method, url) =>
    url.pathname.endsWith("/events")
      ? Response.json({ items: [{ summary: "会議" }] })
      : Response.json({
          start: { dateTime: "2099-01-10T07:00:00+09:00" },
          end: { dateTime: "2099-01-10T20:00:00+09:00" },
        });
  const { body } = await call<CalendarResponse>("app", "GET", `calendar/${DATE}`);
  expect(body).toMatchObject({ status: "ok", changed: false });
  expect((await getDay()).workouts[0]).toMatchObject({ start_time: "07:00", minutes: 30 });
});

test("カレンダー: 時刻の更新中に Muse が記録した実施は、予定に戻らない", async () => {
  await connectGoogle();
  const id = await addWorkout();
  const at = { date: DATE, start_time: "07:00", minutes: 30 };
  await call("app", "PUT", `workouts/${id}/schedule`, at);
  google = async () => {
    await call("muse", "PATCH", `workouts/${id}`, { status: "done" });
    return Response.json({});
  };
  await call("app", "PUT", `workouts/${id}/schedule`, { ...at, start_time: "08:00" });
  expect((await getDay()).workouts[0]).toMatchObject({ status: "done", start_time: "08:00" });
});

test("カレンダー: 削除の取り込み中に予定し直した運動は、登録済みのまま残る", async () => {
  await connectGoogle();
  const id = await addWorkout();
  const at = { date: DATE, start_time: "07:00", minutes: 30 };
  await call("app", "PUT", `workouts/${id}/schedule`, at);
  google = async (method, url) => {
    if (method !== "GET" || url.pathname.endsWith("/events")) return Response.json({});
    await call("app", "PUT", `workouts/${id}/schedule`, { ...at, start_time: "11:00" });
    return Response.json({ status: "cancelled" });
  };
  const { body } = await call<CalendarResponse>("app", "GET", `calendar/${DATE}`);
  expect(body.changed).toBe(false);
  expect((await getDay()).workouts[0]).toMatchObject({ start_time: "11:00", on_calendar: true });
});

test("カレンダー: 接続を解除すると登録済みの印も外れる", async () => {
  await connectGoogle();
  const id = await addWorkout();
  await call("app", "PUT", `workouts/${id}/schedule`, {
    date: DATE,
    start_time: "07:00",
    minutes: 30,
  });
  await call("app", "DELETE", "google");
  expect((await getDay()).workouts[0]).toMatchObject({ status: "planned", on_calendar: false });
  expect((await call("app", "DELETE", `workouts/${id}`)).status).toBe(200);
});

const RUN = {
  id: "AAAAAAAA-1111-4111-8111-111111111111",
  type: "running",
  start: `${DATE}T07:05:30+09:00`,
  minutes: 31.6,
  distance_km: 6.018,
  kcal: 402.4,
};
const sendRuns = (...workouts: object[]) =>
  call("health", "POST", "healthkit", { date: DATE, steps: 100, workouts });

test("ワークアウト: 実施済みの運動になり、送り直しても編集や削除を戻さない", async () => {
  expect((await sendRuns(RUN)).body.message).toContain("ワークアウト 1 件を記録");
  const [run] = (await getDay()).workouts;
  expect(run).toMatchObject({
    title: "ランニング",
    status: "done",
    start_time: "07:05",
    minutes: 32,
    kcal: 402,
    exercises: [{ name: "ランニング", note: "6.02km" }],
  });
  await call("app", "PATCH", `workouts/${run?.id}`, { title: "朝ラン" });
  expect((await sendRuns(RUN)).body.message).not.toContain("ワークアウト");
  expect((await getDay()).workouts.map((w) => w.title)).toEqual(["朝ラン"]);
  await call("app", "DELETE", `workouts/${run?.id}`);
  await sendRuns(RUN);
  expect((await getDay()).workouts).toEqual([]);
});

test("ワークアウト: 手入力の記録は変えずに重複を防ぎ、同じ日の2本目は追加する", async () => {
  await call("app", "POST", "workouts", {
    date: DATE,
    title: "ランニング",
    minutes: 30,
    status: "done",
    exercises: [{ name: "ランニング", note: "6km" }],
  });
  await sendRuns(RUN);
  const before = (await getDay()).workouts;
  expect(before).toHaveLength(1);
  expect(before[0]).toMatchObject({ minutes: 30, exercises: [{ note: "6km" }] });
  await sendRuns(RUN, { ...RUN, id: RUN.id.replace("A", "B"), distance_km: null, kcal: null });
  expect((await getDay()).workouts).toHaveLength(2);
});

test("ワークアウト: 同じ種目だけの予定は実施済みにし、ほかの種目もある予定には触れない", async () => {
  for (const names of [["ランニング"], ["スクワット", "ランニング"]]) {
    await call("app", "POST", "workouts", {
      date: DATE,
      title: "ランニング3km",
      minutes: 20,
      exercises: names.map((name) => ({ name })),
    });
  }
  await sendRuns(RUN, { ...RUN, id: RUN.id.replace("A", "B"), type: "cycling", minutes: 900 });
  const found = (await getDay()).workouts.map((w) => [w.title, w.status, w.minutes]);
  expect(found.toSorted()).toEqual(
    [
      ["ランニング", "done", 32],
      ["サイクリング", "done", 600],
      ["ランニング3km", "planned", 20],
    ].toSorted(),
  );
});

test.each(["planned", "done"] as const)(
  "ワークアウト: 同じ記録を照合した同時送信でも別の実施を落とさない (%s)",
  async (status) => {
    await call("app", "POST", "workouts", {
      date: DATE,
      title: "ランニング",
      minutes: 20,
      status,
      exercises: [{ name: "ランニング" }],
    });
    const second = { ...RUN, id: RUN.id.replace("A", "B"), minutes: 45 };
    // 外側の送信が照合候補を読んだ後に、別のワークアウトの送信が完了する。
    afterSelect = async (sql) => {
      if (!sql.includes("SELECT id, date, title, exercises, status FROM workouts")) return;
      afterSelect = null;
      expect((await sendRuns(second)).status).toBe(200);
    };
    expect((await sendRuns(RUN)).status).toBe(200);
    const before = (await getDay()).workouts;
    expect(before).toHaveLength(2);
    expect(before.map((w) => w.minutes).toSorted()).toEqual(
      (status === "planned" ? [32, 45] : [20, 32]).toSorted(),
    );
    // 2つの HealthKit ID はそれぞれ記録済みとなり、再送で増えない。
    await sendRuns(RUN, second);
    expect((await getDay()).workouts).toHaveLength(2);
  },
);

test("ワークアウト: 同じ HealthKit ID の同時送信では1件だけ保存する", async () => {
  await call("app", "POST", "workouts", {
    date: DATE,
    title: "ランニング",
    minutes: 20,
    exercises: [{ name: "ランニング" }],
  });
  afterSelect = async (sql) => {
    if (!sql.includes("SELECT id, date, title, exercises, status FROM workouts")) return;
    afterSelect = null;
    expect((await sendRuns(RUN)).status).toBe(200);
  };
  expect((await sendRuns(RUN)).body.message).not.toContain("ワークアウト");
  expect((await getDay()).workouts).toMatchObject([{ status: "done", minutes: 32 }]);
  expect((await sendRuns(RUN)).body.message).not.toContain("ワークアウト");
});

test.each(["planned", "done"] as const)(
  "ワークアウト: 照合直後に種目を手入力で変更した記録を上書きしない (%s)",
  async (status) => {
    const { body } = await call<{ id: string }>("app", "POST", "workouts", {
      date: DATE,
      title: "ランニング",
      minutes: 20,
      status,
      exercises: [{ name: "ランニング" }],
    });
    afterSelect = async (sql) => {
      if (!sql.includes("SELECT id, date, title, exercises, status FROM workouts")) return;
      afterSelect = null;
      expect(
        (
          await call("app", "PATCH", `workouts/${body.id}`, {
            title: "散歩",
            exercises: [{ name: "散歩" }],
          })
        ).status,
      ).toBe(200);
    };
    expect((await sendRuns(RUN)).status).toBe(200);
    const workouts = (await getDay()).workouts;
    expect(workouts).toHaveLength(2);
    expect(workouts.find((w) => w.id === body.id)).toMatchObject({
      title: "散歩",
      status,
      minutes: 20,
      exercises: [{ name: "散歩" }],
    });
    await sendRuns(RUN);
    expect((await getDay()).workouts).toHaveLength(2);
  },
);

test("ワークアウト: 照合直後に日付を変えた予定は別日のまま残す", async () => {
  const { body } = await call<{ id: string }>("app", "POST", "workouts", {
    date: DATE,
    title: "ランニング",
    minutes: 20,
  });
  const tomorrow = "2099-01-11";
  afterSelect = async (sql) => {
    if (!sql.includes("SELECT id, date, title, exercises, status FROM workouts")) return;
    afterSelect = null;
    expect(
      (
        await call("app", "PUT", `workouts/${body.id}/schedule`, {
          date: tomorrow,
          start_time: "07:00",
          minutes: 20,
        })
      ).status,
    ).toBe(200);
  };
  expect((await sendRuns(RUN)).body.message).toContain("ワークアウト 1 件を記録");
  expect((await getDay()).workouts).toMatchObject([{ status: "done", minutes: 32 }]);
  const { body: other } = await call<DaysResponse>(
    "app",
    "GET",
    `days?from=${tomorrow}&to=${tomorrow}`,
  );
  expect(other.days[0]?.workouts).toMatchObject([{ id: body.id, status: "planned", minutes: 20 }]);
});

test("ワークアウト: 競合後も実施済みの手入力を予定より優先する", async () => {
  await call("app", "POST", "workouts", {
    date: DATE,
    title: "ランニング",
    minutes: 20,
  });
  const { body: manual } = await call<{ id: string }>("app", "POST", "workouts", {
    date: DATE,
    title: "ランニング",
    status: "done",
    minutes: 30,
  });
  const second = { ...RUN, id: RUN.id.replace("A", "B") };
  afterSelect = async (sql) => {
    if (!sql.includes("SELECT id, date, title, exercises, status FROM workouts")) return;
    afterSelect = null;
    expect((await sendRuns(second)).status).toBe(200);
    expect(
      (
        await call("app", "POST", "workouts", {
          date: DATE,
          title: "ジョギング",
          status: "done",
          minutes: 40,
        })
      ).status,
    ).toBe(201);
  };
  expect((await sendRuns(RUN)).body.message).not.toContain("ワークアウト");
  const workouts = (await getDay()).workouts;
  expect(workouts).toHaveLength(3);
  expect(workouts.find((w) => w.id === manual.id)).toMatchObject({ status: "done", minutes: 30 });
  expect(workouts.find((w) => w.title === "ジョギング")).toMatchObject({
    status: "done",
    minutes: 40,
  });
  expect(workouts.filter((w) => w.status === "planned")).toHaveLength(1);
});

test.each(["delete", "skip"] as const)(
  "ワークアウト: 照合直後にユーザーが候補を削除・中止しても別の実施を記録する (%s)",
  async (action) => {
    const { body } = await call<{ id: string }>("app", "POST", "workouts", {
      date: DATE,
      title: "ランニング",
      minutes: 20,
    });
    afterSelect = async (sql) => {
      if (!sql.includes("SELECT id, date, title, exercises, status FROM workouts")) return;
      afterSelect = null;
      const changed =
        action === "delete"
          ? await call("app", "DELETE", `workouts/${body.id}`)
          : await call("app", "PATCH", `workouts/${body.id}`, { status: "skipped" });
      expect(changed.status).toBe(200);
    };
    expect((await sendRuns(RUN)).body.message).toContain("ワークアウト 1 件を記録");
    const workouts = (await getDay()).workouts;
    expect(workouts.filter((w) => w.status === "done")).toMatchObject([{ minutes: 32 }]);
    expect(workouts.find((w) => w.id === body.id)?.status).toBe(
      action === "delete" ? undefined : "skipped",
    );
  },
);

test("ワークアウト: 並行送信で最初の照合先を取られたら次の予定を実施済みにする", async () => {
  for (let i = 0; i < 2; i++) {
    await call("app", "POST", "workouts", {
      date: DATE,
      title: "ランニング",
      minutes: 20,
      exercises: [{ name: "ランニング" }],
    });
  }
  const second = { ...RUN, id: RUN.id.replace("A", "B"), minutes: 45 };
  afterSelect = async (sql) => {
    if (!sql.includes("SELECT id, date, title, exercises, status FROM workouts")) return;
    afterSelect = null;
    expect((await sendRuns(second)).status).toBe(200);
  };
  expect((await sendRuns(RUN)).status).toBe(200);
  const workouts = (await getDay()).workouts;
  expect(workouts).toHaveLength(2);
  expect(workouts.every((w) => w.status === "done")).toBe(true);
  expect(workouts.map((w) => w.minutes).toSorted()).toEqual([32, 45]);
});

test("ワークアウト: 並行送信による登録直後に削除しても同じIDの再送で復活しない", async () => {
  await call("app", "POST", "workouts", { date: DATE, title: "ランニング", minutes: 20 });
  afterSelect = async (sql) => {
    if (!sql.includes("SELECT id, date, title, exercises, status FROM workouts")) return;
    afterSelect = null;
    expect((await sendRuns(RUN)).status).toBe(200);
    const [run] = (await getDay()).workouts;
    expect((await call("app", "DELETE", `workouts/${run?.id}`)).status).toBe(200);
  };
  expect((await sendRuns(RUN)).body.message).not.toContain("ワークアウト");
  expect((await getDay()).workouts).toEqual([]);
});

test("ワークアウト: 照合競合が続く場合は取り込み済みにせず再送できる", async () => {
  const { body } = await call<{ id: string }>("app", "POST", "workouts", {
    date: DATE,
    title: "ランニング",
    minutes: 20,
  });
  let edits = 0;
  afterSelect = async (sql) => {
    if (!sql.includes("SELECT id, date, title, exercises, status FROM workouts")) return;
    edits += 1;
    expect(
      (
        await call("app", "PATCH", `workouts/${body.id}`, {
          title: `ランニング ${edits}`,
        })
      ).status,
    ).toBe(200);
  };
  expect((await sendRuns(RUN)).status).toBe(500);
  afterSelect = null;
  expect(edits).toBe(6);
  expect(
    await env.DB.prepare("SELECT id FROM imported_workouts WHERE id = ?").bind(RUN.id).first(),
  ).toBeNull();
  expect((await getDay()).workouts).toMatchObject([
    { id: body.id, status: "planned", minutes: 20 },
  ]);
  expect((await sendRuns(RUN)).body.message).toContain("ワークアウト 1 件を記録");
  expect((await getDay()).workouts).toMatchObject([{ id: body.id, status: "done", minutes: 32 }]);
  expect((await sendRuns(RUN)).body.message).not.toContain("ワークアウト");
});

const MY_MENU = {
  title: "いつもの筋トレ",
  minutes: 20,
  kcal: null,
  exercises: [{ name: "スクワット", sets: 3, reps: 10 }],
};
const readMyMenus = async () =>
  (await call<{ menus: MyMenu[] }>("app", "GET", "my-menus")).body.menus;

test("マイメニューを追加・改名・削除しても別の件と設定は残る", async () => {
  await call("app", "PUT", "profile", { profile: "そのまま" });
  const first = await call<{ id: string }>("app", "POST", "my-menus", MY_MENU);
  const second = await call<{ id: string }>("app", "POST", "my-menus", { ...MY_MENU, minutes: 25 });
  expect(first.status).toBe(201);
  expect(second.status).toBe(201);
  expect(await readMyMenus()).toHaveLength(2);
  expect(
    (await call("app", "PATCH", `my-menus/${first.body.id}`, { title: "朝の筋トレ" })).status,
  ).toBe(200);
  expect((await readMyMenus()).find((m) => m.id === first.body.id)?.title).toBe("朝の筋トレ");
  expect((await readMyMenus()).find((m) => m.id === second.body.id)?.minutes).toBe(25);
  expect((await call("app", "DELETE", `my-menus/${first.body.id}`)).status).toBe(200);
  expect((await readMyMenus()).map((m) => m.id)).toEqual([second.body.id]);
  expect(
    await env.DB.prepare("SELECT value FROM settings WHERE key = 'profile'").first("value"),
  ).toBe("そのまま");
  expect((await call("app", "DELETE", `my-menus/${first.body.id}`)).status).toBe(404);
  expect(
    (await call("app", "PATCH", `my-menus/${first.body.id}`, { title: "消した件" })).status,
  ).toBe(404);
  expect(await readMyMenus()).toHaveLength(1);
});

test("マイメニューは Muse と health のトークンでは読めず変更もできない", async () => {
  const id = crypto.randomUUID();
  for (const role of ["muse", "health"] as const) {
    for (const [method, path, body] of [
      ["GET", "my-menus", undefined],
      ["POST", "my-menus", MY_MENU],
      ["PATCH", `my-menus/${id}`, { title: "変更" }],
      ["DELETE", `my-menus/${id}`, undefined],
    ] as const) {
      expect((await call(role, method, path, body)).status).toBe(403);
    }
  }
  expect(await readMyMenus()).toEqual([]);
});

test("同じ内容の二重登録を名前や null・キー順に関係なく拒む", async () => {
  await call("app", "POST", "my-menus", MY_MENU);
  expect(
    (
      await call("app", "POST", "my-menus", {
        ...MY_MENU,
        title: "別の名前",
        exercises: [{ reps: 10, sets: 3, name: "スクワット", note: null }],
      })
    ).status,
  ).toBe(409);
  expect(await readMyMenus()).toHaveLength(1);
});

test("種目が空なら題名も比べ、同じ時間の別の運動は保存できる", async () => {
  const menu = { ...MY_MENU, exercises: [] };
  expect((await call("app", "POST", "my-menus", menu)).status).toBe(201);
  expect((await call("app", "POST", "my-menus", { ...menu, title: "ウォーキング" })).status).toBe(
    201,
  );
  expect((await call("app", "POST", "my-menus", menu)).status).toBe(409);
  expect(await readMyMenus()).toHaveLength(2);
});

test("マイメニューは30件までで削除したら追加できる", async () => {
  for (let minutes = 1; minutes <= 30; minutes++) {
    expect((await call("app", "POST", "my-menus", { ...MY_MENU, minutes })).status).toBe(201);
  }
  expect((await call("app", "POST", "my-menus", { ...MY_MENU, minutes: 31 })).status).toBe(409);
  const menus = await readMyMenus();
  expect(menus).toHaveLength(30);
  await call("app", "DELETE", `my-menus/${menus[0]?.id}`);
  expect((await call("app", "POST", "my-menus", { ...MY_MENU, minutes: 31 })).status).toBe(201);
  expect(await readMyMenus()).toHaveLength(30);
});

test("マイメニューの不正な値と余計なフィールドを拒む", async () => {
  for (const patch of [
    { title: " " },
    { minutes: 0 },
    { minutes: 601 },
    { kcal: -1 },
    { exercises: [{ name: "スクワット", sets: 0 }] },
    { exercises: Array.from({ length: 31 }, () => ({ name: "スクワット" })) },
    { date: DATE },
    { id: crypto.randomUUID() },
  ]) {
    expect((await call("app", "POST", "my-menus", { ...MY_MENU, ...patch })).status).toBe(400);
  }
  const { body } = await call<{ id: string }>("app", "POST", "my-menus", MY_MENU);
  for (const patch of [
    {},
    { title: " " },
    { title: "a".repeat(101) },
    { title: "変更", minutes: 0 },
    { title: "変更", exercises: [] },
    { title: "変更", exercises: [{ name: "スクワット", sets: 0 }] },
    { title: "変更", id: crypto.randomUUID() },
  ]) {
    expect((await call("app", "PATCH", `my-menus/${body.id}`, patch)).status).toBe(400);
  }
  expect((await call("app", "DELETE", "my-menus/invalid")).status).toBe(400);
  expect((await readMyMenus())[0]?.title).toBe(MY_MENU.title);
});

test("マイメニューの中身を直しても、すでに入れた予定と記録は変わらない", async () => {
  const { body } = await call<{ id: string }>("app", "POST", "my-menus", { ...MY_MENU, kcal: 80 });
  for (const status of ["planned", "done"]) {
    await call("app", "POST", "workouts", { ...MY_MENU, date: DATE, status });
  }
  const before = (await getDay()).workouts;
  expect(before).toHaveLength(2);
  const changed = {
    title: '朝の"筋トレ"',
    minutes: 35,
    kcal: null,
    exercises: [{ name: "プランク", sets: 2, minutes: 0.75 }, { name: "スクワット" }],
  };
  expect((await call("app", "PATCH", `my-menus/${body.id}`, changed)).status).toBe(200);
  expect(await readMyMenus()).toMatchObject([{ id: body.id, ...changed }]);
  expect((await getDay()).workouts).toEqual(before);
  // 直したあとの内容とも、二重登録を比べる
  expect((await call("app", "POST", "my-menus", changed)).status).toBe(409);
  // 送らなかった項目は残る
  expect((await call("app", "PATCH", `my-menus/${body.id}`, { title: "夜" })).status).toBe(200);
  expect(await readMyMenus()).toMatchObject([{ ...changed, title: "夜" }]);
});

test("同時に別のマイメニューを追加・変更・削除しても他の変更は残る", async () => {
  const results = await Promise.all(
    [20, 25, 30].map((minutes) =>
      call<{ id: string }>("app", "POST", "my-menus", { ...MY_MENU, minutes }),
    ),
  );
  const ids = results.map((r) => r.body.id);
  await Promise.all([
    call("app", "PATCH", `my-menus/${ids[0]}`, { title: "変更済み" }),
    call("app", "PATCH", `my-menus/${ids[0]}`, { exercises: [{ name: "プランク" }] }),
    call("app", "PATCH", `my-menus/${ids[2]}`, { kcal: 90 }),
    call("app", "DELETE", `my-menus/${ids[1]}`),
    call("app", "POST", "my-menus", { ...MY_MENU, minutes: 35 }),
  ]);
  const menus = await readMyMenus();
  expect(menus).toHaveLength(3);
  expect(menus.find((m) => m.id === ids[0])).toMatchObject({
    title: "変更済み",
    exercises: [{ name: "プランク" }],
  });
  expect(menus.find((m) => m.id === ids[1])).toBeUndefined();
  expect(menus.find((m) => m.id === ids[2])).toMatchObject({ minutes: 30, kcal: 90 });
  expect(menus.some((m) => m.minutes === 35)).toBe(true);
});

test("workout-days: 300件を超えても全期間の実施済みだけを日付順で合計し、権限を守る", async () => {
  const base = Date.parse("2025-01-01");
  const stmts = Array.from({ length: 305 }, (_, i) => {
    const date = new Date(base + i * 86_400_000).toISOString().slice(0, 10);
    return env.DB.prepare(
      "INSERT INTO workouts (id, date, title, minutes, kcal, status) VALUES (?, ?, 'ラン', 20, 150, 'done')",
    ).bind(`w-${i}`, date);
  });
  // 同じ日の2回目（合計される）と、未実施・中止（含まれない）
  stmts.push(
    env.DB.prepare(
      "INSERT INTO workouts (id, date, title, minutes, kcal, status) VALUES ('w-dup', '2025-01-01', '散歩', 15, 50, 'done')",
    ),
    env.DB.prepare(
      "INSERT INTO workouts (id, date, title, minutes, kcal, status) VALUES ('w-plan', '2026-01-01', '予定', 30, 200, 'planned')",
    ),
    env.DB.prepare(
      "INSERT INTO workouts (id, date, title, minutes, kcal, status) VALUES ('w-prop', '2026-01-02', '提案', 30, 200, 'proposed')",
    ),
    env.DB.prepare(
      "INSERT INTO workouts (id, date, title, minutes, kcal, status) VALUES ('w-skip', '2026-01-03', '見送り', 30, 200, 'skipped')",
    ),
  );
  await env.DB.batch(stmts);

  expect((await call("none", "GET", "workout-days")).status).toBe(401);
  expect((await call("health", "GET", "workout-days")).status).toBe(403);

  const appRes = await call<{
    days: { date: string; minutes: number }[];
    earliest_date: string | null;
  }>("app", "GET", "workout-days");
  expect(appRes.status).toBe(200);
  expect(appRes.body.days).toHaveLength(305);
  expect(appRes.body.days[0]).toEqual({ date: "2025-01-01", minutes: 35 });
  expect(appRes.body.days.at(-1)).toEqual({ date: "2025-11-01", minutes: 20 });
  expect(appRes.body.earliest_date).toBe("2025-01-01");

  const museRes = await call<{
    days: { date: string; minutes: number }[];
    earliest_date: string | null;
  }>("muse", "GET", "workout-days");
  expect(museRes.status).toBe(200);
  expect(museRes.body.days).toHaveLength(305);
  expect(museRes.body.earliest_date).toBe("2025-01-01");
});

test("workout-days: earliest_date は実施済み運動と体重の最古日を返し、記録がなければ null", async () => {
  const empty = await call<{ days: unknown[]; earliest_date: string | null }>(
    "app",
    "GET",
    "workout-days",
  );
  expect(empty.body).toEqual({ days: [], earliest_date: null });

  // 体重が null の体調行は対象外、体重がある行だけを対象にする
  await env.DB.batch([
    env.DB.prepare("INSERT INTO health (date, sleep_hours) VALUES ('2024-01-01', 7)"),
    env.DB.prepare("INSERT INTO health (date, weight_kg) VALUES ('2024-06-15', 65.2)"),
    env.DB.prepare("INSERT INTO health (date, weight_kg) VALUES ('2028-01-01', 60.0)"),
  ]);
  const weightOnly = await call<{ days: unknown[]; earliest_date: string | null }>(
    "app",
    "GET",
    "workout-days",
  );
  expect(weightOnly.body).toEqual({ days: [], earliest_date: "2024-06-15" });

  await env.DB.prepare(
    "INSERT INTO workouts (id, date, title, minutes, kcal, status) VALUES ('w-old', '2024-03-10', 'ラン', 20, 150, 'done')",
  ).run();
  const withOlderWorkout = await call<{
    days: { date: string; minutes: number }[];
    earliest_date: string | null;
  }>("app", "GET", "workout-days");
  expect(withOlderWorkout.body.earliest_date).toBe("2024-03-10");
});

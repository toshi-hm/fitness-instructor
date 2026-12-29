import { EVENT_COLORS } from "../shared/colors.ts";
import {
  type CalendarResponse,
  type Schedule,
  scheduleSchema,
  type Workout,
} from "../shared/schema.ts";
import { readCookie } from "./auth.ts";
import { type Env, HttpError } from "./env.ts";

const EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const SCOPE = "https://www.googleapis.com/auth/calendar.events.owned";
const STATE_COOKIE = "__Host-oauth-state";
const TOKEN_KEY = "google_refresh_token";
const TIME_ZONE = "Asia/Tokyo";
const TAG = "fitness-instructor";

interface GoogleEvent {
  status?: string;
  summary?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string };
  extendedProperties?: { private?: Record<string, string> };
}

const redirectUri = (url: URL) => `${url.origin}/api/google/callback`;

const requestToken = async (env: Env, params: Record<string, string>) => {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID ?? "",
      client_secret: env.GOOGLE_CLIENT_SECRET ?? "",
      ...params,
    }),
  });
  const body = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    scope?: string;
    error?: string;
  };
  if (!res.ok || !body.access_token) throw new Error(`google token: ${body.error ?? res.status}`);
  return { ...body, access_token: body.access_token };
};

const storedToken = (env: Env) =>
  env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(TOKEN_KEY).first<string>("value");

export const isConnected = async (env: Env) => (await storedToken(env)) !== null;

const getAccessToken = async (env: Env): Promise<string | null> => {
  const refresh = await storedToken(env);
  if (!refresh) return null;
  const token = await requestToken(env, { grant_type: "refresh_token", refresh_token: refresh });
  return token.access_token;
};

export const startOAuth = (env: Env, url: URL): Response => {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    throw new HttpError(503, "Google is not configured");
  }
  const state = crypto.randomUUID();
  const query = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(url),
    response_type: "code",
    scope: SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return new Response(null, {
    status: 302,
    headers: {
      Location: `https://accounts.google.com/o/oauth2/v2/auth?${query}`,
      "Set-Cookie": `${STATE_COOKIE}=${state}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
    },
  });
};

export const finishOAuth = async (env: Env, req: Request, url: URL): Promise<Response> => {
  const state = url.searchParams.get("state");
  if (!state || state !== readCookie(req, STATE_COOKIE)) throw new HttpError(400, "Invalid state");
  const code = url.searchParams.get("code");
  let result = "error";
  if (code) {
    try {
      const token = await requestToken(env, {
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri(url),
      });
      if (token.refresh_token && token.scope?.split(" ").includes(SCOPE)) {
        await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)")
          .bind(TOKEN_KEY, token.refresh_token)
          .run();
        result = "connected";
      }
    } catch (error) {
      console.error("[google] oauth", error);
    }
  }
  return new Response(null, {
    status: 302,
    headers: {
      Location: `/?google=${result}`,
      "Set-Cookie": `${STATE_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`,
    },
  });
};

export const disconnect = async (env: Env): Promise<void> => {
  const token = await storedToken(env);
  if (!token) return;
  // 以後は同期できないので登録済みの印も外す。再接続して予定し直せば、同じ ID の予定が更新される
  await env.DB.batch([
    env.DB.prepare("DELETE FROM settings WHERE key = ?").bind(TOKEN_KEY),
    env.DB.prepare("UPDATE workouts SET on_calendar = 0"),
  ]);
  await fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST",
    body: new URLSearchParams({ token }),
  }).catch((error: unknown) => console.error("[google] revoke", error));
};

const api = (token: string, path: string, init: { method?: string; body?: unknown } = {}) =>
  fetch(`${EVENTS_URL}${path}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    ...(init.body ? { body: JSON.stringify(init.body) } : {}),
  });

/** 予定 ID を運動の UUID から決めるので、再送しても予定が重複しない。 */
const eventId = (workoutId: string) => workoutId.replaceAll("-", "");

/** JST の "YYYY-MM-DDTHH:MM" */
const toJst = (instant: number) => new Date(instant + 9 * 3_600_000).toISOString().slice(0, 16);

const summary = (w: Workout) => `🏃 ${w.title}`;

const describe = (w: Workout) =>
  [
    ...w.exercises.map((e) =>
      [
        `・${e.name}`,
        e.weight_kg && `${e.weight_kg}kg`,
        e.reps && `${e.reps}回`,
        e.sets && `${e.sets}セット`,
        e.minutes && `${e.minutes}分`,
        e.note,
      ]
        .filter(Boolean)
        .join(" "),
    ),
    w.reason,
  ]
    .filter(Boolean)
    .join("\n");

/** 運動をカレンダーに登録（登録済みなら更新）する。未接続なら false。 */
export const upsertEvent = async (env: Env, w: Workout, at: Schedule): Promise<boolean> => {
  const token = await getAccessToken(env);
  if (!token) return false;
  const start = Date.parse(`${at.date}T${at.start_time}:00+09:00`);
  const body = {
    summary: summary(w),
    description: describe(w),
    status: "confirmed",
    start: { dateTime: `${toJst(start)}:00+09:00`, timeZone: TIME_ZONE },
    end: { dateTime: `${toJst(start + at.minutes * 60_000)}:00+09:00`, timeZone: TIME_ZONE },
    extendedProperties: { private: { app: TAG } },
    ...(at.color && { colorId: String(EVENT_COLORS.indexOf(at.color) + 1) }),
    ...(at.location !== undefined && { location: at.location }),
    ...(at.reminder_minutes !== undefined && {
      reminders: {
        useDefault: false,
        overrides:
          at.reminder_minutes === null ? [] : [{ method: "popup", minutes: at.reminder_minutes }],
      },
    }),
  };
  let res = await api(token, "", { method: "POST", body: { id: eventId(w.id), ...body } });
  // 409: 登録済み、または Google 側で削除済み。どちらも同じ ID の更新で復活できる
  if (res.status === 409) res = await api(token, `/${eventId(w.id)}`, { method: "PATCH", body });
  if (!res.ok) throw new Error(`google event: HTTP ${res.status}`);
  return true;
};

/** 説明文を種目にそろえる。題名は変えたときだけ送る。日時などは送らず、Google 側で消された予定（gone）も復活させない。 */
export const updateDescription = async (
  env: Env,
  w: Workout,
  retitled: boolean,
): Promise<"ok" | "gone" | "disconnected"> => {
  const token = await getAccessToken(env);
  if (!token) return "disconnected";
  const res = await api(token, `/${eventId(w.id)}`, {
    method: "PATCH",
    body: { description: describe(w), ...(retitled && { summary: summary(w) }) },
  });
  if (res.status === 404 || res.status === 410) return "gone";
  if (!res.ok) throw new Error(`google description: HTTP ${res.status}`);
  return ((await res.json()) as GoogleEvent).status === "cancelled" ? "gone" : "ok";
};

export const deleteEvent = async (env: Env, workoutId: string): Promise<void> => {
  const token = await getAccessToken(env);
  if (!token) return;
  const res = await api(token, `/${eventId(workoutId)}`, { method: "DELETE" });
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    throw new Error(`google delete: HTTP ${res.status}`);
  }
};

/** Google 側での日時変更・削除を、これからの運動に取り込む。 */
const pullChanges = async (env: Env, token: string): Promise<boolean> => {
  // shortcut: 直近 20 件だけ確認する（Workers 無料枠の外部通信は 50 回 / リクエスト）。足りなければ syncToken 方式へ
  const { results } = await env.DB.prepare(
    `SELECT id, date, start_time, minutes FROM workouts
     WHERE on_calendar = 1 AND status = 'planned' AND date >= ? ORDER BY date LIMIT 20`,
  )
    .bind(toJst(Date.now() - 7 * 86_400_000).slice(0, 10))
    .all<Schedule & { id: string }>();
  const updates = await Promise.all(
    results.map(async (w) => {
      // 確認中に実施・見送り・接続解除・時刻変更がされたら、新しい方が残る
      const unchanged =
        "WHERE id = ? AND date = ? AND start_time = ? AND minutes = ? AND status = 'planned' AND on_calendar = 1";
      const original = [w.id, w.date, w.start_time, w.minutes];
      const res = await api(token, `/${eventId(w.id)}`);
      const event = res.ok ? ((await res.json()) as GoogleEvent) : null;
      if (!event && res.status !== 404 && res.status !== 410) {
        throw new Error(`google get: HTTP ${res.status}`);
      }
      if (!event || event.status === "cancelled") {
        return env.DB.prepare(`UPDATE workouts SET on_calendar = 0 ${unchanged}`).bind(...original);
      }
      // 終日予定に変えられた場合は時刻が無いので取り込まない
      if (!event.start?.dateTime || !event.end?.dateTime) return null;
      const start = Date.parse(event.start.dateTime);
      const end = Date.parse(event.end.dateTime);
      if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
      const [date, time] = toJst(start).split("T");
      const minutes = Math.round((end - start) / 60_000);
      // 外部カレンダーの変更もアプリで登録できる日時・運動時間の範囲に限る
      if (!scheduleSchema.safeParse({ date, start_time: time, minutes }).success) return null;
      if (date === w.date && time === w.start_time && minutes === w.minutes) return null;
      return env.DB.prepare(
        `UPDATE workouts SET date = ?, start_time = ?, minutes = ? ${unchanged}`,
      ).bind(date, time, minutes, ...original);
    }),
  );
  const statements = updates.filter((s) => s !== null);
  if (statements.length === 0) return false;
  const applied = await env.DB.batch(statements);
  return applied.some((result) => result.meta.changes > 0);
};

/** Google は空のページにも nextPageToken を返すことがある。外部通信の上限内で全ページを読む。 */
const listEvents = async (token: string, query: URLSearchParams): Promise<GoogleEvent[]> => {
  const events: GoogleEvent[] = [];
  const seen = new Set<string>();
  // トークン取得1回、pullChanges 最大20回と合わせても Workers の50回を超えない
  for (let page = 0; page < 20; page++) {
    const res = await api(token, `?${query}`);
    if (!res.ok) throw new Error(`google list: HTTP ${res.status}`);
    const { items = [], nextPageToken } = (await res.json()) as {
      items?: GoogleEvent[];
      nextPageToken?: string;
    };
    events.push(...items);
    if (!nextPageToken) return events;
    if (seen.has(nextPageToken)) throw new Error("google list: repeated page token");
    seen.add(nextPageToken);
    query.set("pageToken", nextPageToken);
  }
  // 一部しか取れていない予定一覧を「空いている」と見なさない
  throw new Error("google list: page limit exceeded");
};

/** その日の他の予定を返し、ついでに Google 側の変更を取り込む。 */
export const readCalendar = async (env: Env, date: string): Promise<CalendarResponse> => {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return { status: "unconfigured", changed: false, events: [] };
  }
  let changed = false;
  try {
    const token = await getAccessToken(env);
    if (!token) return { status: "disconnected", changed: false, events: [] };
    const start = Date.parse(`${date}T00:00:00+09:00`);
    const query = new URLSearchParams({
      timeMin: new Date(start).toISOString(),
      timeMax: new Date(start + 86_400_000).toISOString(),
      singleEvents: "true",
      orderBy: "startTime",
      timeZone: TIME_ZONE,
    });
    const [pulled, listed] = await Promise.allSettled([
      pullChanges(env, token),
      listEvents(token, query),
    ]);
    if (pulled.status === "rejected") throw pulled.reason;
    changed = pulled.value;
    if (listed.status === "rejected") throw listed.reason;
    const items = listed.value;
    const time = (value?: string) => (value ? toJst(Date.parse(value)).slice(11) : null);
    return {
      status: "ok",
      changed,
      events: items
        .filter((e) => e.extendedProperties?.private?.app !== TAG)
        .map((e) => ({
          title: e.summary ?? "（無題）",
          start: time(e.start?.dateTime),
          end: time(e.end?.dateTime),
        })),
    };
  } catch (error) {
    console.error("[google] calendar", error);
    return { status: "error", changed, events: [] };
  }
};

import {
  type QueryClient,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";

import type {
  CalendarResponse,
  Day,
  DaysResponse,
  Goals,
  HealthPatch,
  LoginInput,
  MealPatch,
  MyMenu,
  MyMenuInput,
  MyMenuPatch,
  NewWorkout,
  PlanExercises,
  Schedule,
  Workout,
  WorkoutPatch,
} from "../shared/schema.ts";
import { clearDays, clearedMark, loadDays, saveDays, type StoredDays } from "./stored.ts";

/** Google の認可画面から戻ったときの結果。再読み込みで古い結果を出さないよう URL からは消す */
export const GOOGLE_RESULT =
  typeof location === "undefined" ? null : new URLSearchParams(location.search).get("google");
if (GOOGLE_RESULT) history.replaceState(null, "", "/");

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const request = async <T>(
  method: string,
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> => {
  const res = await fetch(`/api/${path}`, {
    method,
    ...(signal && { signal }),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }).catch((error: unknown) => {
    // 電波が無いときなど。中断（AbortError）はそのまま伝える
    if (error instanceof TypeError) throw new Error("通信できません。電波の状態を確かめてください");
    throw error;
  });
  const data = (await res.json().catch(() => null)) as
    (T & { error?: string; issues?: { path: string; message: string }[] }) | null;
  if (!res.ok || data === null) {
    if (res.status === 401) clearDays();
    const issues = data?.issues?.map((i) => `${i.path}: ${i.message}`).join("、");
    throw new ApiError(res.status, issues || data?.error || `通信エラー（${res.status}）`);
  }
  return data;
};

export const addDays = (date: string, n: number): string =>
  new Date(Date.parse(date) + n * 86_400_000).toISOString().slice(0, 10);

/** その日を含む週（月曜はじまり）の 7 日 */
export const weekOf = (date: string): string[] => {
  const monday = addDays(date, -((new Date(date).getUTCDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
};

/** 日本時間の今日 */
export const today = (): string => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
/** 日本時間の今の時刻（HH:MM） */
export const timeNow = (): string =>
  new Date(Date.now() + 9 * 3_600_000).toISOString().slice(11, 16);

// 作るのが重いので使い回す。記録の画面だけで数百回使う
const dateFormat = new Intl.DateTimeFormat("ja-JP", {
  month: "numeric",
  day: "numeric",
  weekday: "short",
  timeZone: "UTC",
});
const dateFormatWithYear = new Intl.DateTimeFormat("ja-JP", {
  year: "numeric",
  month: "numeric",
  day: "numeric",
  weekday: "short",
  timeZone: "UTC",
});
const YEAR_THRESHOLD_MS = 180 * 86_400_000;
export const formatDate = (date: string, now = today()): string => {
  const time = Date.parse(date);
  const withYear = Math.abs(time - Date.parse(now)) > YEAR_THRESHOLD_MS;
  return (withYear ? dateFormatWithYear : dateFormat).format(time);
};

/** 日付を移動しても画面を空にしない。起動した直後は、前回この端末で見た内容を出す */
const previousOrStored = (previous: StoredDays | undefined) => previous ?? loadDays(today());

/** date の前後 7 日 */
export const useDays = (date: string): UseQueryResult<StoredDays> => {
  const from = addDays(date, -7);
  const to = addDays(date, 7);
  return useQuery<StoredDays>({
    queryKey: ["days", from, to],
    queryFn: async ({ signal }) => {
      const path = `days?from=${from}&to=${to}`;
      const mark = clearedMark();
      const data = await request<DaysResponse>("GET", path, undefined, signal);
      if (date === today() && data.housekeeper !== "error") saveDays(data, mark);
      return data;
    },
    placeholderData: previousOrStored,
  });
};

/** 実施した運動を新しい順に最大 300 件。記録の変更で一緒に読み直すよう、キーは days で始める */
export const useHistory = () =>
  useQuery({
    queryKey: ["days", "history"],
    queryFn: () => request<{ workouts: Workout[] }>("GET", "history"),
    select: (data) => data.workouts,
  });

export interface WorkoutDay {
  date: string;
  minutes: number;
}

export interface WorkoutDaysResponse {
  days: WorkoutDay[];
  earliest_date: string | null;
}

const workoutDaysQuery = () => ({
  queryKey: ["days", "workout-days"] as const,
  queryFn: () => request<WorkoutDaysResponse>("GET", "workout-days"),
});

/** 全期間の実施済み運動の日別合計。記録の変更で一緒に読み直すよう、キーは days で始める */
export const useWorkoutDays = () =>
  useQuery({
    ...workoutDaysQuery(),
    select: (data) => data.days,
  });

/** 全期間の実施済み運動の日別合計と、運動・体重の最も古い日付 */
export const useWorkoutDaysWithEarliest = () => useQuery(workoutDaysQuery());

/** 指定期間の日ごとの記録（API は 1 回 31 日まで） */
export const useDaysRange = (from: string, to: string) =>
  useQuery<DaysResponse>({
    queryKey: ["days", from, to],
    queryFn: ({ signal }) =>
      request<DaysResponse>("GET", `days?from=${from}&to=${to}`, undefined, signal),
  });

/** 今日までの length 日分。API は 1 回 31 日までなので 30 日ずつ読む */
export const useRecentDays = (length: number) => {
  const end = today();
  const chunks = Array.from({ length: Math.ceil(length / 30) }, (_, i) => {
    const to = addDays(end, -30 * i);
    return { from: addDays(to, 1 - Math.min(30, length)), to };
  }).reverse();
  return useQueries({
    queries: chunks.map(({ from, to }) => ({
      queryKey: ["days", from, to],
      queryFn: () => request<DaysResponse>("GET", `days?from=${from}&to=${to}`),
    })),
    combine: (results) => ({
      days: results.every((r) => r.data)
        ? results.flatMap((r): Day[] => r.data?.days ?? [])
        : undefined,
      goals: results.at(-1)?.data?.goals,
      mealsFailed: results.some((r) => r.data?.housekeeper === "error"),
      error: results.find((r) => r.error)?.error ?? null,
    }),
  });
};

export const useCalendar = (date: string) => {
  const client = useQueryClient();
  return useQuery({
    queryKey: ["calendar", date],
    queryFn: async () => {
      const result = await request<CalendarResponse>("GET", `calendar/${date}`);
      if (result.changed) {
        // 初回の読み込み中だと読み直されず、取り込む前の内容が残る
        await client.cancelQueries({ queryKey: ["days"] });
        void client.invalidateQueries({ queryKey: ["days"] });
      }
      return result;
    },
  });
};

export const useMyMenus = (enabled: boolean) =>
  useQuery({
    queryKey: ["my-menus"],
    queryFn: () => request<{ menus: MyMenu[] }>("GET", "my-menus"),
    select: (data) => data.menus,
    enabled,
  });

export const useGoogle = () =>
  useQuery({
    queryKey: ["google"],
    queryFn: () => request<{ connected: boolean }>("GET", "google"),
  });

export const useGuide = () =>
  useQuery({
    queryKey: ["guide"],
    queryFn: async () => {
      const res = await fetch("/muse-guide.md");
      if (!res.ok) throw new ApiError(res.status, "ガイドを読み込めませんでした");
      return res.text();
    },
    staleTime: Infinity,
  });

const actions = {
  login: (input: LoginInput) => request<{ mfa: boolean }>("POST", "session", input),
  logout: async () => {
    await request("DELETE", "session");
    clearDays();
  },
  importPlan: (plan: unknown) =>
    request<{ workouts: unknown[]; meals: number }>("PUT", "plans", plan),
  addWorkout: (workout: NewWorkout) => request<{ id: string }>("POST", "workouts", workout),
  patchWorkout: ({ id, ...patch }: WorkoutPatch & { id: string }) =>
    request("PATCH", `workouts/${id}`, patch),
  putExercises: ({ id, ...body }: PlanExercises & { id: string }) =>
    request<{ calendar: "ok" | "error" | "disconnected" }>("PUT", `workouts/${id}/exercises`, body),
  schedule: ({ id, ...at }: Schedule & { id: string }) =>
    request<{ calendar: "ok" | "error" | "disconnected" }>("PUT", `workouts/${id}/schedule`, at),
  deleteWorkout: (id: string) => request("DELETE", `workouts/${id}`),
  patchMeal: ({ id, ...patch }: MealPatch & { id: string }) => request("PUT", `meals/${id}`, patch),
  /** まとめて 1 人前にする。一部が失敗しても残りは保存し、失敗した数を返す */
  eatMeals: async (ids: string[]) => {
    const results = await Promise.allSettled(
      ids.map((id) => request("PUT", `meals/${id}`, { portion: 1 })),
    );
    return { failed: results.filter((r) => r.status === "rejected").length };
  },
  putHealth: ({ date, ...patch }: HealthPatch & { date: string }) =>
    request("PUT", `health/${date}`, patch),
  putProfile: (profile: string) => request("PUT", "profile", { profile }),
  addMyMenu: (menu: MyMenuInput) => request<{ id: string }>("POST", "my-menus", menu),
  patchMyMenu: ({ id, ...patch }: MyMenuPatch & { id: string }) =>
    request("PATCH", `my-menus/${id}`, patch),
  deleteMyMenu: (id: string) => request("DELETE", `my-menus/${id}`),
  putGoals: (goals: Goals) => request("PUT", "goals", goals),
  disconnectGoogle: () => request("DELETE", "google"),
};
type Actions = typeof actions;

const refresh = (client: QueryClient) => client.invalidateQueries({ queryKey: ["days"] });

/** 変更を送り、終わったら記録を読み直す。 */
export const useAction = <K extends keyof Actions>(name: K) => {
  const client = useQueryClient();
  return useMutation<Awaited<ReturnType<Actions[K]>>, Error, Parameters<Actions[K]>[0]>({
    mutationFn: actions[name] as (
      input: Parameters<Actions[K]>[0],
    ) => Promise<Awaited<ReturnType<Actions[K]>>>,
    onSuccess: () =>
      name === "addMyMenu" || name === "patchMyMenu" || name === "deleteMyMenu"
        ? client.invalidateQueries({ queryKey: ["my-menus"] })
        : refresh(client),
    // 保存されたのに応答だけ届かないことがある。読み直してから押せるようにし、二重に入れない
    // 予定でなくなっていて種目を直せなかったとき（409）も、最新の状態を見せる
    onError: (error) =>
      name === "addWorkout" ||
      (name === "putExercises" && error instanceof ApiError && error.status === 409)
        ? refresh(client)
        : undefined,
  });
};

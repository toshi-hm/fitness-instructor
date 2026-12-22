import {
  keepPreviousData,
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
  NewWorkout,
  Schedule,
  Workout,
  WorkoutPatch,
} from "../shared/schema.ts";

/** Google の認可画面から戻ったときの結果。再読み込みで古い結果を出さないよう URL からは消す */
export const GOOGLE_RESULT = new URLSearchParams(location.search).get("google");
if (GOOGLE_RESULT) history.replaceState(null, "", "/");

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const request = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
  const res = await fetch(`/api/${path}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = (await res.json().catch(() => null)) as
    (T & { error?: string; issues?: { path: string; message: string }[] }) | null;
  if (!res.ok || data === null) {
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

export const formatDate = (date: string): string =>
  new Intl.DateTimeFormat("ja-JP", {
    month: "numeric",
    day: "numeric",
    weekday: "short",
    timeZone: "UTC",
  }).format(Date.parse(date));

export const useDays = (from: string, to: string): UseQueryResult<DaysResponse> =>
  useQuery({
    queryKey: ["days", from, to],
    queryFn: () => request<DaysResponse>("GET", `days?from=${from}&to=${to}`),
    // 日付を移動しても、読み込みのたびに画面を空にしない
    placeholderData: keepPreviousData,
  });

/** 実施した運動を新しい順に最大 300 件。記録の変更で一緒に読み直すよう、キーは days で始める */
export const useHistory = () =>
  useQuery({
    queryKey: ["days", "history"],
    queryFn: () => request<{ workouts: Workout[] }>("GET", "history"),
    select: (data) => data.workouts,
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
      if (result.changed) void client.invalidateQueries({ queryKey: ["days"] });
      return result;
    },
  });
};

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
  logout: () => request("DELETE", "session"),
  importPlan: (plan: unknown) =>
    request<{ workouts: unknown[]; meals: number }>("PUT", "plans", plan),
  addWorkout: (workout: NewWorkout) => request("POST", "workouts", workout),
  patchWorkout: ({ id, ...patch }: WorkoutPatch & { id: string }) =>
    request("PATCH", `workouts/${id}`, patch),
  schedule: ({ id, ...at }: Schedule & { id: string }) =>
    request<{ calendar: "ok" | "error" | "disconnected" }>("PUT", `workouts/${id}/schedule`, at),
  deleteWorkout: (id: string) => request("DELETE", `workouts/${id}`),
  patchMeal: ({ id, ...patch }: MealPatch & { id: string }) => request("PUT", `meals/${id}`, patch),
  putHealth: ({ date, ...patch }: HealthPatch & { date: string }) =>
    request("PUT", `health/${date}`, patch),
  putProfile: (profile: string) => request("PUT", "profile", { profile }),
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
    onSuccess: () => refresh(client),
  });
};

import type { Exercise, Workout } from "../shared/schema.ts";
import { distanceOf, usesDistance, withDistance } from "./distance.ts";
import { findHowTo } from "./howto.ts";
import { parseRestSeconds } from "./shorten.ts";

export const EFFORTS = ["楽だった", "ちょうどよい", "きつかった"];

/** 同じ内容でもう 1 件作るときに引き継ぐもの */
export const copyOf = ({ title, minutes, kcal, exercises }: Workout) => ({
  title,
  minutes,
  kcal,
  exercises,
});

/** 分（小数も可）をいちばん近い秒に丸める */
export const holdSeconds = (minutes: number) => Math.max(1, Math.round(minutes * 60));

/** 分を「30秒」「1分30秒」「5分」のように表す */
export const formatDuration = (minutes: number) => {
  const total = holdSeconds(minutes);
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (m === 0) return `${s}秒`;
  if (s === 0) return `${m}分`;
  return `${m}分${s}秒`;
};

export const describe = (e: Exercise) =>
  [
    e.weight_kg && `${e.weight_kg}kg`,
    e.reps && `${e.reps}回`,
    e.sets && `${e.sets}セット`,
    e.minutes && formatDuration(e.minutes),
    e.note,
  ]
    .filter(Boolean)
    .join(" ");

/** 同じ種目を最後に行ったときの内容。history は新しい順 */
export const lastTime = (history: Workout[], name: string) => {
  const workout = history.find((w) => w.exercises.some((e) => e.name === name));
  const exercise = workout?.exercises.find((e) => e.name === name);
  return workout && exercise ? { date: workout.date, exercise, effort: workout.effort } : null;
};

export type BestMetric = "distance" | "weight_kg" | "reps" | "minutes";

/** インターバルは休憩と動く長さの組で比べるため、単独の最高記録には含めない */
export const bestMetric = (exercises: Exercise[]): BestMetric | undefined => {
  const comparable = exercises.filter((e) => !parseRestSeconds(e.note));
  if (comparable.some((e) => (distanceOf(e.note) ?? 0) > 0)) return "distance";
  return (["weight_kg", "reps", "minutes"] as const).find((k) => comparable.some((e) => e[k]));
};

export const bestValue = (e: Exercise, metric: BestMetric) => {
  if (parseRestSeconds(e.note) || ((metric === "reps" || metric === "minutes") && e.weight_kg))
    return 0;
  if (metric === "distance") return distanceOf(e.note) ?? 0;
  const value = e[metric] ?? 0;
  return metric === "minutes" && value > 0 ? holdSeconds(value) / 60 : value;
};

export const compareBest = (a: Exercise, b: Exercise, metric: BestMetric) =>
  bestValue(a, metric) - bestValue(b, metric) ||
  (metric === "weight_kg" ? (a.reps ?? 0) - (b.reps ?? 0) : 0);

export const bestText = (e: Exercise, metric: BestMetric) =>
  metric === "distance"
    ? `${bestValue(e, metric)}km`
    : describe({
        name: e.name,
        [metric]: bestValue(e, metric),
        ...(metric === "weight_kg" ? { reps: e.reps } : {}),
      });

/** 記録の最高を超えた種目。はじめて行った種目は比べられないので含めない */
export const newBests = (history: Workout[], actual: Exercise[]) => {
  const past = history.flatMap((w) => w.exercises);
  return [...new Set(actual.map((e) => e.name))].flatMap((name) => {
    const now = actual.filter((e) => e.name === name);
    const key = bestMetric(now);
    if (!key) return [];
    const top = (exercises: Exercise[]) =>
      exercises
        .filter((e) => e.name === name && bestValue(e, key) > 0)
        .sort((a, b) => compareBest(b, a, key))[0];
    const [best, value] = [top(past), top(now)];
    if (!best || !value || compareBest(value, best, key) <= 0) return [];
    return [{ name, now: bestText(value, key), best: bestText(best, key) }];
  });
};

/** チェックしたセット数を実績にする。チェックが無ければ、最初からあった予定だけを実績にする */
export const toActual = (
  exercises: Exercise[],
  done: number[],
  plannedCount: number | undefined,
): Exercise[] =>
  done.every((n) => n === 0)
    ? exercises.slice(0, plannedCount ?? exercises.length)
    : exercises.flatMap((e, i) => {
        const sets = done[i] ?? 0;
        if (sets === 0) return [];
        return [e.sets ? { ...e, sets } : e];
      });

/** 運動モードの途中経過を端末に残すときのキー */
export const sessionKey = (workoutId: string) => `session:${workoutId}`;

/** 始める前の予定だけ種目を直せる。途中の記録（saved）があると、そちらが優先されて直した内容が使われない */
export const canEditPlan = (w: Workout, saved: boolean) => w.status === "planned" && !saved;

/** 種目の数え方。知らない種目は null（どの欄も出す） */
export const unitOf = (e: Exercise): "distance" | "seconds" | "reps" | null => {
  if (usesDistance(e)) return "distance";
  const dose = findHowTo(e.name)?.howTo.dose;
  if (dose?.includes("秒") || (e.minutes && e.minutes < 1)) return "seconds";
  return dose?.includes("回") ? "reps" : null;
};

/** ExerciseRows の入力を読む。空欄と 0 は「なし」 */
export const readExercises = (form: FormData): Exercise[] => {
  const column = (name: string) => form.getAll(name).map((v) => Number(v) || null);
  const [reps, sets, weights, minutes] = [
    column("ex_reps"),
    column("ex_sets"),
    column("ex_weight"),
    column("ex_minutes"),
  ];
  const notes = form.getAll("ex_note").map(String);
  const distances = column("ex_distance");
  const seconds = column("ex_seconds");
  return form.getAll("ex_name").map((name, i) => ({
    name: String(name),
    reps: reps[i],
    sets: sets[i],
    weight_kg: weights[i],
    minutes: seconds[i] ? seconds[i] / 60 : minutes[i],
    note: withDistance(notes[i], distances[i] ?? null),
  }));
};

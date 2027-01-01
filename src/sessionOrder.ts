import type { Exercise } from "../shared/schema.ts";
import type { SessionOrder } from "./prefs.ts";
import { pairedSets } from "./shorten.ts";

const hasRemaining = (exercise: Exercise | undefined, doneCount: number | undefined): boolean =>
  (doneCount ?? 0) < (exercise?.sets ?? 1);

/** 開いている種目が未完了ならそのまま、そうでなければ残っている最初の種目を返す */
export const currentExerciseIndex = (
  exercises: Exercise[],
  done: number[],
  picked: number | null,
): number | null => {
  if (picked !== null && hasRemaining(exercises[picked], done[picked])) return picked;
  const first = exercises.findIndex((e, i) => hasRemaining(e, done[i]));
  return first >= 0 ? first : null;
};

/** セットのチェック後に次に開く種目を決める。取り消し時はその種目のままにする */
export const nextExerciseAfterSet = (
  exercises: Exercise[],
  done: number[],
  index: number,
  order: SessionOrder,
  completed: boolean,
): number | null => {
  if (!completed) return index;
  const exercise = exercises[index];
  // 左右を1セットずつ行う種目は、反対側を終えてから次へ回す
  const midPair = exercise && pairedSets(exercise) && (done[index] ?? 0) % 2 === 1;
  if (order === "straight" || midPair) {
    if (hasRemaining(exercise, done[index])) return index;
    const first = exercises.findIndex((e, i) => hasRemaining(e, done[i]));
    return first >= 0 ? first : null;
  }
  for (let offset = 1; offset <= exercises.length; offset++) {
    const candidate = (index + offset) % exercises.length;
    if (hasRemaining(exercises[candidate], done[candidate])) return candidate;
  }
  return null;
};

/** いまの種目の次に行う、別の種目。残っていなければ null */
export const upcomingExerciseIndex = (
  exercises: Exercise[],
  done: number[],
  index: number,
  order: SessionOrder,
): number | null => {
  const start = order === "circuit" ? index + 1 : 0;
  return (
    exercises
      .map((_, offset) => (start + offset) % exercises.length)
      .find((i) => i !== index && hasRemaining(exercises[i], done[i])) ?? null
  );
};

export type AutoNextTarget =
  | { kind: "hold"; index: number; set: number; minutes: number }
  | {
      kind: "reps";
      index: number;
      set: number;
      reps: number;
      note: string | null | undefined;
      name: string;
    };

/** 休憩やストレッチのあとに自動で始める次のセットを決める。対象が無ければ null */
export const nextAutoStart = (
  exercises: Exercise[],
  done: number[],
  picked: number | null,
): AutoNextTarget | null => {
  const index = currentExerciseIndex(exercises, done, picked);
  if (index === null) return null;
  const exercise = exercises[index];
  if (!exercise) return null;
  const set = (done[index] ?? 0) + 1;
  if (exercise.minutes && exercise.minutes > 0) {
    return { kind: "hold", index, set, minutes: exercise.minutes };
  }
  if (exercise.reps && exercise.reps > 0) {
    return {
      kind: "reps",
      index,
      set,
      reps: exercise.reps,
      note: exercise.note,
      name: exercise.name,
    };
  }
  return null;
};

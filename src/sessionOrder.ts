import type { Exercise } from "../shared/schema.ts";
import type { SessionOrder } from "./prefs.ts";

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
  if (order === "straight") {
    if (hasRemaining(exercises[index], done[index])) return index;
    const first = exercises.findIndex((e, i) => hasRemaining(e, done[i]));
    return first >= 0 ? first : null;
  }
  for (let offset = 1; offset <= exercises.length; offset++) {
    const candidate = (index + offset) % exercises.length;
    if (hasRemaining(exercises[candidate], done[candidate])) return candidate;
  }
  return null;
};

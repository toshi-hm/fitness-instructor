import type { Exercise, Workout } from "../shared/schema.ts";
import { parseDose } from "./dose.ts";
import { findHowTo } from "./howto.ts";
import type { SessionOrder } from "./prefs.ts";
import { currentExerciseIndex } from "./sessionOrder.ts";
import { parseRestSeconds } from "./shorten.ts";

export interface Progress {
  startedAt: number;
  exercises: Exercise[];
  /** 種目ごとの、終えたセット数 */
  done: number[];
  /** チェックなしで記録するときも、後から足した未実施の種目は含めない */
  plannedCount?: number;
}

export const pickedAfterAppend = (progress: Progress, picked: number | null, measuring: boolean) =>
  !measuring && currentExerciseIndex(progress.exercises, progress.done, null) === null
    ? progress.exercises.length
    : picked;

/** 前回の記録は、休憩の指定が無い回か重りを付けた回の最新を使う。目安も無ければ休憩指定付きの最新を使う */
export const lastExerciseForAppend = (
  history: Workout[],
  name: string,
  hasHowTo: boolean,
): Exercise | null => {
  const past = history.flatMap((w) => w.exercises).filter((e) => e.name === name);
  const preferred = past.find((e) => Boolean(e.weight_kg) || !parseRestSeconds(e.note));
  if (preferred) return preferred;
  return hasHowTo ? null : (past[0] ?? null);
};

export const appendExercise = (progress: Progress, name: string, history: Workout[]): Progress => {
  if (progress.exercises.length >= 30) return progress;
  const found = findHowTo(name);
  const hasHowTo = Boolean(found?.exact);
  const previous = lastExerciseForAppend(history, name, hasHowTo);
  if (!previous && !hasHowTo) return progress;
  const exercise = previous ?? { name, ...parseDose(found!.howTo.dose) };
  return {
    ...progress,
    plannedCount: progress.plannedCount ?? progress.exercises.length,
    exercises: [...progress.exercises, { ...exercise }],
    done: [...progress.done, 0],
  };
};

/** 後から足した種目で、1セットも終えておらず計測中でもないものだけ外せる */
export const canRemoveExercise = (progress: Progress, index: number, holdingIndex: number | null) =>
  progress.plannedCount !== undefined &&
  index >= progress.plannedCount &&
  index < progress.exercises.length &&
  (progress.done[index] ?? 0) === 0 &&
  holdingIndex !== index;

const nextUnfinishedFrom = (exercises: Exercise[], done: number[], start: number) => {
  for (let offset = 0; offset < exercises.length; offset++) {
    const j = (start + offset) % exercises.length;
    if ((done[j] ?? 0) < (exercises[j]!.sets ?? 1)) return j;
  }
  return null;
};

export const removeExercise = <TSwapped extends { index: number }, THold extends { index: number }>(
  progress: Progress,
  index: number,
  picked: number | null,
  swapped: TSwapped | null,
  hold: THold | null,
  order: SessionOrder,
): {
  progress: Progress;
  picked: number | null;
  swapped: TSwapped | null;
  hold: THold | null;
} | null => {
  if (!canRemoveExercise(progress, index, hold?.index ?? null)) return null;
  const exercises = progress.exercises.filter((_, j) => j !== index);
  const done = progress.done.filter((_, j) => j !== index);
  const nextPicked =
    picked === null
      ? null
      : picked === index
        ? order === "straight"
          ? currentExerciseIndex(exercises, done, null)
          : nextUnfinishedFrom(exercises, done, index)
        : picked > index
          ? picked - 1
          : picked;
  const nextSwapped =
    swapped === null || swapped.index === index
      ? null
      : swapped.index > index
        ? { ...swapped, index: swapped.index - 1 }
        : swapped;
  const nextHold =
    hold === null ? null : hold.index > index ? { ...hold, index: hold.index - 1 } : hold;
  return {
    progress: { ...progress, exercises, done },
    picked: nextPicked,
    swapped: nextSwapped,
    hold: nextHold,
  };
};

import type { Exercise, Workout } from "../shared/schema.ts";
import { parseDose } from "./dose.ts";
import { findHowTo } from "./howto.ts";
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

/** インターバル（休憩の指定がある回）を除いた最新の記録。重りを付けた回はそのまま引き継ぐ */
export const lastNonIntervalExercise = (history: Workout[], name: string): Exercise | null =>
  history.flatMap((w) => w.exercises).find((e) => e.name === name && !parseRestSeconds(e.note)) ??
  null;

export const appendExercise = (progress: Progress, name: string, history: Workout[]): Progress => {
  if (progress.exercises.length >= 30) return progress;
  const previous = lastNonIntervalExercise(history, name);
  const found = findHowTo(name);
  if (!previous && !found?.exact) return progress;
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

const shiftIndex = (target: number | null, removed: number) => {
  if (target === null || target === removed) return null;
  return target > removed ? target - 1 : target;
};

export const removeExercise = <TSwapped extends { index: number }, THold extends { index: number }>(
  progress: Progress,
  index: number,
  picked: number | null,
  swapped: TSwapped | null,
  hold: THold | null,
): {
  progress: Progress;
  picked: number | null;
  swapped: TSwapped | null;
  hold: THold | null;
} | null => {
  if (!canRemoveExercise(progress, index, hold?.index ?? null)) return null;
  const nextSwapped =
    swapped === null || swapped.index === index
      ? null
      : swapped.index > index
        ? { ...swapped, index: swapped.index - 1 }
        : swapped;
  const nextHold =
    hold === null ? null : hold.index > index ? { ...hold, index: hold.index - 1 } : hold;
  return {
    progress: {
      ...progress,
      exercises: progress.exercises.filter((_, j) => j !== index),
      done: progress.done.filter((_, j) => j !== index),
    },
    picked: shiftIndex(picked, index),
    swapped: nextSwapped,
    hold: nextHold,
  };
};

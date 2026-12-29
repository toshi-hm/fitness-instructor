import type { Exercise, Workout } from "../shared/schema.ts";
import { parseDose } from "./dose.ts";
import { lastTime } from "./exercises.ts";
import { findHowTo } from "./howto.ts";
import { currentExerciseIndex } from "./sessionOrder.ts";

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

export const appendExercise = (progress: Progress, name: string, history: Workout[]): Progress => {
  if (progress.exercises.length >= 30) return progress;
  const previous = lastTime(history, name)?.exercise;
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

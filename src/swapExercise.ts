import type { Exercise, Workout } from "../shared/schema.ts";
import { parseDose } from "./dose.ts";
import { lastTime } from "./exercises.ts";
import { findHowTo } from "./howto.ts";
import { exerciseLevel } from "./levels.ts";

const swappableHowTo = (name: string) => {
  const found = findHowTo(name);
  if (!found?.exact || found.howTo.gear) return null;
  return found.howTo;
};

/** いまの種目から替えられる前後の種目名。器具が要る種目や、すでに同じ運動にある種目は除く */
export const swapCandidates = (name: string, exercises: readonly Exercise[]) => {
  const { previous, next } = exerciseLevel(name);
  const canUse = (candidate: string | undefined) =>
    candidate && !exercises.some((e) => e.name === candidate) && swappableHowTo(candidate)
      ? candidate
      : undefined;
  return { previous: canUse(previous), next: canUse(next) };
};

/** 替えた先の種目を作る。セット数は引き継ぎ、回数や秒は目安と前回の記録から決める */
export const buildSwappedExercise = (
  current: Exercise,
  targetName: string,
  history: Workout[],
): Exercise | null => {
  const howTo = swappableHowTo(targetName);
  if (!howTo) return null;
  const parsed = parseDose(howTo.dose);
  const last = lastTime(history, targetName)?.exercise;
  const sets = current.sets ?? parsed.sets;
  const timed = parsed.minutes !== undefined;
  const minutes = timed
    ? last?.minutes && last.minutes > 0
      ? last.minutes
      : parsed.minutes
    : undefined;
  const reps = !timed ? (last?.reps && last.reps > 0 ? last.reps : parsed.reps) : undefined;
  const bothSides = howTo.dose.includes("左右");
  const note = bothSides
    ? timed && typeof sets === "number" && sets % 2 === 0
      ? `左右${sets / 2}回ずつ`
      : "左右"
    : undefined;
  return {
    name: howTo.name,
    ...(sets !== undefined && { sets }),
    ...(minutes !== undefined && { minutes }),
    ...(reps !== undefined && { reps }),
    ...(note !== undefined && { note }),
  };
};

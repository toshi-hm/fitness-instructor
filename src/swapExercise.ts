import type { Exercise, Workout } from "../shared/schema.ts";
import { parseDose } from "./dose.ts";
import { lastTime } from "./exercises.ts";
import { findHowTo } from "./howto.ts";
import { exerciseLevel } from "./levels.ts";
import { pairedSets, parseRestSeconds } from "./shorten.ts";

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
  // 重りを付けた回は回数が少ないので、自重の目安にしない
  const previous = last?.weight_kg ? undefined : last;
  const minutes = parsed.minutes && (previous?.minutes || parsed.minutes);
  const reps = parsed.minutes ? undefined : previous?.reps || parsed.reps;
  // 秒で計る左右の種目は、片側ずつを1セットと数える
  const rounds = pairedSets(current) ? Math.ceil((current.sets ?? 1) / 2) : (current.sets ?? 1);
  const bothSides = howTo.dose.includes("左右");
  const paired = bothSides && minutes !== undefined;
  const sets = paired ? Math.min(rounds, 25) * 2 : rounds;
  const sideNote = paired ? `左右${sets / 2}回ずつ` : bothSides ? "左右" : undefined;
  const rest = parseRestSeconds(current.note);
  const restNote = rest !== null ? `休憩${rest}秒` : undefined;
  const note = [sideNote, restNote].filter(Boolean).join("、") || undefined;
  return {
    name: howTo.name,
    // ウォーキングのように、もともとセットで数えない種目には付けない
    ...((current.sets || paired) && { sets }),
    ...(minutes !== undefined && { minutes }),
    ...(reps !== undefined && { reps }),
    ...(note !== undefined && { note }),
  };
};

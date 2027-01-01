import type { Exercise, Workout } from "../shared/schema.ts";
import { distanceOf, withDistance } from "./distance.ts";
import { findHowTo, normalize } from "./howto.ts";

/** 種目の内訳がない記録（「ランニング3km」など）は、題名を種目とみなす */
const exercisesOf = ({ title, exercises }: Workout): Exercise[] => {
  if (exercises.length > 0) return exercises;
  const km = distanceOf(title);
  return [{ name: withDistance(title, null) ?? title, note: km ? `${km}km` : null }];
};

/** その種目を行った運動と、そのときの内容。別の呼び方の記録も含み、近い名前の種目は含めない。history の順のまま返す */
export const exerciseHistory = (history: readonly Workout[], name: string) => {
  const found = findHowTo(name);
  const names = found?.exact ? [found.howTo.name, ...(found.howTo.aliases ?? [])] : [name];
  const keys = new Set(names.map(normalize));
  return history.flatMap((w) => {
    const all = exercisesOf(w);
    const exercises = all
      .filter((e) => keys.has(normalize(e.name)))
      // 1 種目だけの運動なら、運動の時間がその種目の時間になる
      .map((e) => (all.length === 1 && !e.reps && !e.minutes ? { ...e, minutes: w.minutes } : e));
    return exercises.length > 0 ? [{ id: w.id, date: w.date, exercises }] : [];
  });
};

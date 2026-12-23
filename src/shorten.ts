import type { Exercise } from "../shared/schema.ts";
import { isStretch } from "./cooldown.ts";
import type { Menu } from "./menus.ts";

/** 左右を1セットずつに分けて数える種目 */
export const pairedSets = (exercise: Exercise) => /左右\d+回ずつ/.test(exercise.note ?? "");

/** 回数は1回3秒。左右をセットで分ける種目は二重に数えない。 */
export const estimateSeconds = (exercises: Exercise[], restSeconds = 90) => {
  const active = exercises.reduce((total, exercise) => {
    const seconds = exercise.minutes ? exercise.minutes * 60 : (exercise.reps ?? 0) * 3;
    const sides = exercise.note?.includes("左右") && !pairedSets(exercise) ? 2 : 1;
    return total + seconds * sides * (exercise.sets ?? 1);
  }, 0);
  const sets = exercises.reduce((total, exercise) => total + (exercise.sets ?? 1), 0);
  return active + Math.max(0, sets - 1) * restSeconds;
};

export const shortenMenu = (menu: Menu, minutes: 5 | 10, restSeconds = 90): Menu => {
  if (menu.minutes <= minutes) return menu;
  const budget = minutes * 60;
  // ストレッチは間を空けずに続ける
  const rest = menu.exercises.every((e) => isStretch(e.name)) ? 0 : restSeconds;
  const exercises = menu.exercises.map((exercise) => ({ ...exercise }));
  // 先頭の種目を優先し、種目を外す前に後ろからセットを減らす。
  for (const exercise of exercises.toReversed()) {
    const step = pairedSets(exercise) ? 2 : 1;
    while ((exercise.sets ?? 1) > step && estimateSeconds(exercises, rest) > budget) {
      exercise.sets = (exercise.sets ?? 1) - step;
    }
  }
  while (exercises.length > 1 && estimateSeconds(exercises, rest) > budget) {
    exercises.pop();
  }
  return {
    ...menu,
    minutes: Math.ceil(estimateSeconds(exercises, rest) / 60),
    exercises,
  };
};

import type { Exercise } from "../shared/schema.ts";
import { isStretch } from "./cooldown.ts";
import type { Menu } from "./menus.ts";

const MIN_REST_SECONDS = 5;
const MAX_REST_SECONDS = 300;

/** 種目の note から休憩秒数を読む。5〜300秒の外や読めない書き方は null */
export const parseRestSeconds = (note: string | null | undefined): number | null => {
  if (!note) return null;
  const match = note.match(/休憩\s*(\d+)\s*秒/);
  if (!match) return null;
  const seconds = Number(match[1]);
  return seconds >= MIN_REST_SECONDS && seconds <= MAX_REST_SECONDS ? seconds : null;
};

/** その種目のセットのあとの休憩秒数。note に有効な指定があればそれを使い、なければ設定値 */
export const exerciseRestSeconds = (note: string | null | undefined, fallback: number): number =>
  parseRestSeconds(note) ?? fallback;

/** 左右を1セットずつに分けて数える種目 */
export const pairedSets = (exercise: Exercise) => /左右\d+回ずつ/.test(exercise.note ?? "");

/** 回数は1回3秒。左右をセットで分ける種目は二重に数えない。 */
export const estimateSeconds = (exercises: Exercise[], restSeconds = 90) => {
  const active = exercises.reduce((total, exercise) => {
    const seconds = exercise.minutes ? exercise.minutes * 60 : (exercise.reps ?? 0) * 3;
    const sides = exercise.note?.includes("左右") && !pairedSets(exercise) ? 2 : 1;
    return total + seconds * sides * (exercise.sets ?? 1);
  }, 0);
  // 運動モードと同じく、ストレッチのあとと最後のセットのあとは休まない
  const rest = exercises.reduce((total, exercise, i) => {
    if (isStretch(exercise.name)) return total;
    const count = (exercise.sets ?? 1) - (i === exercises.length - 1 ? 1 : 0);
    return total + count * exerciseRestSeconds(exercise.note, restSeconds);
  }, 0);
  return active + rest;
};

export const shortenMenu = (menu: Menu, minutes: 5 | 10, restSeconds = 90): Menu => {
  if (menu.minutes <= minutes) return menu;
  const budget = minutes * 60;
  const exercises = menu.exercises.map((exercise) => ({ ...exercise }));
  // 先頭の種目を優先し、種目を外す前に後ろからセットを減らす。
  for (const exercise of exercises.toReversed()) {
    const step = pairedSets(exercise) ? 2 : 1;
    while ((exercise.sets ?? 1) > step && estimateSeconds(exercises, restSeconds) > budget) {
      exercise.sets = (exercise.sets ?? 1) - step;
    }
  }
  while (exercises.length > 1 && estimateSeconds(exercises, restSeconds) > budget) {
    exercises.pop();
  }
  return {
    ...menu,
    minutes: Math.ceil(estimateSeconds(exercises, restSeconds) / 60),
    exercises,
  };
};

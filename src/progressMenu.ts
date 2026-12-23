import type { Exercise, Workout } from "../shared/schema.ts";
import { isStretch } from "./cooldown.ts";
import { holdSeconds, lastTime } from "./exercises.ts";
import type { Menu } from "./menus.ts";
import { estimateSeconds, parseRestSeconds } from "./shorten.ts";

const MAX_REPS = 30;
const MAX_SECONDS = 120;
const MAX_GAP_DAYS = 28;

const repStep = (effort: number | null) => (effort === 1 ? 2 : effort === 3 ? 0 : 1);
const secondStep = (effort: number | null) => (effort === 1 ? 10 : effort === 3 ? 0 : 5);

const nextValue = (prev: number, base: number, step: number, max: number, gapDays: number) => {
  if (gapDays > MAX_GAP_DAYS) return Math.min(prev, base);
  return prev >= max ? prev : Math.min(max, prev + step);
};

/** 自重の目安にできる前回の記録。重りを付けた回やインターバルの回は、回数や秒が少ないので使わない */
export const lastComparable = (history: Workout[], name: string) =>
  lastTime(
    history.filter(
      (w) => !w.exercises.some((e) => e.name === name && (e.weight_kg || parseRestSeconds(e.note))),
    ),
    name,
  );

const adjustExercise = (exercise: Exercise, history: Workout[], date: string): Exercise => {
  // 休憩の長さを決めた種目（インターバル）は、動く長さとの組み合わせに意味があるので変えない
  if (isStretch(exercise.name) || parseRestSeconds(exercise.note)) return { ...exercise };
  const last = lastComparable(history, exercise.name);
  if (!last) return { ...exercise };
  const gapDays = Math.round((Date.parse(date) - Date.parse(last.date)) / 86_400_000);

  const menuReps = exercise.reps ?? null;
  const menuMinutes = exercise.minutes ?? null;
  const prevReps = last.exercise.reps ?? null;
  const prevMinutes = last.exercise.minutes ?? null;

  if (menuReps && !menuMinutes && prevReps && !prevMinutes) {
    return {
      ...exercise,
      reps: nextValue(prevReps, menuReps, repStep(last.effort), MAX_REPS, gapDays),
    };
  }
  if (menuMinutes && !menuReps && prevMinutes && !prevReps) {
    const seconds = nextValue(
      holdSeconds(prevMinutes),
      holdSeconds(menuMinutes),
      secondStep(last.effort),
      MAX_SECONDS,
      gapDays,
    );
    return { ...exercise, minutes: seconds / 60 };
  }
  return { ...exercise };
};

/** 履歴の直近の結果に合わせて、メニューの種目ごとの回数・秒を少しずつ増やす */
export const progressMenu = (menu: Menu, history: Workout[], date: string): Menu => {
  // 軽く動きたい日に選ぶので、増やさない
  if (menu.id === "gentle") return menu;
  const eligible = history.filter((w) => w.status === "done" && w.date <= date);
  const exercises = menu.exercises.map((exercise) => adjustExercise(exercise, eligible, date));
  const added = estimateSeconds(exercises) - estimateSeconds(menu.exercises);
  return { ...menu, minutes: Math.max(1, menu.minutes + Math.ceil(added / 60)), exercises };
};

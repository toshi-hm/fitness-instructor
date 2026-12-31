import type { Day, Workout } from "../shared/schema.ts";
import { addDays } from "./api.ts";
import { sessionKey } from "./exercises.ts";

/** 運動モードの途中経過が端末に残っているか */
export const hasSessionProgress = (workoutId: string): boolean => {
  try {
    return localStorage.getItem(sessionKey(workoutId)) !== null;
  } catch {
    return false;
  }
};

/** 保存領域が使えないときは、途中経過を消せたことにしない。 */
export const clearSessionProgress = (workoutId: string): boolean => {
  try {
    localStorage.removeItem(sessionKey(workoutId));
    return true;
  } catch (error) {
    console.info("途中経過を端末から消せません", error);
    return false;
  }
};

/** 昨日から 7 日前までに残っている、カレンダー未登録の予定のうちいちばん新しい 1 件 */
export const pickLeftover = (
  days: readonly Day[],
  todayDate: string,
  hasProgress: (workoutId: string) => boolean = () => false,
): Workout | null => {
  const oldest = addDays(todayDate, -7);
  const candidates = days
    .filter((d) => d.date >= oldest && d.date < todayDate)
    .toSorted((a, b) => b.date.localeCompare(a.date));
  for (const day of candidates) {
    for (let i = day.workouts.length - 1; i >= 0; i--) {
      const w = day.workouts[i];
      if (w && w.status === "planned" && !w.on_calendar && !hasProgress(w.id)) return w;
    }
  }
  return null;
};

/** YYYY-MM-DD を「M/D」にする */
export const shortDate = (date: string): string =>
  `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;

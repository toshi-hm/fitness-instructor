import type { Workout } from "../shared/schema.ts";
import { addDays, weekOf } from "./api.ts";

export const activity = (history: Pick<Workout, "date" | "status" | "minutes">[], end: string) => {
  const minutes = new Map<string, number>();
  for (const w of history) {
    if (w.status !== "done" || w.date > end) continue;
    minutes.set(w.date, (minutes.get(w.date) ?? 0) + w.minutes);
  }
  const monday = weekOf(end)[0]!;
  const weeks = [...new Set([...minutes.keys()].map((date) => weekOf(date)[0]!))].sort();
  const activeWeeks = new Set(weeks);
  let streak = 0;
  let cursor = activeWeeks.has(monday) ? monday : addDays(monday, -7);
  while (activeWeeks.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -7);
  }
  let longest = 0;
  let run = 0;
  let previous = "";
  for (const week of weeks) {
    run = previous && addDays(previous, 7) === week ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = week;
  }
  const calendar = Array.from({ length: 12 }, (_, i) =>
    weekOf(addDays(monday, (i - 11) * 7)).map((date) => ({
      date,
      minutes: date > end ? null : (minutes.get(date) ?? 0),
    })),
  );
  return {
    calendar,
    streak,
    longest,
    thisWeek: [...minutes.keys()].filter((date) => date >= monday).length,
    hasRecords: minutes.size > 0,
  };
};

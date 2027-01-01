import type { Exercise, Workout } from "../shared/schema.ts";
import { bestMetric, bestValue, compareBest } from "./exercises.ts";

/** 同じ値なら最初の日を残す。履歴は最大300件 */
export const personalBests = (history: Workout[], end: string) => {
  const start = new Date(Date.parse(end) - 29 * 86_400_000).toISOString().slice(0, 10);
  const all = history
    .toReversed()
    .filter((w) => w.status === "done" && w.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date))
    .flatMap((w, order) =>
      w.exercises.map((exercise) => ({
        exercise: {
          ...exercise,
          minutes:
            exercise.minutes ?? (w.exercises.length === 1 && !exercise.reps ? w.minutes : null),
        } satisfies Exercise,
        date: w.date,
        order,
      })),
    );
  return [...new Set(all.map((r) => r.exercise.name))]
    .flatMap((name) => {
      const rows = all.filter((r) => r.exercise.name === name);
      const metric = bestMetric(rows.map((r) => r.exercise));
      if (!metric) return [];
      const comparable = rows.filter((r) => bestValue(r.exercise, metric) > 0);
      const best = comparable.toSorted((a, b) => compareBest(b.exercise, a.exercise, metric))[0];
      if (!best) return [];
      const updated =
        best.date >= start &&
        comparable.some(
          (r) => r.order < best.order && compareBest(best.exercise, r.exercise, metric) > 0,
        );
      return [{ name, metric, ...best, updated }];
    })
    .sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name, "ja"));
};

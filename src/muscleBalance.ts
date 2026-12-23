import type { Workout } from "../shared/schema.ts";
import { findHowTo, GROUPS } from "./howto.ts";

type Entry = Pick<Workout, "date" | "status" | "exercises">;

export const muscleBalance = (workouts: Entry[], history: Entry[], from: string, to: string) => {
  const groups = new Map<string, string>();
  const groupOf = (name: string) => {
    let group = groups.get(name);
    if (group === undefined) {
      group = findHowTo(name)?.howTo.group ?? "その他";
      groups.set(name, group);
    }
    return group;
  };
  return [...GROUPS, "その他"].map((group) => {
    const matches = (w: Entry) => w.exercises.filter((e) => groupOf(e.name) === group);
    const sets = workouts
      .filter((w) => w.status === "done" && w.date >= from && w.date <= to)
      .flatMap(matches)
      .reduce((total, e) => total + (e.sets ?? 1), 0);
    const last = [...history, ...workouts]
      .filter((w) => w.status === "done" && w.date <= to && matches(w).length > 0)
      .map((w) => w.date)
      .sort()
      .at(-1);
    return { group, sets, last: last ?? null };
  });
};

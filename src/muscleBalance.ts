import type { Workout } from "../shared/schema.ts";
import { findHowTo, GROUPS } from "./howto.ts";

type Record = Pick<Workout, "date" | "status" | "exercises">;

export const muscleBalance = (workouts: Record[], history: Record[], from: string, to: string) =>
  [...GROUPS, "その他"].map((group) => {
    const matches = (w: Record) =>
      w.exercises.filter((e) => (findHowTo(e.name)?.howTo.group ?? "その他") === group);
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

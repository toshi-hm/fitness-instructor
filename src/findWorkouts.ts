import type { Workout } from "../shared/schema.ts";
import { findHowTo, normalize, toReading } from "./howto.ts";

const aliasesOf = (name: string) => {
  const found = findHowTo(name);
  return found?.exact ? [found.howTo.name, ...(found.howTo.aliases ?? [])] : [];
};

const textsOf = (w: Workout) => [
  w.title,
  ...aliasesOf(w.title),
  ...(w.note ? [w.note] : []),
  ...w.exercises.flatMap((e) => [e.name, ...aliasesOf(e.name), ...(e.note ? [e.note] : [])]),
];

const matches = (text: string, word: string) =>
  normalize(text).includes(normalize(word)) || toReading(text).includes(toReading(word));

/** 題名・種目（別名を含む）・メモに、すべてのことばを含む運動を新しい順で返す */
export const findWorkouts = (workouts: readonly Workout[], query: string): Workout[] => {
  const words = query
    .normalize("NFKC")
    .split(/[\s・()]+/)
    .filter(Boolean);
  if (words.length === 0) return [];
  return workouts
    .filter((w) => {
      const texts = textsOf(w);
      return words.every((word) => texts.some((text) => matches(text, word)));
    })
    .toSorted((a, b) => b.date.localeCompare(a.date));
};

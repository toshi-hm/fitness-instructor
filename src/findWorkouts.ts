import type { Workout } from "../shared/schema.ts";
import { findHowTo, normalize, toReading } from "./howto.ts";

const aliasesOf = (name: string) => {
  const found = findHowTo(name);
  return found?.exact ? [found.howTo.name, ...(found.howTo.aliases ?? [])] : [];
};

/** 題名・メモ用: かっこの中身を残すため、かっこ記号だけを取り除く */
const unwrapParens = (text: string) => text.normalize("NFKC").replace(/[()]/g, "");

const toPair = (text: string) => ({
  norm: normalize(text).toLowerCase(),
  reading: toReading(text).toLowerCase(),
});

const textsOf = (w: Workout) => [
  toPair(unwrapParens(w.title)),
  ...aliasesOf(w.title).map(toPair),
  ...(w.note ? [toPair(unwrapParens(w.note))] : []),
  ...w.exercises.flatMap((e) => [
    toPair(e.name),
    ...aliasesOf(e.name).map(toPair),
    ...(e.note ? [toPair(unwrapParens(e.note))] : []),
  ]),
];

export interface IndexedWorkout {
  workout: Workout;
  texts: { norm: string; reading: string }[];
}

/** 履歴を新しい順に並べ、検索用の文字列を前もって作る */
export const indexWorkouts = (workouts: readonly Workout[]): IndexedWorkout[] =>
  workouts
    .toSorted((a, b) => b.date.localeCompare(a.date))
    .map((workout) => ({ workout, texts: textsOf(workout) }));

/** 前もって作った検索用データから、すべてのことばを含む運動を返す */
export const searchIndexedWorkouts = (
  indexed: readonly IndexedWorkout[],
  query: string,
): Workout[] => {
  const words = query
    .normalize("NFKC")
    .split(/[\s・()]+/)
    .filter(Boolean)
    .map((word) => ({
      norm: normalize(word).toLowerCase(),
      reading: toReading(word).toLowerCase(),
    }));
  if (words.length === 0) return [];
  return indexed
    .filter(({ texts }) =>
      words.every((w) =>
        texts.some((t) => t.norm.includes(w.norm) || t.reading.includes(w.reading)),
      ),
    )
    .map(({ workout }) => workout);
};

/** 題名・種目（別名を含む）・メモに、すべてのことばを含む運動を新しい順で返す */
export const findWorkouts = (workouts: readonly Workout[], query: string): Workout[] =>
  searchIndexedWorkouts(indexWorkouts(workouts), query);

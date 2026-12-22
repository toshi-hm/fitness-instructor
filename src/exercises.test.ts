import { expect, test } from "bun:test";

import { toActual } from "./exercises.ts";

const plan = [
  { name: "スクワット", sets: 3, reps: 12 },
  { name: "ローイング", sets: 3 },
  { name: "ストレッチ", minutes: 5 },
];

test("実績: チェックしたセット数だけを残し、チェックが無ければ予定どおりとみなす", () => {
  expect(toActual(plan, [2, 0, 1])).toEqual([
    { name: "スクワット", sets: 2, reps: 12 },
    { name: "ストレッチ", minutes: 5 },
  ]);
  expect(toActual(plan, [0, 0, 0])).toEqual(plan);
});

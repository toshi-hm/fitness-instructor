import { expect, test } from "bun:test";

import { readExercises, toActual } from "./exercises.ts";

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

test("種目の入力: 種目ごとに値を読み、空欄は「なし」にする", () => {
  const form = new FormData();
  const rows = [
    ["スクワット", "12", "3", "", "", "ゆっくり"],
    ["ランニング", "", "", "", "20", ""],
  ];
  for (const row of rows) {
    for (const [i, key] of ["name", "reps", "sets", "weight", "minutes", "note"].entries()) {
      form.append(`ex_${key}`, row[i] ?? "");
    }
  }
  const none = { reps: null, sets: null, weight_kg: null, minutes: null, note: null };
  expect(readExercises(form)).toEqual([
    { ...none, name: "スクワット", reps: 12, sets: 3, note: "ゆっくり" },
    { ...none, name: "ランニング", minutes: 20 },
  ]);
});

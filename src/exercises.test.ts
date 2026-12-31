import { expect, test } from "bun:test";

import type { Workout } from "../shared/schema.ts";
import {
  canEditPlan,
  describe,
  formatDuration,
  holdSeconds,
  lastTime,
  newBests,
  readExercises,
  toActual,
  unitOf,
} from "./exercises.ts";

const plan = [
  { name: "スクワット", sets: 3, reps: 12 },
  { name: "ローイング", sets: 3 },
  { name: "ストレッチ", minutes: 5 },
];

test("前回の記録: 同じ種目を最後に行った運動のきつさも返す", () => {
  const history = [
    { date: "2026-12-24", exercises: [{ name: "プランク" }], effort: 1 },
    { date: "2026-12-23", exercises: plan, effort: null },
    { date: "2026-12-22", exercises: plan, effort: 1 },
  ] as Workout[];
  expect(lastTime(history, "スクワット")).toEqual({
    date: "2026-12-23",
    exercise: { name: "スクワット", sets: 3, reps: 12 },
    effort: null,
  });
  expect(lastTime(history, "プランク")?.effort).toBe(1);
  expect(lastTime(history, "未知の種目")).toBeNull();
});

test("実績: チェックしたセット数だけを残し、チェックが無ければ予定どおりとみなす", () => {
  expect(toActual(plan, [2, 0, 1], undefined)).toEqual([
    { name: "スクワット", sets: 2, reps: 12 },
    { name: "ストレッチ", minutes: 5 },
  ]);
  expect(toActual(plan, [0, 0, 0], undefined)).toEqual(plan);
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

test("時間の表示: 1分未満や割り切れない分は秒まで丸めて表す", () => {
  expect(formatDuration(0.5)).toBe("30秒");
  expect(formatDuration(1.5)).toBe("1分30秒");
  expect(formatDuration(5)).toBe("5分");
  expect(formatDuration(0.33)).toBe("20秒");
  expect(holdSeconds(0.33)).toBe(20);
  expect(describe({ name: "プランク", sets: 3, minutes: 0.5 })).toBe("3セット 30秒");
  expect(describe({ name: "プランク", minutes: 1.5 })).toBe("1分30秒");
});

test("最高の更新: 重量・回数・時間の順に比べ、同じ種目はまとめ、はじめての種目・同じ記録・重りの有無が違う記録は含めない", () => {
  const past = (exercises: Workout["exercises"]) => ({ exercises }) as Workout;
  const history = [
    past([{ name: "腕立て伏せ", reps: 10, sets: 5 }]),
    past([
      { name: "腕立て伏せ", reps: 12 },
      { name: "プランク", minutes: 0.5 },
      { name: "スクワット", reps: 15 },
      { name: "ランジ", reps: 5, weight_kg: 10 },
    ]),
  ];
  expect(
    newBests(history, [
      { name: "腕立て伏せ", reps: 13, sets: 2 },
      { name: "腕立て伏せ", reps: 15 },
      { name: "プランク", minutes: 0.75 },
      { name: "スクワット", reps: 15 },
      { name: "ランジ", reps: 20 },
    ]),
  ).toEqual([
    { name: "腕立て伏せ", now: "15回", best: "12回" },
    { name: "プランク", now: "45秒", best: "30秒" },
  ]);
});

test("予定の種目を直す: 途中の記録が無い予定だけ。提案や終えた運動では出さない", () => {
  const at = (status: Workout["status"]) => ({ status, exercises: [] }) as unknown as Workout;
  expect(canEditPlan(at("planned"), false)).toBe(true);
  expect(canEditPlan(at("planned"), true)).toBe(false);
  for (const status of ["proposed", "done", "skipped"] as const) {
    expect(canEditPlan(at(status), false)).toBe(false);
  }
});

test("数え方: 走る種目は距離、プランクなどは秒数、筋トレは回数、知らない種目は決めない", () => {
  expect(unitOf({ name: "ランニング", minutes: 0.5 })).toBe("distance");
  expect(unitOf({ name: "ジョギング" })).toBe("distance");
  expect(unitOf({ name: "サイクリング" })).toBe("distance");
  expect(unitOf({ name: "プランク" })).toBe("seconds");
  expect(unitOf({ name: "腕立て伏せ" })).toBe("reps");
  expect(unitOf({ name: "懸垂" })).toBe("reps");
  expect(unitOf({ name: "ヨガ" })).toBeNull();
  expect(unitOf({ name: "" })).toBeNull();
});

test("入力: 秒数は分に直して読み、空なら分の欄を使う", () => {
  const form = new FormData();
  for (const [name, seconds, minutes] of [
    ["プランク", "45", ""],
    ["ヨガ", "", "20"],
  ] as const) {
    form.append("ex_name", name);
    form.append("ex_seconds", seconds);
    form.append("ex_minutes", minutes);
    form.append("ex_note", "");
  }
  expect(readExercises(form).map((e) => e.minutes)).toEqual([0.75, 20]);
});

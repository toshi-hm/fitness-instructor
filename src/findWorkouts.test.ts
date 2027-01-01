import { expect, test } from "bun:test";

import type { Workout } from "../shared/schema.ts";
import { findWorkouts } from "./findWorkouts.ts";

const workout = (
  overrides: Partial<Workout> & Pick<Workout, "id" | "date" | "title">,
): Workout => ({
  start_time: null,
  minutes: 20,
  kcal: 120,
  exercises: [],
  reason: null,
  status: "done",
  effort: null,
  note: null,
  on_calendar: false,
  ...overrides,
});

const SAMPLE: Workout[] = [
  workout({
    id: "w1",
    date: "2026-04-01",
    title: "上半身",
    exercises: [{ name: "腕立て伏せ", reps: 10, sets: 3 }],
    note: "朝に実施",
  }),
  workout({
    id: "w2",
    date: "2026-04-10",
    title: "下半身",
    exercises: [{ name: "スクワット", reps: 15, sets: 3, note: "ゆっくり下ろす" }],
  }),
  workout({
    id: "w3",
    date: "2026-04-05",
    title: "体幹メニュー",
    exercises: [{ name: "プランク", minutes: 1, sets: 2 }],
    note: "調子がよかった",
  }),
];

test("空の入力や空白だけでは結果を返さない", () => {
  expect(findWorkouts(SAMPLE, "")).toEqual([]);
  expect(findWorkouts(SAMPLE, "   　・() ")).toEqual([]);
});

test("かな・カナ・全角半角・別名で見つかる", () => {
  // ひらがな・カタカナ
  expect(findWorkouts(SAMPLE, "すくわっと").map((w) => w.id)).toEqual(["w2"]);
  expect(findWorkouts(SAMPLE, "ｽｸﾜｯﾄ").map((w) => w.id)).toEqual(["w2"]);
  // 漢字の読み
  expect(findWorkouts(SAMPLE, "うでたて").map((w) => w.id)).toEqual(["w1"]);
  // 種目の別名（腕立て伏せ -> プッシュアップ）
  expect(findWorkouts(SAMPLE, "プッシュアップ").map((w) => w.id)).toEqual(["w1"]);
  expect(findWorkouts(SAMPLE, "ぷっしゅあっぷ").map((w) => w.id)).toEqual(["w1"]);
});

test("運動メモと種目メモから見つかる", () => {
  expect(findWorkouts(SAMPLE, "朝").map((w) => w.id)).toEqual(["w1"]);
  expect(findWorkouts(SAMPLE, "ゆっくり").map((w) => w.id)).toEqual(["w2"]);
  expect(findWorkouts(SAMPLE, "上半身 朝").map((w) => w.id)).toEqual(["w1"]);
});

test("新しい順で返す", () => {
  const list = [
    workout({ id: "old", date: "2026-03-01", title: "スクワット" }),
    workout({ id: "newest", date: "2026-04-20", title: "スクワット" }),
    workout({ id: "mid", date: "2026-04-02", title: "スクワット" }),
  ];
  expect(findWorkouts(list, "スクワット").map((w) => w.id)).toEqual(["newest", "mid", "old"]);
});

test("該当なしは空配列を返す", () => {
  expect(findWorkouts(SAMPLE, "水泳")).toEqual([]);
  expect(findWorkouts(SAMPLE, "腕立て伏せ ゆっくり")).toEqual([]);
});

test("題名とメモはかっこの中身も含めて見つかる", () => {
  const list = [
    workout({
      id: "parens-title",
      date: "2026-04-12",
      title: "ランニング（雨）",
      exercises: [{ name: "ランニング", minutes: 20, note: "公園(夜)" }],
      note: "ペース控えめ（5分半）",
    }),
  ];
  expect(findWorkouts(list, "雨").map((w) => w.id)).toEqual(["parens-title"]);
  expect(findWorkouts(list, "夜").map((w) => w.id)).toEqual(["parens-title"]);
  expect(findWorkouts(list, "5分半").map((w) => w.id)).toEqual(["parens-title"]);
});

test("英字の大文字と小文字を区別しない", () => {
  const list = [
    workout({ id: "hiit", date: "2026-04-15", title: "HIIT" }),
    workout({ id: "run", date: "2026-04-14", title: "ランニング3km" }),
  ];
  expect(findWorkouts(list, "hiit").map((w) => w.id)).toEqual(["hiit"]);
  expect(findWorkouts(list, "3KM").map((w) => w.id)).toEqual(["run"]);
});

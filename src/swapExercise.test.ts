import { expect, test } from "bun:test";

import type { Exercise, Workout } from "../shared/schema.ts";
import { LEVELS } from "./levels.ts";
import { buildSwappedExercise, swapCandidates } from "./swapExercise.ts";

const workout = (exercises: Exercise[], date = "2026-04-01"): Workout => ({
  id: "w1",
  date,
  title: "テスト",
  start_time: null,
  minutes: 15,
  kcal: null,
  exercises,
  reason: null,
  status: "done",
  effort: 2,
  note: null,
  on_calendar: false,
});

test("回数→回数: セット数を引き継ぎ、前回の記録があればその回数を使う", () => {
  const current: Exercise = { name: "腕立て伏せ", reps: 12, sets: 3 };
  expect(buildSwappedExercise(current, "膝つき腕立て伏せ", [])).toEqual({
    name: "膝つき腕立て伏せ",
    sets: 3,
    reps: 8,
  });
  const history = [workout([{ name: "膝つき腕立て伏せ", reps: 14, sets: 2 }])];
  expect(buildSwappedExercise(current, "膝つき腕立て伏せ", history)).toEqual({
    name: "膝つき腕立て伏せ",
    sets: 3,
    reps: 14,
  });
});

test("回数→秒・秒→回数: minutes と reps の片方だけを持ち、前回の記録も使う", () => {
  const repEx: Exercise = { name: "デッドバグ", reps: 10, sets: 3, note: "左右" };
  const toTimed = buildSwappedExercise(repEx, "ホローホールド", []);
  expect(toTimed).toEqual({ name: "ホローホールド", sets: 3, minutes: 0.25 });
  expect(toTimed?.reps).toBeUndefined();

  const timedHistory = [workout([{ name: "ホローホールド", minutes: 0.5, sets: 2 }])];
  expect(buildSwappedExercise(repEx, "ホローホールド", timedHistory)).toEqual({
    name: "ホローホールド",
    sets: 3,
    minutes: 0.5,
  });

  const timedEx: Exercise = { name: "プランク", minutes: 0.5, sets: 3 };
  const toReps = buildSwappedExercise(timedEx, "プランクショルダータップ", []);
  expect(toReps).toEqual({
    name: "プランクショルダータップ",
    sets: 3,
    reps: 8,
    note: "左右",
  });
  expect(toReps?.minutes).toBeUndefined();
});

test("左右の付け外しと、前の note・weight_kg を残さない", () => {
  const weighted: Exercise = {
    name: "ヒップリフト",
    reps: 12,
    sets: 3,
    weight_kg: 10,
    note: "ゆっくり",
  };
  const bothSides = buildSwappedExercise(weighted, "片足ヒップリフト", []);
  expect(bothSides).toEqual({ name: "片足ヒップリフト", sets: 3, reps: 8, note: "左右" });
  expect(bothSides?.weight_kg).toBeUndefined();

  const back = buildSwappedExercise(bothSides!, "ヒップリフト", []);
  expect(back).toEqual({ name: "ヒップリフト", sets: 3, reps: 10 });
  expect(back?.note).toBeUndefined();
});

test("種目を替えても休憩の指定を引き継ぎ、ほかの note は付け直す", () => {
  const withRest: Exercise = {
    name: "ヒップリフト",
    reps: 12,
    sets: 3,
    note: "ゆっくり、休憩15秒",
  };
  const toBoth = buildSwappedExercise(withRest, "片足ヒップリフト", []);
  expect(toBoth).toEqual({ name: "片足ヒップリフト", sets: 3, reps: 8, note: "左右、休憩15秒" });

  const toSingle = buildSwappedExercise(toBoth!, "ヒップリフト", []);
  expect(toSingle).toEqual({ name: "ヒップリフト", sets: 3, reps: 10, note: "休憩15秒" });

  const invalidRest: Exercise = { name: "ヒップリフト", reps: 12, sets: 3, note: "休憩999秒" };
  expect(buildSwappedExercise(invalidRest, "片足ヒップリフト", [])?.note).toBe("左右");
});

test("インターバルの記録は目安に使わず、インターバル中に替えるときは動く長さを保つ", () => {
  const history = [
    workout([{ name: "ジャンピングジャック", sets: 3, minutes: 1 / 3, note: "休憩20秒" }]),
    workout([{ name: "ジャンピングジャック", sets: 2, minutes: 0.75 }]),
  ];
  const step: Exercise = { name: "ステップジャック", sets: 2, minutes: 0.5 };
  expect(buildSwappedExercise(step, "ジャンピングジャック", history)?.minutes).toBe(0.75);
  expect(
    buildSwappedExercise(
      { ...step, minutes: 1 / 3, note: "休憩20秒" },
      "ジャンピングジャック",
      history,
    ),
  ).toEqual({ name: "ジャンピングジャック", sets: 2, minutes: 1 / 3, note: "休憩20秒" });
});

test("左右を1セットずつ計る種目との行き来で、行う量が変わらない", () => {
  const plank: Exercise = { name: "サイドプランク", minutes: 0.5, sets: 4, note: "左右2回ずつ" };
  const lift = buildSwappedExercise(plank, "サイドプランクヒップアップ", []);
  expect(lift).toEqual({ name: "サイドプランクヒップアップ", sets: 2, reps: 10, note: "左右" });
  expect(buildSwappedExercise(lift!, "サイドプランク", [])).toMatchObject({
    sets: 4,
    note: "左右2回ずつ",
  });
});

test("セットで数えない種目には、セット数を付けない", () => {
  expect(buildSwappedExercise({ name: "ウォーキング", minutes: 30 }, "ランニング", [])).toEqual({
    name: "ランニング",
    minutes: 20,
  });
});

test("重りを付けた前回の回数は使わない", () => {
  const history = [workout([{ name: "スクワット", reps: 5, sets: 3, weight_kg: 60 }])];
  expect(
    buildSwappedExercise({ name: "ジャンプスクワット", reps: 8, sets: 2 }, "スクワット", history),
  ).toEqual({ name: "スクワット", sets: 2, reps: 10 });
});

test("器具が要る種目には替えない", () => {
  const current: Exercise = { name: "腕立て伏せ", reps: 10, sets: 3 };
  expect(buildSwappedExercise(current, "ベンチプレス", [])).toBeNull();
});

test("候補: 同じ運動にある種目・段階の無い種目を除く", () => {
  const list: Exercise[] = [
    { name: "腕立て伏せ", reps: 10, sets: 3 },
    { name: "膝つき腕立て伏せ", reps: 10, sets: 2 },
  ];
  expect(swapCandidates("腕立て伏せ", list)).toEqual({
    previous: undefined,
    next: "ダイヤモンドプッシュアップ",
  });
  expect(swapCandidates("ベンチプレス", list)).toEqual({
    previous: undefined,
    next: undefined,
  });
});

test("LEVELS のすべての隣どうしで、作った種目が schema の検査を通る", async () => {
  const { workoutPatchSchema } = await import("../shared/schema.ts");
  for (const row of LEVELS) {
    for (let i = 0; i < row.length; i++) {
      const from: Exercise = { name: row[i]!, reps: 10, sets: 3, weight_kg: 5, note: "メモ" };
      for (const target of [row[i - 1], row[i + 1]]) {
        if (!target) continue;
        const swapped = buildSwappedExercise(from, target, []);
        expect(swapped).not.toBeNull();
        expect(swapped?.weight_kg).toBeUndefined();
        expect(Boolean(swapped?.minutes) !== Boolean(swapped?.reps)).toBe(true);
        expect(workoutPatchSchema.safeParse({ exercises: [swapped] }).success).toBe(true);
      }
    }
  }
});

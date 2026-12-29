import { expect, test } from "bun:test";

import type { Workout } from "../shared/schema.ts";
import { parseDose } from "./dose.ts";
import { toActual } from "./exercises.ts";
import { HOW_TO } from "./howto.ts";
import { currentExerciseIndex, nextAutoStart, nextExerciseAfterSet } from "./sessionOrder.ts";
import { appendExercise, pickedAfterAppend, type Progress } from "./sessionProgress.ts";
import { buildSwappedExercise } from "./swapExercise.ts";

const progress: Progress = {
  startedAt: 123,
  exercises: [{ name: "腕立て伏せ", reps: 10, sets: 2 }],
  done: [0],
};

test("追加: 全種目を終えた後だけ追加先を開き、計測中や選択中の種目を保つ", () => {
  expect(pickedAfterAppend(progress, null, false)).toBeNull();
  expect(pickedAfterAppend(progress, 0, false)).toBe(0);
  const finished = { ...progress, done: [2] };
  expect(pickedAfterAppend(finished, 0, false)).toBe(1);
  expect(pickedAfterAppend(finished, 0, true)).toBe(0);
});

test("追加: 前回の記録をそのまま使い、なければ左右のセットも含めて目安を使う", () => {
  const exercise = { name: "スクワット", reps: 17, sets: 3, weight_kg: 2.25, note: "休憩45秒" };
  const history = [{ exercises: [exercise] }] as Workout[];
  expect(appendExercise(progress, exercise.name, history).exercises[1]).toEqual(exercise);
  for (const howTo of HOW_TO) {
    const next = appendExercise(progress, howTo.name, []);
    expect(next.exercises[1]).toEqual({ name: howTo.name, ...parseDose(howTo.dose) });
    expect(next.done).toEqual([0, 0]);
    expect(next.startedAt).toBe(123);
  }
  expect(appendExercise(progress, "未知の種目", [])).toBe(progress);
});

test("追加: 30種目で止め、元の状態を変えず、再開しても予定の数を保つ", () => {
  let next = progress;
  for (let i = 1; i < 30; i++) next = appendExercise(next, "スクワット", []);
  expect(next.exercises).toHaveLength(30);
  expect(next.done).toHaveLength(30);
  expect(appendExercise(next, "スクワット", [])).toBe(next);
  expect(progress.done).toEqual([0]);
  const resumed: Progress = JSON.parse(JSON.stringify(next));
  expect(resumed.plannedCount).toBe(1);
  expect(toActual(resumed.exercises, resumed.done, resumed.plannedCount)).toEqual(
    progress.exercises,
  );
});

test("実績: 追加しただけでは実施にせず、追加した種目だけの実施も記録できる", () => {
  const next = appendExercise(progress, "スクワット", []);
  expect(toActual(next.exercises, next.done, next.plannedCount)).toEqual(progress.exercises);
  expect(toActual(next.exercises, [1, 0], next.plannedCount)).toEqual([
    { ...progress.exercises[0]!, sets: 1 },
  ]);
  expect(toActual(next.exercises, [0, 1], next.plannedCount)).toEqual([
    { ...next.exercises[1]!, sets: 1 },
  ]);
});

test("追加: straight・circuit・全種目完了後の進行と自動開始、入れ替えに使える", () => {
  const next = appendExercise(progress, "スクワット", []);
  expect(currentExerciseIndex(next.exercises, next.done, 0)).toBe(0);
  expect(nextExerciseAfterSet(next.exercises, [1, 0], 0, "straight", true)).toBe(0);
  expect(nextExerciseAfterSet(next.exercises, [1, 0], 0, "circuit", true)).toBe(1);
  expect(currentExerciseIndex(next.exercises, [2, 0], null)).toBe(1);
  expect(nextAutoStart(next.exercises, [2, 0], null)).toMatchObject({
    index: 1,
    set: 1,
    kind: "reps",
  });
  const timed = appendExercise(progress, "サイドプランク", []);
  expect(nextAutoStart(timed.exercises, [2, 0], null)).toMatchObject({ index: 1, kind: "hold" });
  expect(buildSwappedExercise(next.exercises[1]!, "椅子からの立ち上がり", [])).not.toBeNull();
});

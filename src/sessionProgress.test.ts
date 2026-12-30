import { expect, test } from "bun:test";

import type { Workout } from "../shared/schema.ts";
import { parseDose } from "./dose.ts";
import { toActual } from "./exercises.ts";
import { HOW_TO } from "./howto.ts";
import { currentExerciseIndex, nextAutoStart, nextExerciseAfterSet } from "./sessionOrder.ts";
import {
  appendExercise,
  canRemoveExercise,
  lastExerciseForAppend,
  pickedAfterAppend,
  type Progress,
  removeExercise,
} from "./sessionProgress.ts";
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

test("追加: 重り付きや休憩指定なしの最新記録を使い、自重インターバルは目安、目安も無ければ休憩指定付きを使う", () => {
  const interval = { name: "スクワット", reps: 15, sets: 2, note: "休憩15秒" };
  const weighted = { name: "スクワット", reps: 17, sets: 3, weight_kg: 2.25, note: "ゆっくり" };
  const history = [{ exercises: [interval] }, { exercises: [weighted] }] as Workout[];
  expect(lastExerciseForAppend(history, "スクワット", true)).toEqual(weighted);
  expect(appendExercise(progress, "スクワット", history).exercises[1]).toEqual(weighted);

  // 重りを付けた回は、休憩の指定があってもそのまま使う（やり方に無い種目・ある種目の両方）
  const cableFly = { name: "ケーブルフライ", weight_kg: 15, reps: 12, sets: 3, note: "休憩90秒" };
  const benchPress = { name: "ベンチプレス", weight_kg: 40, reps: 8, sets: 3, note: "休憩120秒" };
  const weightedRestHistory = [{ exercises: [cableFly, benchPress] }] as Workout[];
  expect(appendExercise(progress, "ケーブルフライ", weightedRestHistory).exercises[1]).toEqual(
    cableFly,
  );
  expect(appendExercise(progress, "ベンチプレス", weightedRestHistory).exercises[1]).toEqual(
    benchPress,
  );

  // 自重のインターバルは目安を使う
  const intervalOnly = [
    { exercises: [{ name: "プランク", minutes: 0.5, sets: 2, note: "休憩15秒" }] },
  ] as Workout[];
  expect(lastExerciseForAppend(intervalOnly, "プランク", true)).toBeNull();
  const plankHowTo = HOW_TO.find((h) => h.name === "プランク")!;
  expect(appendExercise(progress, "プランク", intervalOnly).exercises[1]).toEqual({
    name: "プランク",
    ...parseDose(plankHowTo.dose),
  });

  // やり方に無い自重種目で休憩指定付きしかないときも、最新の記録で足せる
  const customInterval = { name: "オリジナル種目", reps: 10, sets: 3, note: "休憩20秒" };
  expect(
    appendExercise(progress, "オリジナル種目", [{ exercises: [customInterval] }] as Workout[])
      .exercises[1],
  ).toEqual(customInterval);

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

test("外す: 後から足した未実施・非計測の種目だけ外せ、添字と休憩後の自動開始がずれない", () => {
  const added = appendExercise(appendExercise(progress, "スクワット", []), "プランク", []);
  expect(canRemoveExercise(progress, 0, null)).toBe(false);
  expect(canRemoveExercise(added, 0, null)).toBe(false);
  expect(canRemoveExercise(added, 1, null)).toBe(true);
  expect(canRemoveExercise(added, 1, 1)).toBe(false);
  expect(canRemoveExercise(added, 1, 2)).toBe(true);
  expect(canRemoveExercise({ ...added, done: [0, 1, 0] }, 1, null)).toBe(false);

  // 添字1を外すと、添字2の picked・swapped・hold は1にずれる
  const removedMid = removeExercise(
    added,
    1,
    2,
    { index: 2, before: added.exercises[2]! },
    { index: 2 },
    "straight",
  )!;
  expect(removedMid.progress.exercises.map((e) => e.name)).toEqual(["腕立て伏せ", "プランク"]);
  expect(removedMid.progress.done).toEqual([0, 0]);
  expect(removedMid.progress.plannedCount).toBe(1);
  expect(removedMid.picked).toBe(1);
  expect(removedMid.swapped?.index).toBe(1);
  expect(removedMid.hold?.index).toBe(1);

  // 休憩中に選んだ種目（添字1）を外しても、休憩後の自動開始は残った未完了種目（添字1=プランク）を始める
  const resting = { ...added, done: [2, 0, 0] };
  const removedPicked = removeExercise(
    resting,
    1,
    1,
    { index: 1, before: added.exercises[1]! },
    null,
    "straight",
  )!;
  expect(removedPicked.picked).toBe(1);
  expect(removedPicked.swapped).toBeNull();
  expect(
    nextAutoStart(
      removedPicked.progress.exercises,
      removedPicked.progress.done,
      removedPicked.picked,
    ),
  ).toMatchObject({
    index: 1,
    set: 1,
    kind: "hold",
  });

  // 1セットずつ順番に回す休憩中に次の種目（添字1=スクワット）を外すと、先頭に戻らず後ろの未完了（添字1=ヒップリフト）を開く
  const circuit = appendExercise(appendExercise(progress, "スクワット", []), "ヒップリフト", []);
  const circuitResting = { ...circuit, done: [1, 0, 0] };
  const removedCircuitNext = removeExercise(circuitResting, 1, 1, null, null, "circuit")!;
  expect(removedCircuitNext.picked).toBe(1);
  expect(
    nextAutoStart(
      removedCircuitNext.progress.exercises,
      removedCircuitNext.progress.done,
      removedCircuitNext.picked,
    ),
  ).toMatchObject({
    index: 1,
    set: 1,
    name: "ヒップリフト",
  });

  // 元からある種目は外せない
  expect(removeExercise(added, 0, 0, null, null, "straight")).toBeNull();
});

test("外す: 同じ種目を続ける休憩中は未完了の先頭の種目に戻る (#102)", () => {
  const added = appendExercise(appendExercise(progress, "スクワット", []), "ヒップリフト", []);
  const resting = { ...added, done: [1, 0, 0] };
  const next = removeExercise(resting, 1, 1, null, null, "straight")!;
  expect(next.progress.done).toEqual([1, 0]);
  expect(next.picked).toBe(0);
  expect(nextAutoStart(next.progress.exercises, next.progress.done, next.picked)).toMatchObject({
    index: 0,
    set: 2,
    name: "腕立て伏せ",
  });
});

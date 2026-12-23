import { describe, expect, test } from "bun:test";

import { holdCue, nextExerciseCue } from "./voice.ts";

describe("holdCue", () => {
  test("20秒以上の計測では残り10秒と3・2・1を読む", () => {
    expect(holdCue(11, 30, null)).toBeNull();
    expect(holdCue(10, 30, null)).toEqual({ sec: 10, text: "あと10秒" });
    expect(holdCue(10, 20, null)).toEqual({ sec: 10, text: "あと10秒" });
    expect(holdCue(9, 30, 10)).toBeNull();
    expect(holdCue(4, 30, 10)).toBeNull();
    expect(holdCue(3, 30, 10)).toEqual({ sec: 3, text: "3" });
    expect(holdCue(2, 30, 3)).toEqual({ sec: 2, text: "2" });
    expect(holdCue(1, 30, 2)).toEqual({ sec: 1, text: "1" });
    expect(holdCue(0, 30, 1)).toBeNull();
  });

  test("20秒未満の計測では残り10秒を読まない", () => {
    expect(holdCue(10, 19, null)).toBeNull();
    expect(holdCue(10, 15, null)).toBeNull();
    expect(holdCue(3, 15, null)).toEqual({ sec: 3, text: "3" });
  });

  test("同じ合図を2回読まず、過ぎた合図を飛ばして現在だけ読む", () => {
    expect(holdCue(10, 30, 10)).toBeNull();
    expect(holdCue(3, 30, 3)).toBeNull();
    // 裏に回って10秒と3秒を過ぎて2秒で戻った場合
    expect(holdCue(2, 30, null)).toEqual({ sec: 2, text: "2" });
    expect(holdCue(2, 30, 2)).toBeNull();
  });
});

describe("nextExerciseCue", () => {
  const exercises = [
    { name: "プランク", reps: null, sets: 3, weight_kg: null, minutes: 0.5, note: null },
    { name: "腕立て伏せ", reps: 10, sets: 2, weight_kg: null, minutes: null, note: null },
  ];

  test("同じ種目の次のセットならセット番号を付ける", () => {
    expect(nextExerciseCue(exercises, [1, 0], 0)).toBe("次はプランク、2セット目");
    expect(nextExerciseCue(exercises, [2, 0], 0)).toBe("次はプランク、3セット目");
  });

  test("次の種目に移るときは種目名だけを読む", () => {
    expect(nextExerciseCue(exercises, [3, 0], null)).toBe("次は腕立て伏せ");
    expect(nextExerciseCue(exercises, [3, 0], 0)).toBe("次は腕立て伏せ");
  });

  test("すべて終わっていれば読まない", () => {
    expect(nextExerciseCue(exercises, [3, 2], null)).toBeNull();
  });
});

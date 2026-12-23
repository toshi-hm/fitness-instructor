import { describe, expect, test } from "bun:test";

import { HOW_TO } from "./howto.ts";
import {
  ALTERNATING,
  holdCue,
  isSplitSide,
  nextExerciseCue,
  repPlan,
  repProgress,
  repTotalSeconds,
  setEndCue,
} from "./voice.ts";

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

describe("repPlan / isSplitSide", () => {
  test("左右1回ずつはセットで分けるので片側ずつにしない", () => {
    expect(isSplitSide("左右")).toBe(true);
    expect(isSplitSide("左右1回ずつ")).toBe(false);
    expect(isSplitSide(null)).toBe(false);
  });

  test("交互の種目は左右で1回（6秒）、それ以外の左右は片側ずつ（3秒×2側）", () => {
    expect(repPlan(null)).toEqual({ repSeconds: 3, sides: 1 });
    expect(repPlan("左右", "バックランジ")).toEqual({ repSeconds: 3, sides: 2 });
    expect(repPlan("左右", "デッドバグ")).toEqual({ repSeconds: 6, sides: 1 });
    expect(repPlan("左右1回ずつ")).toEqual({ repSeconds: 3, sides: 1 });
  });

  test("交互の種目名は、すべてやり方にある左右の種目", () => {
    for (const name of ALTERNATING) {
      expect(HOW_TO.find((h) => h.name === name)?.dose, name).toContain("左右");
    }
    // 説明に「交互」とある回数の種目は、一覧から漏らさない
    for (const h of HOW_TO) {
      if (h.dose.includes("左右") && h.steps.some((s) => s.includes("交互"))) {
        expect(ALTERNATING.has(h.name), h.name).toBe(true);
      }
    }
  });

  test("合計秒数に反対側への切り替え5秒を含む", () => {
    expect(repTotalSeconds(10, 3, 1)).toBe(30);
    expect(repTotalSeconds(10, 6, 1)).toBe(60);
    expect(repTotalSeconds(10, 3, 2)).toBe(65);
  });
});

describe("repProgress", () => {
  test("片側のみ: 境目で回数が進み、最後の回は終了合図に任せて読まない", () => {
    // 3回 × 3秒 = 9秒
    expect(repProgress(9000, 3, 3, 1, null)).toMatchObject({
      count: 0,
      side: 1,
      switching: false,
      cue: null,
    });
    expect(repProgress(6001, 3, 3, 1, null)).toMatchObject({ count: 0, cue: null });
    expect(repProgress(6000, 3, 3, 1, null)).toMatchObject({
      count: 1,
      cue: { key: 1, text: "1" },
    });
    expect(repProgress(5500, 3, 3, 1, 1)).toMatchObject({ count: 1, cue: null });
    expect(repProgress(3000, 3, 3, 1, 1)).toMatchObject({ count: 2, cue: { key: 2, text: "2" } });
    expect(repProgress(1, 3, 3, 1, 2)).toMatchObject({ count: 2, cue: null });
    expect(repProgress(0, 3, 3, 1, 2)).toMatchObject({ count: 3, cue: null });
  });

  test("1回だけのときは途中の数を読まずに終える", () => {
    expect(repProgress(3000, 1, 3, 1, null)).toMatchObject({ count: 0, cue: null });
    expect(repProgress(1, 1, 3, 1, null)).toMatchObject({ count: 0, cue: null });
    expect(repProgress(0, 1, 3, 1, null)).toMatchObject({ count: 1, cue: null });
  });

  test("左右の種目は片側 → 5秒の反対側 → 反対側で数える", () => {
    // 2回 × 3秒 + 5秒 + 2回 × 3秒 = 17秒
    expect(repProgress(17000, 2, 3, 2, null)).toMatchObject({
      count: 0,
      side: 1,
      switching: false,
      cue: null,
    });
    expect(repProgress(14000, 2, 3, 2, null)).toMatchObject({
      count: 1,
      side: 1,
      switching: false,
      cue: { key: 1, text: "1" },
    });
    expect(repProgress(11000, 2, 3, 2, 1)).toMatchObject({
      count: 2,
      side: 1,
      switching: true,
      phaseLeftMs: 5000,
      cue: { key: 2, text: "反対側" },
    });
    expect(repProgress(6001, 2, 3, 2, 2)).toMatchObject({ switching: true, cue: null });
    expect(repProgress(6000, 2, 3, 2, 2)).toMatchObject({
      count: 0,
      side: 2,
      switching: false,
      cue: { key: 3, text: "はじめ" },
    });
    expect(repProgress(3000, 2, 3, 2, 3)).toMatchObject({
      count: 1,
      side: 2,
      switching: false,
      cue: { key: 4, text: "1" },
    });
    expect(repProgress(0, 2, 3, 2, 4)).toMatchObject({
      count: 2,
      side: 2,
      switching: false,
      cue: null,
    });
  });

  test("裏に回って時間を飛ばしても、過ぎた数をまとめて読まず今だけ読む", () => {
    // 5回 × 3秒 = 15秒。1・2・3を飛ばして4回目（残り3秒）に戻った場合
    expect(repProgress(3000, 5, 3, 1, null)).toMatchObject({
      count: 4,
      cue: { key: 4, text: "4" },
    });
    expect(repProgress(2500, 5, 3, 1, 4)).toMatchObject({ count: 4, cue: null });
    // 左右で片側と反対側の間を丸ごと飛ばして2側目の1回目に戻った場合
    expect(repProgress(3000, 2, 3, 2, null)).toMatchObject({
      count: 1,
      side: 2,
      switching: false,
      cue: { key: 4, text: "1" },
    });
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

describe("setEndCue", () => {
  test("同じ種目を続けるときは、これまでと同じ文を返す", () => {
    expect(setEndCue(true, "次はプランク、2セット目", "straight", true)).toBe("おわり。休憩");
    expect(setEndCue(true, "次はプランク、2セット目", "straight", false)).toBe("休憩");
    expect(setEndCue(false, "次は腕立て伏せ", "straight", true)).toBe("おわり。次は腕立て伏せ");
    expect(setEndCue(false, "次は腕立て伏せ", "straight", false)).toBe("次は腕立て伏せ");
    expect(setEndCue(false, null, "straight", true)).toBe("おわり");
    expect(setEndCue(false, null, "straight", false)).toBeNull();
  });

  test("1セットずつ順番に回すときは、休憩に入るときも次の種目名を付ける", () => {
    expect(setEndCue(true, "次は腕立て伏せ", "circuit", true)).toBe("おわり。休憩。次は腕立て伏せ");
    expect(setEndCue(true, "次は腕立て伏せ", "circuit", false)).toBe("休憩。次は腕立て伏せ");
    expect(setEndCue(true, "次はプランク、2セット目", "circuit", false)).toBe(
      "休憩。次はプランク、2セット目",
    );
    expect(setEndCue(false, null, "circuit", true)).toBe("おわり");
  });
});

import { expect, test } from "bun:test";

import { parseDose, planFromHowTo } from "./dose.ts";
import { HOW_TO } from "./howto.ts";

test("回数・秒・分・セット・左右を少ない方で読む", () => {
  expect(parseDose("10〜15回 × 2〜3セット")).toEqual({ reps: 10, sets: 2 });
  expect(parseDose("左右 8〜12回 × 2〜3セット")).toEqual({ reps: 8, sets: 2, note: "左右" });
  expect(parseDose("20〜60秒 × 2〜3セット")).toEqual({ minutes: 20 / 60, sets: 2 });
  expect(parseDose("左右 15〜45秒 × 2〜3セット")).toEqual({
    minutes: 0.25,
    sets: 4,
    note: "左右2回ずつ",
  });
  expect(parseDose("20〜40分。会話ができる速さで")).toEqual({ minutes: 20 });
  expect(parseDose("20〜30秒 × 2回")).toEqual({ minutes: 20 / 60, sets: 2 });
  expect(parseDose("左右 20〜30秒 × 1〜2回")).toEqual({
    minutes: 20 / 60,
    sets: 2,
    note: "左右1回ずつ",
  });
  expect(parseDose("できる回数 × 2〜3セット")).toEqual({ sets: 2 });
});

test("全体の分数を 1回3秒・休憩90秒で見積もり、1分以上の整数にする", () => {
  // 10回×3秒×2セット + 休憩90秒 = 150秒 → 3分
  expect(planFromHowTo({ name: "スクワット", dose: "10〜15回 × 2〜3セット" })).toEqual({
    title: "スクワット",
    minutes: 3,
    exercises: [{ name: "スクワット", reps: 10, sets: 2 }],
  });
  // 左右 8回×3秒×2×2セット + 休憩90秒 = 186秒 → 4分
  expect(planFromHowTo({ name: "ランジ", dose: "左右 8〜12回 × 2〜3セット" })).toEqual({
    title: "ランジ",
    minutes: 4,
    exercises: [{ name: "ランジ", reps: 8, sets: 2, note: "左右" }],
  });
  // 20秒×1セット = 20秒 → 1分
  expect(planFromHowTo({ name: "ストレッチ", dose: "20〜30秒 × 1〜2回" })).toEqual({
    title: "ストレッチ",
    minutes: 1,
    exercises: [{ name: "ストレッチ", minutes: 20 / 60, sets: 1 }],
  });
  // 15秒×4セット + 休憩90秒×3 = 330秒 → 6分（左右2回ずつは二重に数えない）
  expect(planFromHowTo({ name: "サイドプランク", dose: "左右 15〜45秒 × 2〜3セット" })).toEqual({
    title: "サイドプランク",
    minutes: 6,
    exercises: [{ name: "サイドプランク", minutes: 0.25, sets: 4, note: "左右2回ずつ" }],
  });
  // 20分 = 20分
  expect(planFromHowTo({ name: "ランニング", dose: "20〜40分。会話ができる速さで" })).toEqual({
    title: "ランニング",
    minutes: 20,
    exercises: [{ name: "ランニング", minutes: 20 }],
  });
});

test("HOW_TO の全種目の dose を読め、予定の形式に合う", () => {
  for (const h of HOW_TO) {
    const plan = planFromHowTo(h);
    expect(plan.title).toBe(h.name);
    expect(Number.isInteger(plan.minutes)).toBe(true);
    expect(plan.minutes).toBeGreaterThanOrEqual(1);
    expect(plan.minutes).toBeLessThanOrEqual(600);
    expect(plan.exercises).toHaveLength(1);
    const [exercise] = plan.exercises;
    expect(exercise?.name).toBe(h.name);
    if (h.dose.includes("左右")) {
      if (h.dose.includes("秒")) expect(exercise?.note).toMatch(/^左右\d+回ずつ$/);
      else expect(exercise?.note).toBe("左右");
    } else {
      expect(exercise?.note).toBeUndefined();
    }
    if (h.name === "懸垂") {
      expect(exercise?.reps).toBeUndefined();
      expect(exercise?.sets).toBe(2);
    } else {
      expect(exercise?.reps !== undefined || exercise?.minutes !== undefined, h.name).toBe(true);
    }
  }
});

test("ストレッチは休憩を入れないので、分数にも数えない", () => {
  expect(planFromHowTo({ name: "お尻のストレッチ", dose: "左右 20〜30秒 × 1〜2回" }).minutes).toBe(
    1,
  );
});

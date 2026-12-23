import { expect, test } from "bun:test";

import { BODYWEIGHT_MENUS, type Menu } from "./menus.ts";
import { estimateSeconds, exerciseRestSeconds, parseRestSeconds, shortenMenu } from "./shorten.ts";

test("全メニューを上限内に収め、順序・左右・元のデータを保つ", () => {
  const original = structuredClone(BODYWEIGHT_MENUS);
  for (const restSeconds of [15, 90, 300]) {
    for (const menu of BODYWEIGHT_MENUS) {
      for (const minutes of [5, 10] as const) {
        const short = shortenMenu(menu, minutes, restSeconds);
        if (menu.minutes <= minutes) {
          expect(short).toBe(menu);
          continue;
        }
        expect(estimateSeconds(short.exercises, restSeconds)).toBeLessThanOrEqual(minutes * 60);
        expect(estimateSeconds(short.exercises, restSeconds)).toBeLessThanOrEqual(
          estimateSeconds(menu.exercises, restSeconds),
        );
        expect(short.minutes).toBeLessThanOrEqual(Math.min(minutes, menu.minutes));
        expect(short.exercises.length).toBeGreaterThanOrEqual(1);
        expect(short.exercises.map((exercise) => exercise.name)).toEqual(
          menu.exercises.slice(0, short.exercises.length).map((exercise) => exercise.name),
        );
        for (const [index, exercise] of short.exercises.entries()) {
          expect(exercise.sets).toBeGreaterThanOrEqual(1);
          expect(exercise.sets!).toBeLessThanOrEqual(menu.exercises[index]!.sets!);
          if (exercise.note?.includes("左右1回ずつ")) expect(exercise.sets! % 2).toBe(0);
          expect(menu.exercises[index]!).toEqual({
            ...exercise,
            sets: menu.exercises[index]!.sets,
          });
        }
      }
    }
  }
  expect(BODYWEIGHT_MENUS).toEqual(original);
});

test("秒・回数・左右と、最後以外のセットの休憩を数える", () => {
  expect(estimateSeconds([{ name: "保持", sets: 2, minutes: 0.5 }])).toBe(150);
  expect(estimateSeconds([{ name: "回数", sets: 2, reps: 10, note: "左右" }])).toBe(210);
  expect(estimateSeconds([{ name: "保持", sets: 2, minutes: 0.5, note: "左右1回ずつ" }])).toBe(150);
  expect(estimateSeconds([{ name: "保持", sets: 4, minutes: 0.25, note: "左右2回ずつ" }])).toBe(
    330,
  );
  expect(
    estimateSeconds([
      { name: "回数", sets: 1, reps: 10 },
      { name: "保持", minutes: 0.5 },
    ]),
  ).toBe(150);
});

test("ストレッチのあとは休憩を数えず、筋トレのあとだけ数える", () => {
  const squat = { name: "スクワット", sets: 1, reps: 10 };
  const neck = { name: "首のストレッチ", sets: 2, minutes: 0.5 };
  expect(estimateSeconds([squat, neck])).toBe(30 + 90 + 60);
  expect(estimateSeconds([neck, squat])).toBe(60 + 30);
});

test("種目を外す前に後ろのセットを減らし、先頭を残す", () => {
  const menu: Menu = {
    id: "test",
    title: "テスト",
    minutes: 10,
    exercises: [
      { name: "中心", reps: 10, sets: 3 },
      { name: "補助", reps: 10, sets: 3 },
    ],
  };
  const short = shortenMenu(menu, 5);
  expect(short.exercises.map((exercise) => exercise.sets)).toEqual([2, 1]);
  expect(short.minutes).toBe(5);
  expect(shortenMenu(menu, 5, 300).exercises).toEqual([{ name: "中心", reps: 10, sets: 1 }]);
});

test("左右を表すセットは偶数ずつ減らし、もともと短いメニューは変えない", () => {
  const menu: Menu = {
    id: "pair",
    title: "左右",
    minutes: 10,
    exercises: [{ name: "保持", minutes: 0.5, sets: 4, note: "左右1回ずつ" }],
  };
  expect(shortenMenu(menu, 5).exercises[0]?.sets).toBe(2);
  const small = { ...menu, minutes: 3, exercises: [{ name: "保持", minutes: 0.5, sets: 1 }] };
  expect(shortenMenu(small, 5)).toBe(small);
  expect(shortenMenu(small, 10)).toBe(small);
});

test("ストレッチは休みを数えず、10分では減らさない", () => {
  const stretch = BODYWEIGHT_MENUS.find((m) => m.id === "stretch")!;
  expect(estimateSeconds(stretch.exercises)).toBeLessThanOrEqual(stretch.minutes * 60);
  expect(shortenMenu(stretch, 10)).toBe(stretch);
  expect(shortenMenu(stretch, 5).exercises.length).toBeGreaterThanOrEqual(5);
});

test("メニューの分数は、休憩90秒（ストレッチは休憩なし）の見積もりと合う", () => {
  for (const menu of BODYWEIGHT_MENUS) {
    const seconds = estimateSeconds(menu.exercises);
    expect(Math.abs(seconds / 60 - menu.minutes), menu.title).toBeLessThan(1);
  }
});

test("note から休憩秒数を読む。左右との組み合わせも読め、範囲外や読めない書き方は無視する", () => {
  expect(parseRestSeconds("休憩15秒")).toBe(15);
  expect(parseRestSeconds("休憩 20 秒")).toBe(20);
  expect(parseRestSeconds("左右、休憩15秒")).toBe(15);
  expect(parseRestSeconds("休憩15秒、左右")).toBe(15);
  expect(parseRestSeconds("休憩5秒")).toBe(5);
  expect(parseRestSeconds("休憩300秒")).toBe(300);

  expect(parseRestSeconds("休憩4秒")).toBeNull();
  expect(parseRestSeconds("休憩301秒")).toBeNull();
  expect(parseRestSeconds("休憩0秒")).toBeNull();
  expect(parseRestSeconds("休憩-10秒")).toBeNull();
  expect(parseRestSeconds("休憩15")).toBeNull();
  expect(parseRestSeconds("休憩abc秒")).toBeNull();
  expect(parseRestSeconds("左右")).toBeNull();
  expect(parseRestSeconds("")).toBeNull();
  expect(parseRestSeconds(null)).toBeNull();
  expect(parseRestSeconds(undefined)).toBeNull();

  expect(exerciseRestSeconds("左右、休憩15秒", 90)).toBe(15);
  expect(exerciseRestSeconds("休憩4秒", 90)).toBe(90);
  expect(exerciseRestSeconds(null, 90)).toBe(90);
});

test("見積もりと短縮で、note の休憩秒数を使い、短縮後も指定を残す", () => {
  expect(
    estimateSeconds(
      [
        { name: "ステップジャック", sets: 2, minutes: 0.5, note: "休憩15秒" },
        { name: "首のストレッチ", sets: 1, minutes: 0.5, note: "休憩15秒" },
      ],
      90,
    ),
  ).toBe(30 * 2 + 15 * 2 + 30);

  const quiet = BODYWEIGHT_MENUS.find((m) => m.id === "quiet-interval")!;
  const short = shortenMenu(quiet, 5, 90);
  expect(short.minutes).toBeLessThanOrEqual(5);
  expect(short.exercises.every((e) => e.note === "休憩15秒")).toBe(true);
});

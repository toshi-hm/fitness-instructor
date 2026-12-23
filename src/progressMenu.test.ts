import { expect, test } from "bun:test";

import type { Exercise, Workout } from "../shared/schema.ts";
import { holdSeconds } from "./exercises.ts";
import { BODYWEIGHT_MENUS, type Menu } from "./menus.ts";
import { progressMenu } from "./progressMenu.ts";
import { estimateSeconds, shortenMenu } from "./shorten.ts";

const workout = (
  date: string,
  exercises: Exercise[],
  effort: number | null = 2,
  status: Workout["status"] = "done",
): Workout => ({
  id: `${date}-${exercises[0]?.name ?? "w"}`,
  date,
  title: "テスト",
  start_time: null,
  minutes: 10,
  kcal: null,
  exercises,
  reason: null,
  status,
  effort,
  note: null,
  on_calendar: false,
});

const fullBody = BODYWEIGHT_MENUS.find((m) => m.id === "full-body")!;
const stretch = BODYWEIGHT_MENUS.find((m) => m.id === "stretch")!;

test("回数種目: 楽(+2)・ちょうどよい(+1)・effortなし(+1)・きつい(+0)", () => {
  const menu: Menu = {
    id: "m",
    title: "回数",
    minutes: 10,
    exercises: [
      { name: "スクワット", sets: 3, reps: 12, note: "ゆっくり", weight_kg: 0 },
      { name: "腕立て伏せ", sets: 2, reps: 10 },
      { name: "ヒップリフト", sets: 2, reps: 12 },
      { name: "クランチ", sets: 2, reps: 15 },
    ],
  };
  const history = [
    workout("2026-12-20", [{ name: "スクワット", sets: 2, reps: 12 }], 1),
    workout("2026-12-19", [{ name: "腕立て伏せ", sets: 2, reps: 10 }], 2),
    workout("2026-12-18", [{ name: "ヒップリフト", sets: 2, reps: 12 }], null),
    workout("2026-12-17", [{ name: "クランチ", sets: 2, reps: 15 }], 3),
  ];
  const next = progressMenu(menu, history, "2026-12-24");
  expect(next.exercises).toEqual([
    { name: "スクワット", sets: 3, reps: 14, note: "ゆっくり", weight_kg: 0 },
    { name: "腕立て伏せ", sets: 2, reps: 11 },
    { name: "ヒップリフト", sets: 2, reps: 13 },
    { name: "クランチ", sets: 2, reps: 15 },
  ]);
});

test("回数種目: 上限30回まで増やし、上限超えは減らさず前回のまま", () => {
  const menu: Menu = {
    id: "m",
    title: "上限",
    minutes: 10,
    exercises: [
      { name: "スクワット", sets: 2, reps: 12 },
      { name: "腕立て伏せ", sets: 2, reps: 10 },
      { name: "クランチ", sets: 2, reps: 15 },
    ],
  };
  const history = [
    workout("2026-12-20", [{ name: "スクワット", sets: 2, reps: 29 }], 1),
    workout("2026-12-20", [{ name: "腕立て伏せ", sets: 2, reps: 30 }], 1),
    workout("2026-12-20", [{ name: "クランチ", sets: 2, reps: 35 }], 1),
  ];
  const next = progressMenu(menu, history, "2026-12-24");
  expect(next.exercises.map((e) => e.reps)).toEqual([30, 30, 35]);
});

test("秒の種目: 楽(+10秒)・ちょうどよい(+5秒)・effortなし(+5秒)・きつい(+0秒)・上限120秒と上限超え", () => {
  const menu: Menu = {
    id: "m",
    title: "秒",
    minutes: 10,
    exercises: [
      { name: "プランク", sets: 2, minutes: 0.5 },
      { name: "ジャンピングジャック", sets: 2, minutes: 0.5 },
      { name: "もも上げ", sets: 2, minutes: 0.5 },
      { name: "マウンテンクライマー", sets: 2, minutes: 0.5 },
      { name: "サイドプランク", sets: 2, minutes: 0.5 },
      { name: "壁座り", sets: 2, minutes: 0.5 },
    ],
  };
  const history = [
    workout("2026-12-20", [{ name: "プランク", sets: 2, minutes: 0.5 }], 1),
    workout("2026-12-20", [{ name: "ジャンピングジャック", sets: 2, minutes: 0.5 }], 2),
    workout("2026-12-20", [{ name: "もも上げ", sets: 2, minutes: 0.5 }], null),
    workout("2026-12-20", [{ name: "マウンテンクライマー", sets: 2, minutes: 0.5 }], 3),
    workout("2026-12-20", [{ name: "サイドプランク", sets: 2, minutes: 115 / 60 }], 1),
    workout("2026-12-20", [{ name: "壁座り", sets: 2, minutes: 150 / 60 }], 1),
  ];
  const next = progressMenu(menu, history, "2026-12-24");
  expect(next.exercises.map((e) => holdSeconds(e.minutes!))).toEqual([40, 35, 35, 30, 120, 150]);
});

test("28日ちょうどは増やし、29日空いていたら前回とメニューの少ない方にする", () => {
  const menu: Menu = {
    id: "m",
    title: "間隔",
    minutes: 10,
    exercises: [
      { name: "スクワット", sets: 2, reps: 12 },
      { name: "腕立て伏せ", sets: 2, reps: 10 },
      { name: "プランク", sets: 2, minutes: 0.5 },
    ],
  };
  const history = [
    workout("2026-11-26", [{ name: "スクワット", sets: 2, reps: 15 }], 1),
    workout("2026-11-25", [{ name: "腕立て伏せ", sets: 2, reps: 14 }], 1),
    workout("2026-11-25", [{ name: "プランク", sets: 2, minutes: 20 / 60 }], 1),
  ];
  const next = progressMenu(menu, history, "2026-12-24");
  // スクワット: ちょうど28日 → 15 + 2 = 17
  // 腕立て伏せ: 29日 → min(14, 10) = 10
  // プランク: 29日 → min(20秒, 30秒) = 20秒
  expect(next.exercises[0]?.reps).toBe(17);
  expect(next.exercises[1]?.reps).toBe(10);
  expect(holdSeconds(next.exercises[2]!.minutes!)).toBe(20);
});

test("前回なし・前回に回数も秒もなし・単位が違う種目はメニューのまま", () => {
  const menu: Menu = {
    id: "m",
    title: "不一致",
    minutes: 10,
    exercises: [
      { name: "スクワット", sets: 2, reps: 12 },
      { name: "腕立て伏せ", sets: 2, reps: 10 },
      { name: "スーパーマン", sets: 2, reps: 12 },
      { name: "プランク", sets: 2, minutes: 0.5 },
    ],
  };
  const history = [
    workout("2026-12-20", [{ name: "腕立て伏せ", sets: 2 }], 1),
    workout("2026-12-20", [{ name: "スーパーマン", sets: 2, minutes: 0.5 }], 1),
    workout("2026-12-20", [{ name: "プランク", sets: 2, reps: 10 }], 1),
  ];
  const next = progressMenu(menu, history, "2026-12-24");
  expect(next.exercises).toEqual(menu.exercises);
});

test("ストレッチは変えない", () => {
  const history = [
    workout(
      "2026-12-20",
      stretch.exercises.map((e) => ({ ...e, minutes: 1 })),
      1,
    ),
  ];
  const next = progressMenu(stretch, history, "2026-12-24");
  expect(next.exercises).toEqual(stretch.exercises);
});

test("未来の記録は使わない", () => {
  const history = [
    workout("2026-12-25", [{ name: "スクワット", sets: 2, reps: 20 }], 1),
    workout("2026-12-20", [{ name: "スクワット", sets: 2, reps: 12 }], 2),
  ];
  const next = progressMenu(fullBody, history, "2026-12-24");
  expect(next.exercises[0]?.reps).toBe(13);
});

test("もとの BODYWEIGHT_MENUS は書き換えない", () => {
  const original = structuredClone(BODYWEIGHT_MENUS);
  const history = [
    workout(
      "2026-12-20",
      [
        { name: "スクワット", sets: 2, reps: 20 },
        { name: "プランク", sets: 2, minutes: 1 },
      ],
      1,
    ),
  ];
  for (const menu of BODYWEIGHT_MENUS) {
    progressMenu(menu, history, "2026-12-24");
  }
  expect(BODYWEIGHT_MENUS).toEqual(original);
});

test("回数を合わせてから短くしても、時間の上限を守る", () => {
  const lower = BODYWEIGHT_MENUS.find((m) => m.id === "lower")!;
  const history = [
    workout(
      "2026-12-20",
      lower.exercises.map((e) => ({ ...e, reps: 28 })),
      1,
    ),
  ];
  const adjusted = progressMenu(lower, history, "2026-12-24");
  expect(adjusted.exercises[0]?.reps).toBe(30);
  for (const limit of [5, 10] as const) {
    const short = shortenMenu(adjusted, limit, 90);
    expect(estimateSeconds(short.exercises, 90)).toBeLessThanOrEqual(limit * 60);
    expect(short.minutes).toBeLessThanOrEqual(limit);
    expect(short.exercises[0]?.reps).toBe(30);
  }
});

test("やさしい全身は、前回が楽でも増やさない", () => {
  const gentle = BODYWEIGHT_MENUS.find((m) => m.id === "gentle")!;
  const history = [workout("2026-12-20", [{ name: "スクワット", sets: 3, reps: 20 }], 1)];
  expect(progressMenu(gentle, history, "2026-12-22")).toBe(gentle);
});

test("回数が増えたら分数も増やし、10分を選んだら上限に収める", () => {
  const core = BODYWEIGHT_MENUS.find((m) => m.id === "core")!;
  const history = [
    workout(
      "2026-12-20",
      [
        { name: "クランチ", sets: 2, reps: 28 },
        { name: "プランク", sets: 2, minutes: 1.5 },
      ],
      1,
    ),
  ];
  const adjusted = progressMenu(core, history, "2026-12-22");
  expect(adjusted.minutes).toBeGreaterThan(core.minutes);
  expect(estimateSeconds(shortenMenu(adjusted, 10).exercises)).toBeLessThanOrEqual(600);
});

test("重りを付けた回は使わず、その前の自重の回に合わせる", () => {
  const weighted = workout("2026-12-21", [{ name: "スクワット", sets: 3, reps: 5, weight_kg: 40 }]);
  const plain = workout("2026-12-19", [{ name: "スクワット", sets: 2, reps: 14 }]);
  const reps = (history: Workout[]) =>
    progressMenu(fullBody, history, "2026-12-22").exercises[0]?.reps;
  expect(reps([weighted, plain])).toBe(15);
  expect(reps([weighted])).toBe(12);
});

test("インターバルは動く長さを変えず、その記録をほかのメニューの目安にもしない", () => {
  const quiet = BODYWEIGHT_MENUS.find((m) => m.id === "quiet-interval")!;
  const done = [workout("2026-12-20", [{ name: "ステップジャック", sets: 2, minutes: 0.5 }], 1)];
  expect(progressMenu(quiet, done, "2026-12-24")).toEqual(quiet);

  const cardio = BODYWEIGHT_MENUS.find((m) => m.id === "cardio")!;
  const interval = BODYWEIGHT_MENUS.find((m) => m.id === "interval")!;
  const history = [workout("2026-12-20", interval.exercises, 1)];
  expect(progressMenu(cardio, history, "2026-12-24")).toEqual(cardio);
});

import { expect, test } from "bun:test";

import type { Workout } from "../shared/schema.ts";
import { HOW_TO } from "./howto.ts";
import { BODYWEIGHT_MENUS, MENU_SECTIONS, recommendMenu } from "./menus.ts";

const workout = (
  date: string,
  exercises: Workout["exercises"],
  status: Workout["status"] = "done",
) => ({ date, exercises, status });

test("すべてのメニューの種目が HOW_TO に完全一致で存在し、器具なしでスキーマを通る", async () => {
  const { newWorkoutSchema } = await import("../shared/schema.ts");
  const byName = new Map(HOW_TO.map((h) => [h.name, h]));
  expect(BODYWEIGHT_MENUS.length).toBeGreaterThanOrEqual(7);

  for (const menu of BODYWEIGHT_MENUS) {
    const parsed = newWorkoutSchema.safeParse({
      date: "2026-12-24",
      title: menu.title,
      minutes: menu.minutes,
      exercises: menu.exercises,
    });
    expect(parsed.success).toBe(true);

    for (const ex of menu.exercises) {
      const howTo = byName.get(ex.name);
      expect(howTo).toBeDefined();
      expect(howTo?.gear).toBeUndefined();
      expect(ex.sets).toBeGreaterThan(0);
      expect(ex.minutes !== undefined && ex.reps !== undefined).toBe(false);
      expect(ex.minutes !== undefined || ex.reps !== undefined).toBe(true);
    }
  }
});

test("おすすめ: 記録が無いときはやさしい全身を選ぶ", () => {
  const result = recommendMenu([], "2026-12-24");
  expect(result.menu.id).toBe("gentle");
  expect(result.reason).toContain("記録が無い");
});

test("おすすめ: 一部の部位だけ記録があるときは未実施の部位を並び順で選ぶ", () => {
  const history = [
    workout("2026-12-23", [{ name: "スクワット", sets: 3 }]),
    workout("2026-12-22", [{ name: "腕立て伏せ", sets: 3 }]),
  ];
  const result = recommendMenu(history, "2026-12-24");
  expect(result.menu.id).toBe("back-core");
  expect(result.reason).toContain("背中");
});

test("おすすめ: 全部位に記録があるときはいちばん長く空いている部位を選ぶ", () => {
  const history = [
    workout("2026-12-23", [{ name: "スクワット", sets: 3 }]),
    workout("2026-12-22", [{ name: "腕立て伏せ", sets: 3 }]),
    workout("2026-12-19", [{ name: "バックエクステンション", sets: 3 }]),
    workout("2026-12-21", [{ name: "プランク", sets: 2 }]),
  ];
  const result = recommendMenu(history, "2026-12-24");
  expect(result.menu.id).toBe("back-core");
  expect(result.reason).toBe("背中は 5 日空いています");
});

test("おすすめ: すべて同じ日なら並び順の最初を選ぶ", () => {
  const history = [
    workout("2026-12-20", [
      { name: "スクワット", sets: 3 },
      { name: "腕立て伏せ", sets: 3 },
      { name: "バックエクステンション", sets: 3 },
      { name: "プランク", sets: 2 },
    ]),
  ];
  const result = recommendMenu(history, "2026-12-24");
  expect(result.menu.id).toBe("lower");
  expect(result.reason).toBe("下半身は 4 日空いています");
});

test("おすすめ: 筋トレの4部位をすべて今日行っているときはストレッチを選ぶ", () => {
  const history = [
    workout("2026-12-24", [
      { name: "スクワット", sets: 3 },
      { name: "腕立て伏せ", sets: 3 },
      { name: "バックエクステンション", sets: 3 },
      { name: "プランク", sets: 2 },
    ]),
  ];
  const result = recommendMenu(history, "2026-12-24");
  expect(result.menu.id).toBe("stretch");
  expect(result.reason).toBe("今日はもう全身を鍛えました。ストレッチで整えましょう");
});

test("すべてのメニューが、一覧の見出しのどれか1つに入る", () => {
  expect(MENU_SECTIONS.flatMap((s) => s.ids).toSorted()).toEqual(
    BODYWEIGHT_MENUS.map((m) => m.id).toSorted(),
  );
});

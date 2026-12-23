import { expect, test } from "bun:test";

import type { Workout } from "../shared/schema.ts";
import { HOW_TO } from "./howto.ts";
import { BODYWEIGHT_MENUS, MENU_SECTIONS, recommendMenu } from "./menus.ts";

const workout = (
  date: string,
  exercises: Workout["exercises"],
  status: Workout["status"] = "done",
  extra?: Partial<Pick<Workout, "title" | "effort">>,
) => ({ date, exercises, status, ...extra });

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
    workout("2026-12-20", [{ name: "プランク", sets: 2 }]),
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

test("おすすめ: 体調が悪いときは寝る前のストレッチを選び、休んでよいことも伝える", () => {
  const history = [workout("2026-12-23", [{ name: "スクワット", sets: 3 }], "done", { effort: 3 })];
  const result = recommendMenu(history, "2026-12-24", 1);
  expect(result.menu.id).toBe("bedtime-stretch");
  expect(result.reason).toContain("休んでも");
});

test("おすすめ: 体調が低めのときはやさしい全身を選ぶ", () => {
  const history = [
    workout("2026-12-23", [{ name: "スクワット", sets: 3 }]),
    workout("2026-12-22", [{ name: "腕立て伏せ", sets: 3 }]),
    workout("2026-12-21", [{ name: "プランク", sets: 2 }]),
  ];
  const result = recommendMenu(history, "2026-12-24", 2);
  expect(result.menu.id).toBe("gentle");
  expect(result.reason).toContain("体調が低め");
});

test("おすすめ: 体調の記録が無いときやふつう以上のときは通常の判定に進む", () => {
  const history = [workout("2026-12-23", [{ name: "スクワット", sets: 3 }])];
  expect(recommendMenu(history, "2026-12-24", null).menu.id).toBe("upper-push");
  expect(recommendMenu(history, "2026-12-24", 3).menu.id).toBe("upper-push");
});

test("おすすめ: 前日まで筋トレを3日以上続けていたらストレッチを選び、2日や間が空いたときは通常どおり", () => {
  const twoDays = [
    workout("2026-12-23", [{ name: "スクワット", sets: 3 }]),
    workout("2026-12-22", [{ name: "腕立て伏せ", sets: 3 }]),
  ];
  expect(recommendMenu(twoDays, "2026-12-24").menu.id).toBe("back-core");

  const withGap = [
    workout("2026-12-23", [{ name: "スクワット", sets: 3 }]),
    workout("2026-12-22", [{ name: "腕立て伏せ", sets: 3 }]),
    workout("2026-12-20", [{ name: "プランク", sets: 2 }]),
  ];
  expect(recommendMenu(withGap, "2026-12-24").menu.id).toBe("back-core");

  const threeDays = [...twoDays, workout("2026-12-21", [{ name: "プランク", sets: 2 }])];
  const result = recommendMenu(threeDays, "2026-12-24");
  expect(result.menu.id).toBe("stretch");
  expect(result.reason).toContain("3 日");
});

test("おすすめ: 軽いメニューを毎日続けても、ストレッチばかりをすすめない", () => {
  const mornings = ["2026-12-23", "2026-12-22", "2026-12-21"].map((date) =>
    workout(date, [{ name: "スクワット", sets: 1 }], "done", { title: "朝の目覚まし", effort: 3 }),
  );
  expect(recommendMenu(mornings, "2026-12-24").menu.id).toBe("upper-push");
});

test("おすすめ: 優先順位は 体調1 > 体調2 > 3日連続 > 前日きつかった", () => {
  const threeDaysHard = [
    workout("2026-12-23", [{ name: "スクワット", sets: 3 }], "done", { effort: 3 }),
    workout("2026-12-22", [{ name: "腕立て伏せ", sets: 3 }]),
    workout("2026-12-21", [{ name: "プランク", sets: 2 }]),
  ];
  expect(recommendMenu(threeDaysHard, "2026-12-24", 1).menu.id).toBe("bedtime-stretch");
  expect(recommendMenu(threeDaysHard, "2026-12-24", 2).menu.id).toBe("gentle");
  expect(recommendMenu(threeDaysHard, "2026-12-24", 3).menu.id).toBe("stretch");
});

test("おすすめ: 有酸素やストレッチだけの日と未実施は筋トレの日数・きつさに含めない", () => {
  const history = [
    workout("2026-12-23", [{ name: "スクワット", sets: 3 }]),
    workout("2026-12-22", [{ name: "その場足踏み", sets: 2 }], "done", { effort: 3 }),
    workout("2026-12-21", [{ name: "腕立て伏せ", sets: 3 }]),
  ];
  expect(recommendMenu(history, "2026-12-24").menu.id).toBe("back-core");

  const cardioHardYesterday = [
    workout("2026-12-23", [{ name: "首のストレッチ", sets: 2 }], "done", { effort: 3 }),
    workout("2026-12-22", [{ name: "スクワット", sets: 3 }], "planned", { effort: 3 }),
  ];
  expect(recommendMenu(cardioHardYesterday, "2026-12-24").menu.id).toBe("gentle");
  expect(recommendMenu(cardioHardYesterday, "2026-12-24").reason).toContain("記録が無い");
});

test("おすすめ: 前日の筋トレがきつかったときはやさしい全身を選ぶ（同じ日に複数・effortなし・やさしい全身）", () => {
  const sameDayMulti = [
    workout("2026-12-23", [{ name: "スクワット", sets: 3 }], "done", {
      title: "下半身",
      effort: 1,
    }),
    workout("2026-12-23", [{ name: "腕立て伏せ", sets: 3 }], "done", {
      title: "胸・肩・腕",
      effort: 3,
    }),
  ];
  const hardResult = recommendMenu(sameDayMulti, "2026-12-24");
  expect(hardResult.menu.id).toBe("gentle");
  expect(hardResult.reason).toContain("昨日がきつかった");

  const noEffort = [
    workout("2026-12-23", [{ name: "スクワット", sets: 3 }], "done", {
      title: "下半身",
      effort: null,
    }),
  ];
  expect(recommendMenu(noEffort, "2026-12-24").menu.id).toBe("upper-push");

  const gentleHard = [
    workout("2026-12-23", [{ name: "スクワット", sets: 2 }], "done", {
      title: "やさしい全身",
      effort: 3,
    }),
  ];
  expect(recommendMenu(gentleHard, "2026-12-24").menu.id).toBe("upper-push");
});

test("おすすめ: 月をまたぐ日付でも3日連続と前日のきつさを判定できる", () => {
  const crossMonthStreak = [
    workout("2026-02-28", [{ name: "スクワット", sets: 3 }]),
    workout("2026-02-27", [{ name: "腕立て伏せ", sets: 3 }]),
    workout("2026-02-26", [{ name: "プランク", sets: 2 }]),
  ];
  expect(recommendMenu(crossMonthStreak, "2026-03-01").menu.id).toBe("stretch");

  const crossMonthHard = [
    workout("2026-02-28", [{ name: "スクワット", sets: 3 }], "done", {
      title: "下半身",
      effort: 3,
    }),
  ];
  expect(recommendMenu(crossMonthHard, "2026-03-01").menu.id).toBe("gentle");
  expect(recommendMenu(crossMonthHard, "2026-03-01").reason).toContain("昨日がきつかった");
});

test("すべてのメニューが、一覧の見出しのどれか1つに入る", () => {
  expect(MENU_SECTIONS.flatMap((s) => s.ids).toSorted()).toEqual(
    BODYWEIGHT_MENUS.map((m) => m.id).toSorted(),
  );
});

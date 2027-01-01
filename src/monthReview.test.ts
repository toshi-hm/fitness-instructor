import { expect, test } from "bun:test";

import {
  daysInMonth,
  earliestMonthOf,
  formatMonth,
  monthDetail,
  monthRange,
  monthSummary,
  shiftMonth,
} from "./monthReview.ts";

test("月の日数・前後移動・表示名: 31日・30日・2月・閏年・年またぎ", () => {
  expect(daysInMonth("2026-01")).toBe(31);
  expect(daysInMonth("2026-04")).toBe(30);
  expect(daysInMonth("2026-02")).toBe(28);
  expect(daysInMonth("2028-02")).toBe(29);
  expect(shiftMonth("2027-01", -1)).toBe("2026-12");
  expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  expect(formatMonth("2027-01")).toBe("2027年1月");
});

test("今月は今日と同じ日までで比べ、前月が短いときは末日で止める", () => {
  // 3月31日 -> 前月は2月28日まで
  expect(monthRange("2026-03", "2026-03-31")).toEqual({
    month: "2026-03",
    from: "2026-03-01",
    to: "2026-03-31",
    isCurrent: true,
    previousMonth: "2026-02",
    previousFrom: "2026-02-01",
    previousTo: "2026-02-28",
  });
  // 閏年の3月31日 -> 前月は2月29日まで
  expect(monthRange("2028-03", "2028-03-31").previousTo).toBe("2028-02-29");
  // 5月31日 -> 前月は4月30日まで
  expect(monthRange("2026-05", "2026-05-31").previousTo).toBe("2026-04-30");
  // 年またぎの1月15日 -> 前年12月15日まで
  expect(monthRange("2027-01", "2027-01-15")).toMatchObject({
    from: "2027-01-01",
    to: "2027-01-15",
    previousFrom: "2026-12-01",
    previousTo: "2026-12-15",
  });
});

test("過去の月は月末まで同士で比べる", () => {
  expect(monthRange("2026-12", "2027-01-10")).toEqual({
    month: "2026-12",
    from: "2026-12-01",
    to: "2026-12-31",
    isCurrent: false,
    previousMonth: "2026-11",
    previousFrom: "2026-11-01",
    previousTo: "2026-11-30",
  });
});

test("月サマリー: 今月の途中比較と前月差・境界ボタンの可否", () => {
  const workoutDays = [
    { date: "2026-11-10", minutes: 30 },
    { date: "2026-12-02", minutes: 20 },
    { date: "2026-12-10", minutes: 40 },
    { date: "2026-12-20", minutes: 60 }, // 15日より後なので今月15日時点の比較には含めない
    { date: "2027-01-03", minutes: 25 },
    { date: "2027-01-07", minutes: 35 },
    { date: "2027-01-12", minutes: 40 },
  ];
  const jan = monthSummary(workoutDays, "2027-01", "2027-01-15");
  expect(jan.days).toBe(3);
  expect(jan.minutes).toBe(100);
  expect(jan.daysDiff).toBe(1);
  expect(jan.minutesDiff).toBe(40);
  expect(jan.canPrev).toBe(true);
  expect(jan.canNext).toBe(false);

  const nov = monthSummary(workoutDays, "2026-11", "2027-01-15");
  expect(nov.days).toBe(1);
  expect(nov.minutes).toBe(30);
  expect(nov.daysDiff).toBeNull();
  expect(nov.minutesDiff).toBeNull();
  expect(nov.canPrev).toBe(false);
  expect(nov.canNext).toBe(true);
});

test("体重だけの月へも戻れ、未来や空の日付は無視する", () => {
  expect(earliestMonthOf([], "2027-01-15", "2026-10-05")).toBe("2026-10");
  expect(earliestMonthOf([], "2027-01-15", "2027-05-01")).toBe("2027-01");
  expect(earliestMonthOf([], "2027-01-15", "")).toBe("2027-01");
  expect(earliestMonthOf([], "2027-01-15", null)).toBe("2027-01");

  const weightOnly = monthSummary([], "2027-01", "2027-01-15", "2026-11-20");
  expect(weightOnly.canPrev).toBe(true);
  expect(weightOnly.canNext).toBe(false);
  expect(monthSummary([], "2026-11", "2027-01-15", "2026-11-20").canPrev).toBe(false);
});

test("前の月に記録がない場合や記録が空のときは差を出さない", () => {
  const empty = monthSummary([], "2027-01", "2027-01-15");
  expect(empty.days).toBe(0);
  expect(empty.minutes).toBe(0);
  expect(empty.daysDiff).toBeNull();
  expect(empty.minutesDiff).toBeNull();
  expect(empty.canPrev).toBe(false);
  expect(empty.canNext).toBe(false);
});

test("月詳細: 完了した運動だけから種目・部位・体重変化を出す（別名は exact のみ統一）", () => {
  const detail = monthDetail(
    [
      {
        date: "2026-12-31",
        workouts: [
          {
            date: "2026-12-31",
            status: "done",
            exercises: [{ name: "腕立て伏せ", reps: 10, sets: 3 }],
          },
        ],
        health: { weight_kg: 70 },
      },
      {
        date: "2027-01-02",
        workouts: [
          {
            date: "2027-01-02",
            status: "done",
            exercises: [
              { name: "スクワット", reps: 15, sets: 3 },
              { name: "プッシュアップ", reps: 10, sets: 2 }, // 腕立て伏せの別名 (exact)
              { name: "ダンベルスクワット改", reps: 10, sets: 1 }, // 非 exact はそのまま
            ],
          },
          {
            date: "2027-01-02",
            status: "planned",
            exercises: [{ name: "腹筋", reps: 20, sets: 5 }],
          },
        ],
        health: { weight_kg: 62.54 },
      },
      {
        date: "2027-01-10",
        workouts: [
          {
            date: "2027-01-10",
            status: "done",
            exercises: [
              { name: "スクワット", reps: 15, sets: 3 },
              { name: "腕立て伏せ", reps: 10, sets: 2 },
            ],
          },
        ],
        health: { weight_kg: 61.86 },
      },
    ],
    "2027-01-01",
    "2027-01-15",
  );

  expect(detail.topExercises).toEqual([
    { name: "スクワット", count: 2, sets: 6 },
    { name: "腕立て伏せ", count: 2, sets: 4 },
    { name: "ダンベルスクワット改", count: 1, sets: 1 },
  ]);
  expect(detail.muscles.find((m) => m.group === "下半身")?.sets).toBe(7);
  expect(detail.muscles.find((m) => m.group === "胸・肩・腕")?.sets).toBe(4);
  // 62.54 -> 62.5, 61.86 -> 61.9 なので差は -0.6（丸め前の -0.68 -> -0.7 ではない）
  expect(detail.weight).toEqual({
    first: { date: "2027-01-02", kg: 62.5 },
    last: { date: "2027-01-10", kg: 61.9 },
    change: -0.6,
  });
});

test("体重が1日だけのときは変化を null にする", () => {
  const detail = monthDetail(
    [{ date: "2027-01-05", workouts: [], health: { weight_kg: 62 } }],
    "2027-01-01",
    "2027-01-15",
  );
  expect(detail.weight).toEqual({
    first: { date: "2027-01-05", kg: 62 },
    last: { date: "2027-01-05", kg: 62 },
    change: null,
  });
});

import { expect, test } from "bun:test";

import type { NewWorkout, Workout } from "../shared/schema.ts";
import { BODYWEIGHT_MENUS } from "./menus.ts";
import { assignWeek, saveWeek } from "./weekPlan.ts";

const dates = [
  "2026-12-28",
  "2026-12-29",
  "2026-12-30",
  "2026-12-31",
  "2027-01-01",
  "2027-01-02",
  "2027-01-03",
];
const groups = BODYWEIGHT_MENUS.filter((m) => m.group !== undefined).map((m) => m.id);
const entry = (date: string, name: string, status: Workout["status"] = "done") => ({
  date,
  status,
  exercises: [{ name, sets: 3 }],
});

test("記録なし・履歴が読めないときは4メニューを並び順で回す", () => {
  expect(assignWeek(dates, []).map((p) => p.menu.id)).toEqual([...groups, ...groups.slice(0, 3)]);
  expect(assignWeek(dates)).toEqual(assignWeek(dates, []));
  expect(assignWeek([])).toEqual([]);
});

test("一部だけ記録があれば未実施の部位を先に、実施した部位は古い順に回す", () => {
  const history = [entry("2026-12-27", "スクワット"), entry("2026-12-20", "腕立て伏せ")];
  expect(assignWeek(dates.slice(0, 4), history).map((p) => p.menu.id)).toEqual([
    "back-core",
    "core",
    "upper-push",
    "lower",
  ]);
});

test("全部位の記録があるときは最後に行ってから長く空いている順に回す", () => {
  const history = [
    entry("2026-12-27", "スクワット"),
    entry("2026-12-25", "腕立て伏せ"),
    entry("2026-12-20", "バックエクステンション"),
    entry("2026-12-23", "プランク"),
    entry("2026-12-15", "スクワット"),
  ];
  expect(assignWeek(dates.slice(0, 4), history).map((p) => p.menu.id)).toEqual([
    "back-core",
    "core",
    "upper-push",
    "lower",
  ]);
});

for (const length of [1, 4, 7]) {
  test(`${length}日選択: 年をまたいでも日付順になり、続く日に同じ部位を割り当てない`, () => {
    const chosen = dates.slice(0, length).toReversed();
    const original = [...chosen];
    const plan = assignWeek(chosen);
    expect(plan.map((p) => p.date)).toEqual(dates.slice(0, length));
    expect(chosen).toEqual(original);
    for (let i = 1; i < plan.length; i++)
      expect(plan[i]!.menu.group).not.toBe(plan[i - 1]!.menu.group);
    expect(plan.every((p) => p.menu.group && p.menu.minutes > 0)).toBe(true);
  });
}

test("予定・見送り・未来の記録は割り当てに使わず、日付の重複は除く", () => {
  const history = [
    entry("2026-12-27", "スクワット", "planned"),
    entry("2026-12-27", "スクワット", "skipped"),
    entry("2027-01-01", "スクワット"),
  ];
  expect(assignWeek([...dates, dates[0]!], history)).toEqual(assignWeek(dates));
});

test("日付順に1件ずつ登録し、途中で失敗したら止め、保存済みを除いて再開できる", async () => {
  const plan = assignWeek(dates.slice(0, 4).toReversed());
  const sent: NewWorkout[] = [];
  const saved: { date: string; id: string }[] = [];
  const add = async (workout: NewWorkout) => {
    sent.push(workout);
    if (sent.length === 2) throw new Error("通信エラー");
    return { id: workout.date };
  };
  await expect(saveWeek(plan, add, (entry) => saved.push(entry))).rejects.toThrow("通信エラー");
  expect(sent.map((w) => w.date)).toEqual(dates.slice(0, 2));
  expect(saved).toEqual([{ date: dates[0]!, id: dates[0]! }]);
  await saveWeek(
    plan.filter((p) => !saved.some((s) => s.date === p.date)),
    add,
    (entry) => saved.push(entry),
  );
  expect(saved.map((s) => s.date)).toEqual(dates.slice(0, 4));
  expect(sent.filter((w) => w.date === dates[0])).toHaveLength(1);
  expect(sent.every((w) => w.status === "planned" && !w.start_time)).toBe(true);
});

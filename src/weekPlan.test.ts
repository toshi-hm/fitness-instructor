import { expect, test } from "bun:test";

import type { NewWorkout, Workout } from "../shared/schema.ts";
import { findHowTo } from "./howto.ts";
import { BODYWEIGHT_MENUS } from "./menus.ts";
import { assignWeek, pendingWeek, saveWeek } from "./weekPlan.ts";

const dates = [
  "2026-12-28",
  "2026-12-29",
  "2026-12-30",
  "2026-12-31",
  "2027-01-01",
  "2027-01-02",
  "2027-01-03",
];
const spaced = dates.filter((_, i) => i % 2 === 0);
const groups = BODYWEIGHT_MENUS.filter((m) => m.group !== undefined).map((m) => m.id);
const entry = (
  date: string,
  name: string,
  status: Workout["status"] = "done",
  reps?: number,
  effort: number | null = 2,
): Workout => ({
  id: `${date}-${name}`,
  date,
  title: name,
  start_time: null,
  minutes: 10,
  kcal: null,
  exercises: [{ name, sets: 3, ...(reps !== undefined && { reps }) }],
  reason: null,
  status,
  effort,
  note: null,
  on_calendar: false,
});

test("記録なし・履歴が読めないときは4メニューを並び順で回す", () => {
  expect(assignWeek(spaced, []).map((p) => p.menu.id)).toEqual(groups);
  expect(assignWeek(dates)).toEqual(assignWeek(dates, []));
  expect(assignWeek([])).toEqual([]);
});

test("一部だけ記録があれば未実施の部位を先に、実施した部位は古い順に回す", () => {
  const history = [entry("2026-12-27", "スクワット"), entry("2026-12-20", "腕立て伏せ")];
  expect(assignWeek(spaced, history).map((p) => p.menu.id)).toEqual([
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
  expect(assignWeek(spaced, history).map((p) => p.menu.id)).toEqual([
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
  await expect(
    saveWeek(
      plan,
      add,
      (entry) => saved.push(entry),
      async () => {},
    ),
  ).rejects.toThrow("通信エラー");
  expect(sent.map((w) => w.date)).toEqual(dates.slice(0, 2));
  expect(saved).toEqual([{ date: dates[0]!, id: dates[0]! }]);
  await saveWeek(
    plan.filter((p) => !saved.some((s) => s.date === p.date)),
    add,
    (entry) => saved.push(entry),
    async () => {},
  );
  expect(saved.map((s) => s.date)).toEqual(dates.slice(0, 4));
  expect(sent.filter((w) => w.date === dates[0])).toHaveLength(1);
  expect(sent.every((w) => w.status === "planned" && !w.start_time)).toBe(true);
});

test("7日すべてを選んでも、連日はメニュー内のすべての部位が重ならない", () => {
  for (const history of [
    [],
    [entry("2026-12-27", "スクワット"), entry("2026-12-26", "腕立て伏せ")],
  ]) {
    const plan = assignWeek(dates, history);
    expect(plan).toHaveLength(7);
    for (let i = 1; i < plan.length; i++) {
      const previous = plan[i - 1]!.menu.exercises.map((e) => findHowTo(e.name)!.howTo.group);
      const current = plan[i]!.menu.exercises.map((e) => findHowTo(e.name)!.howTo.group);
      expect(current.some((group) => previous.includes(group))).toBe(false);
    }
    expect(plan[0]!.menu.id).toBe(history.length ? "back-core" : "lower");
  }
});

for (const lostAt of [1, 2]) {
  test(`${lostAt}件目の保存後に応答が失われても、読み直しを待って残りだけ登録する`, async () => {
    const plan = assignWeek(dates.slice(0, 3));
    const stored: Pick<Workout, "date" | "status">[] = [];
    let visible = [...stored];
    let calls = 0;
    const add = async (workout: NewWorkout) => {
      stored.push({ date: workout.date, status: "planned" });
      if (++calls === lostAt) throw new Error("応答なし");
      return { id: workout.date };
    };
    const reading = Promise.withResolvers<void>();
    const reread = Promise.withResolvers<void>();
    let settled = false;
    const attempt = saveWeek(
      plan,
      add,
      () => {},
      async () => {
        reading.resolve();
        await reread.promise;
        visible = [...stored];
      },
    ).catch(() => {
      settled = true;
    });
    await reading.promise;
    expect(settled).toBe(false);
    expect(calls).toBe(lostAt);
    reread.resolve();
    await attempt;
    const remaining = pendingWeek(plan, visible);
    expect(remaining.map((p) => p.date)).toEqual(dates.slice(lostAt, 3));
    await saveWeek(
      remaining,
      add,
      () => {},
      async () => {},
    );
    expect(stored.map((w) => w.date)).toEqual(dates.slice(0, 3));
  });
}

test("読み直しにも失敗したら、その失敗を返して残りを送らない", async () => {
  let calls = 0;
  await expect(
    saveWeek(
      assignWeek(dates),
      async () => {
        calls++;
        throw new Error("応答なし");
      },
      () => {},
      async () => {
        throw new Error("読み直し失敗");
      },
    ),
  ).rejects.toThrow("読み直し失敗");
  expect(calls).toBe(1);
});

test("読み直した日に運動があれば除き、見送りだけの日は残し、全部入っていれば残りは0日", () => {
  const plan = assignWeek(dates.slice(0, 3));
  expect(
    pendingWeek(plan, [
      { date: dates[0]!, status: "done" },
      { date: dates[1]!, status: "skipped" },
    ]).map((p) => p.date),
  ).toEqual(dates.slice(1, 3));
  expect(
    pendingWeek(
      plan,
      dates.map((date) => ({ date, status: "planned" })),
    ),
  ).toEqual([]);
});

test("週の予定では履歴から1回だけ増やし、同じメニューが2回出ても続けて増やさない", () => {
  const history = [entry("2026-12-27", "スクワット", "done", 12, 1)];
  const plan = assignWeek(dates, history);
  const lowers = plan.filter((p) => p.menu.id === "lower");
  expect(lowers.length).toBeGreaterThanOrEqual(2);
  expect(lowers.map((p) => p.menu.exercises[0]?.reps)).toEqual(lowers.map(() => 14));
});

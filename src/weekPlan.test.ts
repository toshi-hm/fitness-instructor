import { expect, test } from "bun:test";

import type { NewWorkout, Workout } from "../shared/schema.ts";
import { findHowTo } from "./howto.ts";
import { BODYWEIGHT_MENUS } from "./menus.ts";
import { assignWeek, lastWeek, pendingCopies, pendingWeek, saveWeek } from "./weekPlan.ts";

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

test("先週と同じ: 年をまたいでも月曜からの1週間を同じ曜日に置き、結果は引き継がない", () => {
  const run: Workout = {
    ...entry("2026-12-27", "ランニング"),
    start_time: "07:00",
    kcal: 200,
    note: "Apple Watch の記録",
    exercises: [{ name: "ランニング", note: "3.2km" }],
  };
  const history = [
    entry("2026-12-28", "今週"),
    run,
    entry("2026-12-25", "スクワット", "done", 12),
    entry("2026-12-21", "プランク"),
    entry("2026-12-20", "先々週"),
  ];
  const items = lastWeek(history, [], "2027-01-01");
  expect(items.map((i) => [i.date, i.menu.title, i.blocked])).toEqual([
    ["2026-12-28", "プランク", "過ぎた曜日です"],
    ["2027-01-01", "スクワット", null],
    ["2027-01-03", "ランニング", null],
  ]);
  expect(items[1]!.menu.exercises).toEqual([{ name: "スクワット", sets: 3, reps: 12 }]);
  expect(items[2]!.menu).toEqual({
    title: "ランニング",
    minutes: 10,
    exercises: [{ name: "ランニング", note: "3.2km" }],
  });
});

test("先週と同じ: 今日が月曜なら全部、日曜なら日曜の分だけ入れられる", () => {
  const history = ["2026-12-27", "2026-12-22", "2026-12-21"].map((d) => entry(d, "プランク"));
  const open = (today: string) =>
    lastWeek(history, [], today)
      .filter((i) => !i.blocked)
      .map((i) => i.date);
  expect(open("2026-12-28")).toEqual(["2026-12-28", "2026-12-29", "2027-01-03"]);
  expect(open("2027-01-03")).toEqual(["2027-01-03"]);
});

test("先週と同じ: 同じ日に同じ運動があれば除き、見送りや別の運動だけなら残す", () => {
  const history = [entry("2026-12-25", "スクワット")];
  const blocked = (...workouts: Workout[]) => lastWeek(history, workouts, "2027-01-01")[0]!.blocked;
  const same = entry("2027-01-01", "スクワット", "planned", 20);
  expect(blocked(same)).toBe("すでに入っています");
  expect(blocked({ ...same, title: "脚の日" })).toBe("すでに入っています");
  expect(blocked({ ...same, exercises: [] })).toBe("すでに入っています");
  expect(blocked({ ...same, status: "skipped" })).toBeNull();
  expect(blocked({ ...same, date: "2027-01-02" })).toBeNull();
  expect(blocked(entry("2027-01-01", "プランク", "planned"))).toBeNull();
});

test("先週と同じ: 1日2件は両方残し、今週の1件は先週の1件だけを除く", () => {
  const first = entry("2026-12-25", "ランニング");
  const second = { ...first, id: "second", title: "夜のランニング" };
  const open = (...workouts: Workout[]) =>
    lastWeek([second, first], workouts, "2027-01-01")
      .filter((i) => !i.blocked)
      .map((i) => i.menu.title);
  expect(open()).toEqual(["ランニング", "夜のランニング"]);
  expect(open(entry("2027-01-01", "ランニング", "planned"))).toEqual(["夜のランニング"]);
  // 種目が同じでも、題名が同じほうを対にする
  expect(open({ ...entry("2027-01-01", "ランニング"), title: "夜のランニング" })).toEqual([
    "ランニング",
  ]);
});

test("先週と同じ: 実施した運動がなければ0件", () => {
  expect(lastWeek([], [], "2027-01-01")).toEqual([]);
  expect(lastWeek([entry("2026-12-25", "プランク", "skipped")], [], "2027-01-01")).toEqual([]);
});

test("先週と同じ: 1日2件の2件目で応答が失われても、読み直したあと二重に入れない", async () => {
  const first = entry("2026-12-25", "ランニング");
  const history = [entry("2026-12-26", "プランク"), { ...first, id: "second" }, first];
  const stored: Workout[] = [];
  const saved: string[] = [];
  const add = async (workout: NewWorkout) => {
    stored.push({
      ...entry(workout.date, workout.title, "planned"),
      exercises: workout.exercises ?? [],
    });
    if (stored.length === 2) throw new Error("応答なし");
    return { id: `${stored.length}` };
  };
  const send = () =>
    saveWeek(
      lastWeek(history, stored, "2027-01-01").filter((i) => !i.blocked),
      add,
      (_, { key }) => saved.push(key),
      async () => {},
    );
  await expect(send()).rejects.toThrow("応答なし");
  expect(saved).toEqual([first.id]);
  await send();
  await send();
  expect(stored.map((w) => [w.date, w.title])).toEqual([
    ["2027-01-01", "ランニング"],
    ["2027-01-01", "ランニング"],
    ["2027-01-02", "プランク"],
  ]);
});

test("来週へ: 日曜・月曜でも今週に実施した運動だけを来週の同じ曜日に置き、未実施は写さない", () => {
  const history = [
    entry("2027-01-03", "ランニング"),
    entry("2027-01-02", "予定のみ", "planned"),
    entry("2027-01-01", "見送り", "skipped"),
    entry("2026-12-28", "プランク"),
    entry("2026-12-27", "先週"),
  ];
  // 日曜 (2027-01-03) に使うとき: 年をまたぐ週 (12/28..1/3) -> 来週 (1/4..1/10)
  const onSunday = lastWeek(history, [], "2027-01-03", "2027-01-03", "2027-01-10");
  expect(onSunday.map((i) => [i.date, i.menu.title, i.blocked])).toEqual([
    ["2027-01-04", "プランク", null],
    ["2027-01-10", "ランニング", null],
  ]);
  // 月曜 (2026-12-28) に使うとき
  const onMonday = lastWeek(
    [entry("2026-12-28", "プランク")],
    [],
    "2026-12-28",
    "2026-12-28",
    "2027-01-04",
  );
  expect(onMonday.map((i) => [i.date, i.menu.title, i.blocked])).toEqual([
    ["2027-01-04", "プランク", null],
  ]);
});

test("来週へ: 来週にすでに同じ運動があれば除き、1日2件と0件も正しく扱う", () => {
  const first = entry("2026-12-30", "ランニング");
  const second = { ...first, id: "second", title: "夜のランニング" };
  const items = lastWeek(
    [second, first],
    [entry("2027-01-06", "ランニング", "planned")],
    "2027-01-01",
    "2027-01-01",
    "2027-01-08",
  );
  expect(items.map((i) => [i.date, i.menu.title, i.blocked])).toEqual([
    ["2027-01-06", "ランニング", "すでに入っています"],
    ["2027-01-06", "夜のランニング", null],
  ]);
  expect(lastWeek([], [], "2027-01-01", "2027-01-01", "2027-01-08")).toEqual([]);
});

test("週コピー: 同じ日の1件目を外し、2件目の応答が失われたときに二重登録しない", async () => {
  const first = entry("2026-12-25", "ランニング");
  const second = { ...first, id: "second", minutes: 25 };
  const history = [second, first];
  const stored: Workout[] = [];
  const plan = lastWeek(history, stored, "2027-01-01").filter((i) => i.key === second.id);
  const add = async (workout: NewWorkout) => {
    stored.push({
      ...entry(workout.date, workout.title, "planned"),
      id: String(stored.length),
      minutes: workout.minutes,
    });
    if (stored.length === 1) throw new Error("応答なし");
    return { id: String(stored.length) };
  };
  await expect(
    saveWeek(
      plan,
      add,
      () => {},
      async () => {},
    ),
  ).rejects.toThrow("応答なし");
  const remaining = pendingCopies(plan, stored, new Set(), [], new Set([second.id]));
  await saveWeek(
    remaining,
    add,
    () => {},
    async () => {},
  );
  expect(stored.map((w) => w.minutes)).toEqual([25]);
});

test("週コピー: 登録前の同名予定と応答確認済みの予定を別のコピーに数えない", () => {
  const first = entry("2026-12-25", "ランニング");
  const second = { ...first, id: "second", minutes: 25 };
  const third = { ...first, id: "third", minutes: 30 };
  const before = { ...entry("2027-01-01", "ランニング", "planned"), id: "before" };
  const plan = lastWeek([third, second, first], [before], "2027-01-01").filter((p) => !p.blocked);
  expect(plan.map((p) => p.key)).toEqual(["second", "third"]);
  const saved = [{ key: "second", id: "confirmed" }];
  const confirmed = { ...before, id: "confirmed", minutes: 25 };
  expect(
    pendingCopies(plan, [before, confirmed], new Set([before.id]), saved, new Set(["third"])).map(
      (p) => p.key,
    ),
  ).toEqual(["third"]);
  expect(
    pendingCopies(
      plan,
      [before, confirmed, { ...before, id: "lost", minutes: 30 }],
      new Set([before.id]),
      saved,
      new Set(["third"]),
    ),
  ).toEqual([]);
});

test("週コピー: 未送信や同じ題名で内容の違う予定を応答消失とみなさない", () => {
  const first = entry("2026-12-25", "ランニング");
  const second = { ...first, id: "second", minutes: 25 };
  const plan = lastWeek([second, first], [], "2027-01-01");
  const target = { ...entry("2027-01-01", "ランニング", "planned"), id: "new", minutes: 25 };
  expect(
    pendingCopies(plan, [target], new Set(), [], new Set([first.id])).map((p) => p.key),
  ).toEqual([first.id, second.id]);
  expect(
    pendingCopies(plan, [target], new Set(), [], new Set([second.id])).map((p) => p.key),
  ).toEqual([first.id]);
  expect(
    pendingCopies(
      plan,
      [{ ...target, exercises: [{ name: "ランニング", reps: 20 }] }],
      new Set(),
      [],
      new Set([second.id]),
    ),
  ).toEqual(plan);
});

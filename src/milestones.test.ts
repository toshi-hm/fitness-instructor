import { expect, test } from "bun:test";

// api.ts の日付処理を、ブラウザの URL がない環境でも使う。
Object.assign(globalThis, { location: { search: "" } });
const { addDays } = await import("./api.ts");
const { milestones, newMilestones } = await import("./milestones.ts");

const day = (date: string, minutes = 30) => ({ date, minutes });

test("履歴が空のときは0から始まり、次の節目までの残りを出す", () => {
  const result = milestones([], "2026-12-24");
  expect(result.latest).toBeNull();
  expect(result.categories.map((c) => [c.kind, c.current, c.next?.remainingText])).toEqual([
    ["days", 0, "あと10日"],
    ["weeks", 0, "あと4週"],
    ["hours", 0, "あと10時間"],
  ]);
});

test("節目の1つ手前とちょうどで達成と残りが切り替わる", () => {
  const nineDays = Array.from({ length: 9 }, (_, i) => day(addDays("2026-10-01", i), 60));
  const before = milestones(nineDays, "2026-12-24");
  const beforeDays = before.categories.find((c) => c.kind === "days")!;
  const beforeHours = before.categories.find((c) => c.kind === "hours")!;
  expect(beforeDays.current).toBe(9);
  expect(beforeDays.items[0]?.achievedDate).toBeNull();
  expect(beforeDays.next?.remainingText).toBe("あと1日");
  expect(beforeHours.current).toBe(9);
  expect(beforeHours.next?.remainingText).toBe("あと1時間");

  const tenDays = [...nineDays, day("2026-10-10", 60)];
  const at = milestones(tenDays, "2026-12-24");
  const atDays = at.categories.find((c) => c.kind === "days")!;
  const atHours = at.categories.find((c) => c.kind === "hours")!;
  expect(atDays.current).toBe(10);
  expect(atDays.items[0]?.achievedDate).toBe("2026-10-10");
  expect(atDays.next?.label).toBe("30日");
  expect(atDays.next?.remainingText).toBe("あと20日");
  expect(atHours.current).toBe(10);
  expect(atHours.items[0]?.achievedDate).toBe("2026-10-10");
  expect(atHours.next?.label).toBe("25時間");
});

test("合計時間は時間と分に分け、残りと足すと次の節目になる", () => {
  const hours = milestones([day("2026-12-01", 520)], "2026-12-24").categories.find(
    (c) => c.kind === "hours",
  )!;
  expect([hours.current, hours.minutes, hours.next?.remainingText]).toEqual([
    8,
    40,
    "あと1時間20分",
  ]);
});

test("同じ日の2回目は日数と週を二重に数えず、合計時間だけ足す", () => {
  const days = [
    ...Array.from({ length: 9 }, (_, i) => day(addDays("2026-11-01", i), 60)),
    day("2026-11-09", 60),
  ];
  const result = milestones(days, "2026-12-24");
  const activeDays = result.categories.find((c) => c.kind === "days")!;
  const hours = result.categories.find((c) => c.kind === "hours")!;
  expect(activeDays.current).toBe(9);
  expect(activeDays.items[0]?.achievedDate).toBeNull();
  expect(hours.current).toBe(10);
  expect(hours.items[0]?.achievedDate).toBe("2026-11-09");
});

test("続いた週は4週目で達成日が決まり、同じ週の2回目で変わらない", () => {
  const days = [
    day("2026-11-02"), // 1週目
    day("2026-11-10"), // 2週目
    day("2026-11-18"), // 3週目
    day("2026-11-25"), // 4週目（達成）
    day("2026-11-27"), // 4週目の2回目
  ];
  const result = milestones(days, "2026-11-29");
  const weeks = result.categories.find((c) => c.kind === "weeks")!;
  expect(weeks.current).toBe(4);
  expect(weeks.items[0]?.achievedDate).toBe("2026-11-25");
  expect(weeks.next?.label).toBe("12週");
  expect(weeks.next?.remainingText).toBe("あと8週");
  expect(weeks.next?.ratio).toBeCloseTo(4 / 12);
});

test("続いた週が途切れたあとも達成日は残り、残りと進み具合は今の連続週数から計算する", () => {
  const days = [
    day("2026-11-02"), // 1週目
    day("2026-11-10"), // 2週目
    day("2026-11-18"), // 3週目
    day("2026-11-25"), // 4週目（達成）
    // 11/30 の週は休み
    day("2026-12-08"), // 再開して1週目
  ];
  const result = milestones(days, "2026-12-10");
  const weeks = result.categories.find((c) => c.kind === "weeks")!;
  expect(weeks.current).toBe(1);
  expect(weeks.items[0]?.achievedDate).toBe("2026-11-25");
  expect(weeks.next?.label).toBe("12週");
  expect(weeks.next?.remainingText).toBe("あと11週");
  expect(weeks.next?.ratio).toBeCloseTo(1 / 12);
});

test("300件を超えても全期間の節目と達成日を計算できる", () => {
  const days = Array.from({ length: 300 }, (_, i) => day(addDays("2025-01-01", i), 20));
  const result = milestones(days, "2026-12-24");
  const activeDays = result.categories.find((c) => c.kind === "days")!;
  const hours = result.categories.find((c) => c.kind === "hours")!;
  expect(activeDays.current).toBe(300);
  expect(activeDays.items[0]?.achievedDate).toBe("2025-01-10");
  expect(activeDays.items[4]?.achievedDate).toBe("2025-07-19");
  expect(hours.current).toBe(100);
  expect(hours.items[3]?.achievedDate).toBe("2025-10-27");
});

test("運動を終えた直後の知らせは前後を比べて新しく届いた分だけ返し、保存済みは二重に数えない", () => {
  const nineDays = Array.from({ length: 9 }, (_, i) => day(addDays("2026-10-01", i), 60));

  // 10日目・10時間に同時に届く
  const reached = newMilestones(
    nineDays,
    { date: "2026-10-10", minutes: 60, status: "planned" },
    "2026-10-10",
  );
  expect(reached.map((m) => `${m.kind}:${m.label}`)).toEqual(["days:10日", "hours:10時間"]);

  // すでに実施済みの運動は二重に数えない
  expect(
    newMilestones(
      [...nineDays, day("2026-10-10", 60)],
      { date: "2026-10-10", minutes: 60, status: "done" },
      "2026-10-10",
    ),
  ).toEqual([]);

  // 同じ日の2回目でも10日は再度知らせない
  expect(
    newMilestones(
      [...nineDays, day("2026-10-10", 60)],
      { date: "2026-10-10", minutes: 30, status: "planned" },
      "2026-10-10",
    ),
  ).toEqual([]);

  // 299件から300件目で100時間に届く
  const days299 = Array.from({ length: 299 }, (_, i) => day(addDays("2025-01-01", i), 20));
  const at300 = newMilestones(
    days299,
    { date: addDays("2025-01-01", 299), minutes: 20, status: "planned" },
    "2026-12-24",
  );
  expect(at300.map((m) => `${m.kind}:${m.label}`)).toEqual(["hours:100時間"]);
});

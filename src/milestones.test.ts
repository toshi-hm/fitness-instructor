import { expect, test } from "bun:test";

// api.ts の日付処理を、ブラウザの URL がない環境でも使う。
Object.assign(globalThis, { location: { search: "" } });
const { addDays } = await import("./api.ts");
const { HISTORY_LIMIT, milestones, newMilestones } = await import("./milestones.ts");

const done = (date: string, minutes = 30, id?: string) => ({
  ...(id ? { id } : {}),
  date,
  minutes,
  status: "done" as const,
});

test("履歴が空のときは0から始まり、次の節目までの残りを出す", () => {
  const result = milestones([], "2026-12-24");
  expect(result.truncated).toBe(false);
  expect(result.hasRecords).toBe(false);
  expect(result.latest).toBeNull();
  expect(result.categories.map((c) => [c.kind, c.current, c.next?.remainingText])).toEqual([
    ["days", 0, "あと10日"],
    ["weeks", 0, "あと4週"],
    ["hours", 0, "あと10時間"],
  ]);
});

test("節目の1つ手前とちょうどで達成と残りが切り替わる", () => {
  const nineDays = Array.from({ length: 9 }, (_, i) => done(addDays("2026-10-01", i), 60));
  const before = milestones(nineDays, "2026-12-24");
  const beforeDays = before.categories.find((c) => c.kind === "days")!;
  const beforeHours = before.categories.find((c) => c.kind === "hours")!;
  expect(beforeDays.current).toBe(9);
  expect(beforeDays.items[0]?.achievedDate).toBeNull();
  expect(beforeDays.next?.remainingText).toBe("あと1日");
  expect(beforeHours.current).toBe(9);
  expect(beforeHours.next?.remainingText).toBe("あと1時間");

  const tenDays = [...nineDays, done("2026-10-10", 60)];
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

test("同じ日の2回目は日数と週を二重に数えず、合計時間だけ足す", () => {
  const history = [
    ...Array.from({ length: 9 }, (_, i) => done(addDays("2026-11-01", i), 60)),
    done("2026-11-09", 60),
  ];
  const result = milestones(history, "2026-12-24");
  const days = result.categories.find((c) => c.kind === "days")!;
  const hours = result.categories.find((c) => c.kind === "hours")!;
  expect(days.current).toBe(9);
  expect(days.items[0]?.achievedDate).toBeNull();
  expect(hours.current).toBe(10);
  expect(hours.items[0]?.achievedDate).toBe("2026-11-09");
});

test("続いた週は4週目で達成日が決まり、同じ週の2回目で変わらない", () => {
  const history = [
    done("2026-11-02"), // 1週目
    done("2026-11-10"), // 2週目
    done("2026-11-18"), // 3週目
    done("2026-11-25"), // 4週目（達成）
    done("2026-11-27"), // 4週目の2回目
  ];
  const result = milestones(history, "2026-12-24");
  const weeks = result.categories.find((c) => c.kind === "weeks")!;
  expect(weeks.current).toBe(4);
  expect(weeks.items[0]?.achievedDate).toBe("2026-11-25");
  expect(weeks.next?.label).toBe("12週");
  expect(weeks.next?.remainingText).toBe("あと8週");
});

test("300件に達しているときは不正確な節目を出さない", () => {
  const below = Array.from({ length: HISTORY_LIMIT - 1 }, (_, i) =>
    done(addDays("2025-01-01", i), 10),
  );
  expect(milestones(below, "2026-12-24").truncated).toBe(false);

  const atLimit = Array.from({ length: HISTORY_LIMIT }, (_, i) =>
    done(addDays("2025-01-01", i), 10),
  );
  const result = milestones(atLimit, "2026-12-24");
  expect(result.truncated).toBe(true);
  expect(result.categories).toEqual([]);
  expect(result.latest).toBeNull();
  expect(result.featured).toBeNull();
});

test("運動を終えた直後の知らせは前後を比べて新しく届いた分だけ返し、2回目は出さない", () => {
  const nineDays = Array.from({ length: 9 }, (_, i) =>
    done(addDays("2026-10-01", i), 60, `w-${i}`),
  );
  const tenth = done("2026-10-10", 60, "w-9");

  // 10日目・10時間に同時に届く
  const reached = newMilestones(nineDays, tenth, "2026-10-10");
  expect(reached.map((m) => `${m.kind}:${m.label}`)).toEqual(["days:10日", "hours:10時間"]);

  // すでに履歴に含まれている同じ運動では知らせない
  expect(newMilestones([...nineDays, tenth], tenth, "2026-10-10")).toEqual([]);

  // 同じ日の2回目でも10日は再度知らせない
  const secondSameDay = done("2026-10-10", 30, "w-10");
  expect(newMilestones([...nineDays, tenth], secondSameDay, "2026-10-10")).toEqual([]);

  // 300件に達しているときは知らせない
  const atLimit = Array.from({ length: HISTORY_LIMIT }, (_, i) =>
    done(addDays("2025-01-01", i), 10, `lim-${i}`),
  );
  expect(newMilestones(atLimit, done("2026-12-24", 60, "lim-new"), "2026-12-24")).toEqual([]);
});

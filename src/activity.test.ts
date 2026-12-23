import { expect, test } from "bun:test";

// api.ts の日付処理を、ブラウザの URL がない環境でも使う。
Object.assign(globalThis, { location: { search: "" } });
const { activity } = await import("./activity.ts");

const done = (date: string, minutes = 20) => ({ date, minutes, status: "done" as const });

test("年をまたいだ週を月曜で区切り、今週が未実施でも先週から続ける", () => {
  const result = activity([done("2026-12-21"), done("2027-01-03")], "2027-01-04");
  expect(result.streak).toBe(2);
  expect(result.longest).toBe(2);
  expect(result.thisWeek).toBe(0);
  expect(result.calendar).toHaveLength(12);
  expect(result.calendar.at(-1)?.map((d) => d.minutes)).toEqual([
    0,
    null,
    null,
    null,
    null,
    null,
    null,
  ]);
  expect(result.calendar.at(-2)?.[6]).toEqual({ date: "2027-01-03", minutes: 20 });
});

test("空いた週で続きが止まり、最長は12週より古い履歴も数える", () => {
  const result = activity(
    ["2026-01-05", "2026-01-12", "2026-01-19", "2026-12-07", "2026-12-21"].map((d) => done(d)),
    "2026-12-24",
  );
  expect(result.streak).toBe(1);
  expect(result.longest).toBe(3);
  expect(activity([done("2026-12-07")], "2026-12-24").streak).toBe(0);
});

test("同じ日の2回を合計し、種目がなくても数え、未完了と未来は除く", () => {
  const walk = { ...done("2026-12-21", 10), exercises: [], title: "散歩" };
  const result = activity(
    [
      walk,
      done("2026-12-21", 30),
      done("2026-12-24", 5),
      done("2026-12-25"),
      ...(["planned", "proposed", "skipped"] as const).map((status) => ({
        ...done("2026-12-22"),
        status,
      })),
    ],
    "2026-12-24",
  );
  expect(result.calendar.at(-1)?.[0]).toEqual({ date: "2026-12-21", minutes: 40 });
  expect(result.thisWeek).toBe(2);
  expect(result.streak).toBe(1);
});

test("記録なしでは0週・0日と12週の空のカレンダーを返す", () => {
  const result = activity([], "2026-12-24");
  expect(result.streak).toBe(0);
  expect(result.longest).toBe(0);
  expect(result.thisWeek).toBe(0);
  expect(result.hasRecords).toBe(false);
  expect(result.calendar.flat().every((d) => d.minutes === null || d.minutes === 0)).toBe(true);
  expect(result.calendar[0]?.[0]?.date).toBe("2026-10-05");
});

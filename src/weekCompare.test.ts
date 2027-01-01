import { expect, test } from "bun:test";

import { addDays, weekOf } from "./api.ts";
import { weekCompare, weekDifference } from "./weekCompare.ts";

const day = (
  date: string,
  steps: number | null = null,
  sleep: number | null = null,
  weight: number | null = null,
) => ({
  date,
  workouts: [{ status: "done" as const, minutes: 20 }],
  health: { steps, sleep_hours: sleep, weight_kg: weight },
});

test("月曜は当日どうしを比べ、歩数だけは両週とも比較しない", () => {
  const result = weekCompare(
    [day("2026-12-21", 1000, 6, 60), day("2026-12-28", 0, 7, 61)],
    "2026-12-28",
  );
  expect(result.rows.map((r) => r.difference)).toEqual([0, 0, null, 1, 1]);
  expect(result.rows[2]?.current).toBeNull();
  expect(result.rows[2]?.previous).toBeNull();
});

test("日曜は7日分、歩数は6日分を比べる。期間外は使わない", () => {
  const dates = [...weekOf("2026-12-27"), ...weekOf("2027-01-03")];
  const days = dates.map((date, i) => day(date, i < 7 ? 1000 : 2000, 7, 60));
  days.push(day("2026-12-20", 100000), day("2027-01-04", 100000));
  days.find((d) => d.date === "2027-01-03")!.health.steps = 100000;
  const result = weekCompare(days, "2027-01-03");
  expect(result.start).toBe("2026-12-28");
  expect(result.previousStart).toBe("2026-12-21");
  expect(result.rows.map((r) => r.current)).toEqual([7, 140, 2000, 7, 60]);
  expect(result.rows.map((r) => r.difference)).toEqual([0, 0, 1000, 0, 0]);
});

test("年またぎでも同じ曜日までで止める。今日と先週の同じ曜日の歩数は使わない", () => {
  const end = "2027-01-01";
  const days = [
    day("2026-12-21", 0, 0, 60),
    day("2026-12-25", 99999, 8, 62),
    day("2026-12-28", 1000, 6, 61),
    day(end, 99999, 8, 63),
    day(addDays(end, 1), 99999, 24, 90),
    day("2026-12-26", 99999, 24, 90),
  ];
  const result = weekCompare(days, end);
  expect(result.previousEnd).toBe("2026-12-25");
  expect(result.rows.map((r) => r.current)).toEqual([2, 40, 1000, 7, 62]);
  expect(result.rows.map((r) => r.previous)).toEqual([2, 40, 0, 4, 61]);
  expect(result.rows.map((r) => r.difference)).toEqual([0, 0, 1000, 3, 1]);
});

test("平均は記録のある日だけ。0を残し、完了以外の運動は数えない", () => {
  const days = [
    day("2026-12-21", 1000, 8, 60),
    day("2026-12-22"),
    day("2026-12-28", 0, 0),
    day("2026-12-29"),
  ];
  days[1]!.workouts = [];
  days[2]!.workouts.push({ status: "done", minutes: 10 });
  const mixed = [
    ...days,
    {
      ...day("2026-12-29"),
      workouts: (["proposed", "planned", "skipped"] as const).map((status) => ({
        status,
        minutes: 600,
      })),
    },
  ];
  const rows = weekCompare(mixed, "2026-12-30").rows;
  expect(rows.map((r) => r.current)).toEqual([3, 50, 0, 0, null]);
  expect(rows.map((r) => r.difference)).toEqual([2, 30, -1000, -8, null]);
});

test("表示の桁に丸めてから差を取り、小数の誤差も残さない", () => {
  const compare = (now: number[], before: number[]) =>
    weekCompare(
      [
        ...before.map((kg, i) => day(addDays("2026-12-21", i), null, null, kg)),
        ...now.map((kg, i) => day(addDays("2026-12-28", i), null, null, kg)),
      ],
      "2026-12-30",
    ).rows[4];
  expect(compare([62, 62, 62.1], [62, 61.9, 62])).toMatchObject({
    current: 62,
    previous: 62,
    difference: 0,
  });
  expect(compare([62.1], [62])?.difference).toBe(0.1);
});

test("記録なしと片方だけの記録では差を出さない", () => {
  for (const days of [[], [day("2026-12-21", 0, 0, 60)], [day("2026-12-28", 0, 0, 60)]]) {
    expect(weekCompare(days, "2026-12-29").rows.every((r) => r.difference === null)).toBe(true);
  }
  expect(
    weekCompare([], "2026-12-29").rows.every((r) => r.current === null && r.previous === null),
  ).toBe(true);
});

test("差は符号と増減の文字で伝え、丸めた負の0は出さない", () => {
  expect(weekDifference(null, 0)).toBeNull();
  expect(weekDifference(1000, 0)).toEqual({ trend: "up", text: "1,000" });
  expect(weekDifference(-0.12, 1)).toEqual({ trend: "down", text: "0.1" });
  expect(weekDifference(-0.01, 1)).toEqual({ trend: "same", text: "0" });
});

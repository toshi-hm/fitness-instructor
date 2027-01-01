import { expect, test } from "bun:test";

import type { Exercise, Workout } from "../shared/schema.ts";
import { bestText, newBests } from "./exercises.ts";
import { personalBests } from "./personalBest.ts";

const done = (date: string, exercises: Exercise[], minutes = 20): Workout => ({
  id: date,
  date,
  title: "運動",
  start_time: null,
  minutes,
  kcal: null,
  exercises,
  reason: null,
  status: "done",
  effort: null,
  note: null,
  on_calendar: false,
});
const squat = (reps: number, weight_kg?: number): Exercise => ({
  name: "スクワット",
  reps,
  weight_kg,
});
const end = "2027-01-01";

test("同日の前の運動も比べるが、初回の運動内の複数セットは更新にしない", () => {
  expect(personalBests([done(end, [squat(20)]), done(end, [squat(10)])], end)[0]?.updated).toBe(
    true,
  );
  expect(personalBests([done(end, [squat(10), squat(20)])], end)[0]?.updated).toBe(false);
  expect(personalBests([done(end, [squat(10)]), done(end, [squat(20)])], end)[0]?.updated).toBe(
    false,
  );
});

test("同じ最高値は最初の日を残し、初めての記録や同値は更新にしない", () => {
  const rows = personalBests(
    [
      done("2026-12-31", [squat(20)]),
      done("2026-11-01", [squat(20)]),
      done("2026-12-30", [{ name: "プランク", minutes: 1 }]),
    ],
    end,
  );
  expect(rows.map((r) => [r.name, r.date, r.updated])).toEqual([
    ["プランク", "2026-12-30", false],
    ["スクワット", "2026-11-01", false],
  ]);
});

test("重量を回数より優先し、同重量なら回数で比べる", () => {
  const history = [
    done("2026-11-01", [squat(100), squat(30, 10)]),
    done("2026-12-10", [squat(5, 20)]),
    done("2026-12-20", [squat(8, 20)]),
    done("2026-12-30", [squat(8, 20)]),
  ];
  const best = personalBests(history, end)[0]!;
  expect(best.metric).toBe("weight_kg");
  expect(bestText(best.exercise, best.metric)).toBe("20kg 8回");
  expect(best.date).toBe("2026-12-20");
  expect(best.updated).toBe(true);
  expect(newBests(history.slice(0, 2), [squat(8, 20)])).toEqual([
    { name: "スクワット", now: "20kg 8回", best: "20kg 5回" },
  ]);
});

test("直近30日は今日を含め、境目より古い更新と未来は含めない", () => {
  const history = [
    done("2026-11-01", [squat(10), { name: "腕立て伏せ", reps: 10 }]),
    done("2026-12-02", [{ name: "腕立て伏せ", reps: 20 }]),
    done("2026-12-03", [squat(20)]),
    done("2027-01-02", [squat(30)]),
  ];
  expect(personalBests(history, end).map((r) => [r.date, r.updated])).toEqual([
    ["2026-12-03", true],
    ["2026-12-02", false],
  ]);
});

test("時間は秒に丸め、距離があれば長さを比べ、単独の種目は運動時間も使う", () => {
  const history = [
    done("2026-11-01", [
      { name: "プランク", minutes: 0.5 },
      { name: "ランニング", note: "3km", minutes: 60 },
    ]),
    done("2026-12-20", [
      { name: "プランク", minutes: 0.749 },
      { name: "ランニング", note: "5km", minutes: 20 },
    ]),
    done("2026-12-25", [{ name: "プランク", minutes: 0.75 }]),
    done("2026-12-30", [{ name: "ヨガ" }], 30),
  ];
  const rows = personalBests(history, end);
  expect(rows.map((r) => [r.name, bestText(r.exercise, r.metric), r.date])).toEqual([
    ["ヨガ", "30分", "2026-12-30"],
    ["プランク", "45秒", "2026-12-20"],
    ["ランニング", "5km", "2026-12-20"],
  ]);
  expect(newBests(history.slice(0, 1), [{ name: "ランニング", note: "5km", minutes: 20 }])).toEqual(
    [{ name: "ランニング", now: "5km", best: "3km" }],
  );
});

test("休憩指定や未実施の記録、値のない種目を除き、空の履歴では空にする", () => {
  expect(personalBests([], end)).toEqual([]);
  const history = [
    done("2026-11-01", [squat(10)]),
    done("2026-12-20", [{ ...squat(100), note: "休憩20秒" }, { name: "記録なし" }]),
    { ...done("2026-12-30", [squat(200)]), status: "planned" as const },
  ];
  expect(personalBests(history, end).map((r) => [r.date, r.updated])).toEqual([
    ["2026-11-01", false],
  ]);
  expect(newBests(history.slice(0, 1), [{ ...squat(100), note: "休憩20秒" }])).toEqual([]);
});

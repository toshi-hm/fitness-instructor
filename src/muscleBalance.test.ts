import { expect, test } from "bun:test";

import type { Workout } from "../shared/schema.ts";
import { muscleBalance } from "./muscleBalance.ts";

const workout = (
  date: string,
  exercises: Workout["exercises"],
  status: Workout["status"] = "done",
) => ({ date, exercises, status });

test("完了した種目だけを部位別に数え、セットなし・別名・未知の種目も残す", () => {
  const records = [
    workout("2026-12-24", [
      { name: "自重スクワット", sets: 3 },
      { name: "スクワット" },
      { name: "腕立て伏せ", sets: null },
      { name: "未登録の運動", sets: 2 },
      { name: "ランニング", sets: 4 },
    ]),
    workout("2026-12-24", [{ name: "スクワット", sets: 2 }]),
    ...(["proposed", "planned", "skipped"] as const).map((status) =>
      workout("2026-12-24", [{ name: "スクワット", sets: 50 }], status),
    ),
  ];
  expect(muscleBalance(records, [], "2026-12-18", "2026-12-24")).toEqual([
    { group: "下半身", sets: 6, last: "2026-12-24" },
    { group: "胸・肩・腕", sets: 1, last: "2026-12-24" },
    { group: "背中", sets: 0, last: null },
    { group: "お腹", sets: 0, last: null },
    { group: "有酸素・ストレッチ", sets: 4, last: "2026-12-24" },
    { group: "その他", sets: 2, last: "2026-12-24" },
  ]);
});

test("7・30・90日の両端を含め、期間外の履歴も最後の実施日に使う", () => {
  for (const from of ["2026-12-18", "2026-11-25", "2026-09-26"]) {
    const records = [
      workout("2026-01-01", [{ name: "スクワット", sets: 50 }]),
      workout(from, [{ name: "スクワット", sets: 2 }]),
      workout("2026-12-24", [{ name: "スクワット", sets: 3 }]),
      workout("2026-12-25", [{ name: "スクワット", sets: 50 }]),
    ];
    const history = [
      workout("2026-08-01", [{ name: "プランク", sets: 5 }]),
      workout("2026-12-25", [{ name: "プランク" }]),
      workout("2026-09-01", [{ name: "プランク" }]),
      workout("2026-12-24", [{ name: "プランク" }], "skipped"),
    ];
    const rows = muscleBalance(records, history, from, "2026-12-24");
    expect(rows[0]).toEqual({ group: "下半身", sets: 5, last: "2026-12-24" });
    expect(rows[3]).toEqual({ group: "お腹", sets: 0, last: "2026-09-01" });
  }
});

test("空の記録でも全ての部位を0セットで返す", () => {
  const rows = muscleBalance([], [], "2026-12-18", "2026-12-24");
  expect(rows).toHaveLength(6);
  expect(rows.every((r) => r.sets === 0 && r.last === null)).toBe(true);
});

test("同じ6種目を含む300件の記録でも各部位の合計が変わらない", () => {
  const exercises = [
    "スクワット",
    "腕立て伏せ",
    "ローイング",
    "プランク",
    "ランニング",
    "未登録の運動",
  ].map((name) => ({ name, sets: 3 }));
  const records = Array.from({ length: 300 }, () => workout("2026-12-24", exercises));
  const rows = muscleBalance(records, records, "2026-11-25", "2026-12-24");
  expect(rows.map((r) => r.sets)).toEqual([900, 900, 900, 900, 900, 900]);
  expect(rows.every((r) => r.last === "2026-12-24")).toBe(true);
});

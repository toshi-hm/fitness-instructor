import { expect, test } from "bun:test";

import type { Exercise, Workout } from "../shared/schema.ts";
import { exerciseHistory } from "./exerciseHistory.ts";

const workout = (id: string, title: string, exercises: Exercise[]): Workout => ({
  id,
  date: "2027-01-01",
  title,
  start_time: null,
  minutes: 20,
  kcal: null,
  exercises,
  reason: null,
  status: "done",
  effort: null,
  note: null,
  on_calendar: false,
});

const ids = (history: Workout[], name: string) => exerciseHistory(history, name).map((r) => r.id);

test("種目の履歴: 別の呼び方の記録も含み、ほかの種目と近い名前の種目は含めない", () => {
  const history = [
    workout("alias", "胸", [{ name: "プッシュアップ", reps: 12 }]),
    workout("mixed", "全身", [
      { name: "腕立て伏せ", reps: 10, sets: 2 },
      { name: "スクワット", reps: 15 },
      { name: "腕立て伏せ", reps: 8 },
    ]),
    workout("near", "胸", [{ name: "膝つき腕立て伏せ", reps: 10 }]),
  ];
  expect(ids(history, "腕立て伏せ")).toEqual(["alias", "mixed"]);
  expect(exerciseHistory(history, "腕立て伏せ")[1]?.exercises.map((e) => e.reps)).toEqual([10, 8]);
  expect(ids(history, "プランク")).toEqual([]);
});

test("種目の履歴: やり方に無い種目は、同じ名前の記録だけを返す", () => {
  const history = [
    workout("own", "脚", [{ name: "ダンベルスクワット", reps: 10 }]),
    workout("base", "脚", [{ name: "スクワット", reps: 10 }]),
  ];
  expect(ids(history, "ダンベルスクワット")).toEqual(["own"]);
  expect(ids(history, "スクワット")).toEqual(["base"]);
});

test("種目の履歴: 1 種目だけの運動は運動の時間を使い、内訳がなければ題名で探す", () => {
  const history = [
    workout("watch", "ランニング", [{ name: "ランニング", note: "3km" }]),
    workout("title", "ランニング5km", []),
    workout("menu", "朝の運動", [{ name: "ランニング" }, { name: "スクワット", reps: 10 }]),
  ];
  expect(
    exerciseHistory(history, "ランニング").map((r) => [
      r.id,
      r.exercises[0]?.minutes,
      r.exercises[0]?.note,
    ]),
  ).toEqual([
    ["watch", 20, "3km"],
    ["title", 20, "5km"],
    ["menu", undefined, undefined],
  ]);
});

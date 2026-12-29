import { expect, test } from "bun:test";

import { distanceOf, retitle, usesDistance, withDistance } from "./distance.ts";
import { readExercises } from "./exercises.ts";

test("距離: note の km とキロを読み、時速・ペース・幅・重さは距離とみなさない", () => {
  expect(distanceOf("3km")).toBe(3);
  expect(distanceOf("ゆっくり 12.5 キロ")).toBe(12.5);
  for (const text of ["時速8kmで", "8km/h", "1kmあたり6分", "3〜5km", "20キログラム", "", null]) {
    expect(distanceOf(text)).toBeNull();
  }
});

test("距離: 他の補足は残して距離だけを置き換え、無ければ足し、空なら消す", () => {
  expect(withDistance("3km", 2)).toBe("2km");
  expect(withDistance("3kmをゆっくり", 2.3 - 0.5)).toBe("1.8kmをゆっくり");
  expect(withDistance("ゆっくり", 5)).toBe("5km ゆっくり");
  expect(withDistance(null, 5)).toBe("5km");
  expect(withDistance("3km ゆっくり", null)).toBe("ゆっくり");
  expect(withDistance("3km", null)).toBeNull();
});

test("距離: 入力欄はランニングなどと、距離が書かれた種目だけに出す", () => {
  expect(usesDistance({ name: "ランニング" })).toBe(true);
  expect(usesDistance({ name: "自転車", note: "10km" })).toBe(true);
  expect(usesDistance({ name: "ランジ", note: "休憩15秒" })).toBe(false);
  expect(usesDistance(undefined)).toBe(false);
});

test("距離: 題名の距離も、同じ種目の新しい距離にそろえる", () => {
  const run = (note: string | null) => [{ name: "スクワット" }, { name: "ランニング", note }];
  expect(retitle("ランニング3km", run("3km"), run("2km"))).toBe("ランニング2km");
  expect(retitle("ランニング3km", run("3km"), run("3km"))).toBeUndefined();
  expect(retitle("ランニング3km", run("3km"), run(null))).toBeUndefined();
  expect(retitle("ランニング", run("3km"), run("2km"))).toBeUndefined();
  expect(retitle("目標10km 練習", run("3km"), run("2km"))).toBeUndefined();
});

test("距離: 入力した値を、その種目の note に入れる", () => {
  const form = new FormData();
  for (const [name, km, note] of [
    ["スクワット", "", "休憩15秒"],
    ["ランニング", "2.5", "3km"],
    ["ウォーキング", "", "4km"],
  ] as const) {
    for (const key of ["reps", "sets", "weight", "minutes"]) form.append(`ex_${key}`, "");
    form.append("ex_name", name);
    form.append("ex_distance", km);
    form.append("ex_note", note);
  }
  expect(readExercises(form).map((e) => e.note)).toEqual(["休憩15秒", "2.5km", null]);
});

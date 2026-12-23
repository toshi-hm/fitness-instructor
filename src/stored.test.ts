import { readdirSync, readFileSync } from "node:fs";

import { beforeEach, expect, test } from "bun:test";

import type { DaysResponse } from "../shared/schema.ts";
import { clearDays, clearedMark, loadDays, saveDays } from "./stored.ts";

const items = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
    removeItem: (key: string) => items.delete(key),
  },
});
const data = { profile: "p", days: [{ date: "2099-01-10" }] } as unknown as DaysResponse;
beforeEach(() => items.clear());

test("前回の内容: 今日を含むときだけ、最新ではない印を付けて返す", () => {
  expect(loadDays("2099-01-10")).toBeUndefined();
  saveDays(data, clearedMark());
  expect(loadDays("2099-01-10")).toEqual({ ...data, stored: true });
  expect(loadDays("2099-01-11")).toBeUndefined();
  clearDays();
  expect(loadDays("2099-01-10")).toBeUndefined();
});

test("前回の内容: 読み込み中にログアウトしたら、書き戻さない", () => {
  const mark = clearedMark();
  clearDays();
  saveDays(data, mark);
  expect(loadDays("2099-01-10")).toBeUndefined();
});

test("前回の内容: 保存領域を使えなくても、エラーにしない", () => {
  const { getItem, setItem, removeItem } = localStorage;
  const deny = () => {
    throw new Error("denied");
  };
  Object.assign(localStorage, { getItem: deny, setItem: deny, removeItem: deny });
  try {
    clearDays();
    saveDays(data, clearedMark());
    expect(loadDays("2099-01-10")).toBeUndefined();
  } finally {
    Object.assign(localStorage, { getItem, setItem, removeItem });
  }
});

test("前回の内容: 別の版のアプリが保存したものと、壊れたものは使わない", () => {
  items.set("days", JSON.stringify({ build: "old", data }));
  expect(loadDays("2099-01-10")).toBeUndefined();
  items.set("days", "{");
  expect(loadDays("2099-01-10")).toBeUndefined();
});

test("画面側は schema.ts の型だけを使う（値を使うと zod が丸ごと入る）", () => {
  const bad = readdirSync(import.meta.dir)
    .filter((file) => /\.tsx?$/.test(file))
    .filter((file) =>
      /import (?!type )[^;]*from "(?:\.\.\/shared\/schema\.ts|zod)"/.test(
        readFileSync(`${import.meta.dir}/${file}`, "utf8"),
      ),
    );
  expect(bad).toEqual([]);
});

import { readdirSync, readFileSync } from "node:fs";

import { expect, test } from "bun:test";

const inputs = readdirSync(import.meta.dir)
  .filter((f) => f.endsWith(".tsx"))
  .flatMap((f) => {
    const source = readFileSync(`${import.meta.dir}/${f}`, "utf8");
    // 属性の中の => で切れないよう、閉じの /> までを読む
    return [...source.matchAll(/<(?:input|textarea)\b[\s\S]*?\/>/g)].map((m) => `${f}: ${m[0]}`);
  });

test("数字の欄は、スマホで数字のキーボードを開く", () => {
  const numbers = inputs.filter((i) => i.includes('type="number"'));
  expect(numbers.length).toBeGreaterThan(5);
  expect(numbers.filter((i) => !i.includes("inputMode="))).toEqual([]);
});

test("プレースホルダーを使わず、見出しを付ける", () => {
  expect(inputs.filter((i) => i.includes("placeholder"))).toEqual([]);
});

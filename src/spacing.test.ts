import { readdirSync, readFileSync } from "node:fs";

import { expect, test } from "bun:test";

test("余白: margin・padding・gap は 8px の倍数だけを使う", () => {
  const bad = readdirSync(import.meta.dir)
    .filter((file) => /\.(tsx|css)$/.test(file))
    .flatMap((file) =>
      [
        ...readFileSync(`${import.meta.dir}/${file}`, "utf8").matchAll(
          /(?<![\w-])-?(?:[mp][trblxyse]?|gap(?:-[xy])?|space-[xy])-(\d+(?:\.\d+)?)(?![\w.])/g,
        ),
      ]
        // Tailwind の 1 は 4px
        .filter(([, step]) => (Number(step) * 4) % 8 !== 0)
        .map(([name]) => `${file}: ${name}`),
    );
  expect(bad).toEqual([]);
});

test("余白: 文字を大きくしても広がらない（px で決める）", () => {
  expect(readFileSync(`${import.meta.dir}/index.css`, "utf8")).toMatch(/--spacing: 4px;/);
});

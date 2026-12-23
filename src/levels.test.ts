import { expect, test } from "bun:test";

import { HOW_TO } from "./howto.ts";
import { exerciseLevel, LEVELS } from "./levels.ts";

test("種目の段階: 名前はやり方と完全一致し、器具を使わず、重複しない", () => {
  const names = LEVELS.flat();
  expect(new Set(names).size).toBe(names.length);
  for (const name of names) {
    const howTo = HOW_TO.find((h) => h.name === name);
    expect(howTo).toBeDefined();
    expect(howTo?.gear).toBeFalsy();
  }
});

test("種目の段階: 隣の種目だけを示し、列の外には進まない", () => {
  for (const row of LEVELS) {
    expect(row.length).toBeGreaterThan(1);
    for (const [index, name] of row.entries()) {
      expect(exerciseLevel(name)).toEqual({ previous: row[index - 1], next: row[index + 1] });
    }
  }
  expect(exerciseLevel("未知の種目")).toEqual({ previous: undefined, next: undefined });
  expect(exerciseLevel("腕立て")).toEqual({ previous: undefined, next: undefined });
});

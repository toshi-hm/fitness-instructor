import { expect, test } from "bun:test";

import { HOW_TO } from "./howto.ts";
import { MUSCLES, musclesFromGroups, musclesFromTarget, worksMuscle } from "./muscles.ts";

test("全種目の target のすべての語が、必ず1つ以上の部位に対応する", () => {
  const unmapped = HOW_TO.flatMap((h) =>
    h.target
      .split("・")
      .map((token) => token.trim())
      .filter((token) => Object.keys(musclesFromTarget(token)).length === 0)
      .map((token) => `${h.name}: ${token}`),
  );
  expect(unmapped).toEqual([]);
});

test("力こぶと手首・前腕は別の部位として塗られる", () => {
  expect(musclesFromTarget("力こぶ")).toEqual({ armsFront: 3 });
  expect(musclesFromTarget("手首・前腕")).toEqual({ forearms: 3 });
});

test("心肺・全身は全体を淡く塗り、ほかの部位があればそちらを濃く塗る", () => {
  const cardio = musclesFromTarget("全身・心肺");
  expect(Object.keys(cardio)).toHaveLength(MUSCLES.length);
  expect(Object.values(cardio).every((v) => v === 1)).toBe(true);

  const mixed = musclesFromTarget("お尻・太もも・心肺");
  expect(mixed.glutes).toBe(3);
  expect(mixed.quads).toBe(3);
  expect(mixed.hamstrings).toBe(3);
  expect(mixed.chest).toBe(1);
});

test("どの部位で絞っても1種目以上あり、全身・心肺だけの種目は当たらない", () => {
  const empty = MUSCLES.filter((m) => !HOW_TO.some((h) => worksMuscle(h.target, m)));
  expect(empty).toEqual([]);
  expect(MUSCLES.filter((m) => worksMuscle("全身・心肺", m))).toEqual([]);
  expect(MUSCLES.filter((m) => worksMuscle("お尻・心肺", m))).toEqual(["glutes"]);
});

test("グループごとのセット数から3段階の濃さに変換し、0セットは塗らない", () => {
  const levels = musclesFromGroups([
    { group: "下半身", sets: 9 },
    { group: "胸・肩・腕", sets: 5 },
    { group: "背中", sets: 2 },
    { group: "お腹", sets: 0 },
    { group: "有酸素・ストレッチ", sets: 10 },
    { group: "その他", sets: 4 },
  ]);
  expect(levels.quads).toBe(3);
  expect(levels.glutes).toBe(3);
  expect(levels.chest).toBe(2);
  expect(levels.shoulders).toBe(2);
  expect(levels.upperBack).toBe(1);
  expect(levels.lowerBack).toBe(1);
  expect(levels.neck).toBeUndefined();
  expect(levels.abs).toBeUndefined();
  expect(levels.obliques).toBeUndefined();
});

test("すべて0セットのときはどの部位も塗らない", () => {
  expect(
    musclesFromGroups([
      { group: "下半身", sets: 0 },
      { group: "胸・肩・腕", sets: 0 },
      { group: "背中", sets: 0 },
      { group: "お腹", sets: 0 },
    ]),
  ).toEqual({});
});

import { expect, test } from "bun:test";

import { HOW_TO } from "./howto.ts";
import { selectWarmup, WARMUP_BY_GROUP } from "./warmup.ts";

test("準備運動: 候補がすべて howto にあり、器具が要らない", () => {
  const byName = new Map(HOW_TO.map((h) => [h.name, h]));
  for (const names of Object.values(WARMUP_BY_GROUP)) {
    for (const name of names) {
      const howTo = byName.get(name);
      expect(howTo).toBeDefined();
      expect(howTo?.gear).toBeFalsy();
    }
  }
});

test("準備運動: 部位が1つのときはその部位の候補を返す", () => {
  expect(selectWarmup([{ name: "スクワット", sets: 3 }]).map((s) => s.howTo.name)).toEqual([
    "その場足踏み",
    "ヒップリフト",
    "ステップジャック",
  ]);
  expect(selectWarmup([{ name: "腕立て伏せ", sets: 3 }]).map((s) => s.howTo.name)).toEqual([
    "腕回し",
    "インチワーム",
    "猫と牛のポーズ",
  ]);
  expect(selectWarmup([{ name: "プランク", sets: 3 }]).map((s) => s.howTo.name)).toEqual([
    "猫と牛のポーズ",
    "バードドッグ",
    "その場足踏み",
  ]);
});

test("準備運動: 複数部位はセット数が多い部位を先にし、重複せず最大3種目", () => {
  const result = selectWarmup([
    { name: "腕立て伏せ", sets: 2 },
    { name: "スクワット", sets: 3 },
    { name: "ランジ", sets: 2 },
  ]);
  expect(result.map((s) => s.howTo.name)).toEqual(["その場足踏み", "腕回し", "ヒップリフト"]);
  expect(new Set(result.map((s) => s.howTo.name)).size).toBe(result.length);
  expect(result.length).toBeLessThanOrEqual(3);
});

test("準備運動: これから行う種目そのものは案内に入れない", () => {
  expect(
    selectWarmup([
      { name: "スクワット", sets: 3 },
      { name: "ヒップリフト", sets: 2 },
    ]).map((s) => s.howTo.name),
  ).toEqual(["その場足踏み", "ステップジャック"]);

  // 別名でも除外する
  expect(
    selectWarmup([
      { name: "スクワット", sets: 3 },
      { name: "グルートブリッジ", sets: 2 },
    ]).map((s) => s.howTo.name),
  ).toEqual(["その場足踏み", "ステップジャック"]);
});

test("準備運動: 有酸素だけの運動では準備運動を返し、ストレッチだけ・知らない種目・空では出さない", () => {
  expect(selectWarmup([{ name: "ランニング", sets: 1 }]).map((s) => s.howTo.name)).toEqual([
    "その場足踏み",
    "ステップジャック",
    "腕回し",
  ]);
  expect(
    selectWarmup([
      { name: "太もも裏のストレッチ", sets: 2 },
      { name: "猫と牛のポーズ", sets: 1 },
    ]),
  ).toEqual([]);
  expect(selectWarmup([{ name: "水泳", sets: 1 }])).toEqual([]);
  expect(selectWarmup([])).toEqual([]);
});

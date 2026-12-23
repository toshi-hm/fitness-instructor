import { expect, test } from "bun:test";

import { COOLDOWN_BY_GROUP, isStretch, selectCooldown, STRETCH_NAMES } from "./cooldown.ts";
import { HOW_TO } from "./howto.ts";

test("クールダウン: 対応づけた種目名がすべて howto にあり、ストレッチである", () => {
  const byName = new Map(HOW_TO.map((h) => [h.name, h]));
  for (const names of Object.values(COOLDOWN_BY_GROUP)) {
    for (const name of names) {
      const howTo = byName.get(name);
      expect(howTo).toBeDefined();
      expect(howTo?.group).toBe("有酸素・ストレッチ");
      expect(STRETCH_NAMES.has(name)).toBe(true);
    }
  }
});

test("クールダウン: 部位が1つのときはその部位のストレッチを返す", () => {
  expect(selectCooldown([{ name: "スクワット", sets: 3 }]).map((s) => s.howTo.name)).toEqual([
    "太もも裏のストレッチ",
    "太もも前のストレッチ",
    "お尻のストレッチ",
  ]);
  expect(selectCooldown([{ name: "腕立て伏せ", sets: 3 }]).map((s) => s.howTo.name)).toEqual([
    "肩と胸のストレッチ",
    "チャイルドポーズ",
  ]);
});

test("クールダウン: 複数部位は多く行った部位を先にし、重複せず最大3種目", () => {
  const result = selectCooldown([
    { name: "腕立て伏せ", sets: 2 },
    { name: "スクワット", sets: 3 },
    { name: "ランジ", sets: 2 },
  ]);
  expect(result.map((s) => s.howTo.name)).toEqual([
    "太もも裏のストレッチ",
    "肩と胸のストレッチ",
    "太もも前のストレッチ",
  ]);
  expect(new Set(result.map((s) => s.howTo.name)).size).toBe(result.length);
  expect(result.length).toBeLessThanOrEqual(3);

  // 胸・肩・腕 と 背中 はどちらもチャイルドポーズを含むが重複しない
  const shared = selectCooldown([
    { name: "腕立て伏せ", sets: 3 },
    { name: "懸垂", sets: 2 },
  ]);
  expect(shared.map((s) => s.howTo.name)).toEqual([
    "肩と胸のストレッチ",
    "猫と牛のポーズ",
    "チャイルドポーズ",
  ]);
});

test("クールダウン: ストレッチだけ・知らない種目名・空のときは出さない", () => {
  expect(
    selectCooldown([
      { name: "太もも裏のストレッチ", sets: 2 },
      { name: "猫と牛のポーズ", sets: 1 },
    ]),
  ).toEqual([]);
  expect(selectCooldown([{ name: "水泳", sets: 1 }])).toEqual([]);
  expect(selectCooldown([])).toEqual([]);
});

test("isStretch: ストレッチと別名だけを true にし、筋トレ・知らない種目・近いだけの名前は false", () => {
  expect(isStretch("太もも裏のストレッチ")).toBe(true);
  expect(isStretch("猫と牛のポーズ")).toBe(true);
  expect(isStretch("首のストレッチ")).toBe(true);
  expect(isStretch("体側のストレッチ")).toBe(true);
  expect(isStretch("手首のストレッチ")).toBe(true);
  expect(isStretch("寝たまま体ひねり")).toBe(true);
  expect(isStretch("ひざ抱えのポーズ")).toBe(true);
  expect(isStretch("長座前屈")).toBe(true);
  expect(isStretch("キャットカウ")).toBe(true);
  expect(isStretch("スクワット")).toBe(false);
  expect(isStretch("プランク")).toBe(false);
  expect(isStretch("水泳")).toBe(false);
  expect(isStretch("")).toBe(false);
  expect(isStretch("重い太もも裏のストレッチ")).toBe(false);
  expect(isStretch("猫と牛のポーズ風")).toBe(false);
});

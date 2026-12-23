import { expect, test } from "bun:test";

import { draw } from "./figure.ts";
import { findHowTo, HOW_TO, searchHowTo, toReading } from "./howto.ts";

test("やり方: 別の呼び方と、名前に含まれる近い種目で見つかる", () => {
  const find = (name: string) => {
    const found = findHowTo(name);
    return found && [found.howTo.name, found.exact];
  };
  expect(find("ひざつき腕立て伏せ")).toEqual(["膝つき腕立て伏せ", true]);
  expect(find("スクワット（自重）")).toEqual(["スクワット", true]);
  expect(find("ブルガリアンスクワット")).toEqual(["ブルガリアンスクワット", true]);
  expect(find("ジャンプスクワット")).toEqual(["スクワット", false]);
  expect(find("水泳")).toBeNull();
});

test("やり方の検索: ひらがなとカタカナを区別しない", () => {
  const names = (word: string) => searchHowTo(word).map((h) => h.name);
  expect(names("すくわっと")).toEqual(["スクワット", "ブルガリアンスクワット"]);
  expect(names("ぷらんく")).toEqual(["プランク", "サイドプランク"]);
  expect(names("ﾌﾟﾗﾝｸ")).toEqual(names("プランク"));
  expect(names("フクラハギ")).toEqual(["カーフレイズ"]);
  expect(names("ヒザつき")).toEqual(["膝つき腕立て伏せ"]);
  expect(names("すいえい")).toEqual([]);
  expect(names("（スクワット）")).toEqual(names("スクワット"));
  expect(names("・")).toEqual([]);
  expect(names("お腹・体幹")).toEqual(["プランク", "デッドバグ"]);
  expect(names("だんべる せなか")).toEqual(["ダンベルローイング"]);
});

test("やり方の検索: 漢字の読みでも見つかる", () => {
  const names = (word: string) => searchHowTo(word).map((h) => h.name);
  expect(names("けんすい")).toEqual(["懸垂"]);
  expect(names("うでたて")).toEqual(["腕立て伏せ", "膝つき腕立て伏せ"]);
  expect(names("うで立て")).toEqual(names("腕立て"));
  expect(names("ひざつき")).toEqual(["膝つき腕立て伏せ"]);
  expect(names("ケンスイ")).toEqual(["懸垂"]);
  expect(names("せなか")).toEqual(names("背中"));
  expect(names("かた")).not.toContain("プランク");
  expect(names("腹")).toContain("クランチ");
});

test("やり方の検索: 種目名と部位の漢字に、すべて読みがある", () => {
  const texts = HOW_TO.flatMap((h) => [h.name, h.target, ...(h.aliases ?? [])]);
  expect(texts.filter((text) => /\p{Script=Han}/u.test(toReading(text)))).toEqual([]);
});

test("やり方の図: 枠に収まり、動く前後で線の数がそろう", () => {
  for (const { name, poses } of HOW_TO) {
    const shapes = poses.flatMap((pose) => (pose ? [draw(pose)] : []));
    for (const { head, front, back } of shapes) {
      const points = [head, ...front.flat(), ...back.flat()];
      const outside = points.filter(([x, y]) => x < 4 || x > 116 || y < 4 || y > 96);
      expect({ name, outside }).toEqual({ name, outside: [] });
    }
    expect({ name, lines: new Set(shapes.map((s) => s.back.length)).size }).toEqual({
      name,
      lines: 1,
    });
  }
});

test("やり方: Muse のガイドに、すべての種目名が載っている", async () => {
  const guide = await Bun.file(`${import.meta.dir}/../public/muse-guide.md`).text();
  expect(HOW_TO.filter((h) => !guide.includes(h.name)).map((h) => h.name)).toEqual([]);
});

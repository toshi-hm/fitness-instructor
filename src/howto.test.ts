import { expect, test } from "bun:test";

import { animate, directionOf, draw, figureLines, figureScale, lift, rotate } from "./figure.ts";
import { findHowTo, HOW_TO, searchHowTo, toReading } from "./howto.ts";

test("やり方: 別の呼び方と、名前に含まれる近い種目で見つかる", () => {
  const find = (name: string) => {
    const found = findHowTo(name);
    return found && [found.howTo.name, found.exact];
  };
  expect(find("ひざつき腕立て伏せ")).toEqual(["膝つき腕立て伏せ", true]);
  expect(find("スクワット（自重）")).toEqual(["スクワット", true]);
  expect(find("ブルガリアンスクワット")).toEqual(["ブルガリアンスクワット", true]);
  expect(find("ブルガリアンスプリットスクワット")).toEqual(["ブルガリアンスクワット", true]);
  expect(find("スプリットスクワット")).toEqual(["スプリットスクワット", true]);
  expect(find("片足ヒップリフト")).toEqual(["片足ヒップリフト", true]);
  expect(find("カーフレイズ")).toEqual(["カーフレイズ", true]);
  expect(find("片足カーフレイズ")).toEqual(["片足カーフレイズ", true]);
  expect(find("ルーマニアンデッドリフト")).toEqual(["ルーマニアンデッドリフト", true]);
  expect(find("片足デッドリフト")).toEqual(["片足デッドリフト", true]);
  expect(find("もも上げ")).toEqual(["もも上げ", true]);
  expect(find("座ったままもも上げ")).toEqual(["座ったままもも上げ", true]);
  expect(find("椅子からの立ち上がり")).toEqual(["椅子からの立ち上がり", true]);
  expect(find("その場足踏み")).toEqual(["その場足踏み", true]);
  expect(find("ピストルスクワット")).toEqual(["スクワット", false]);
  expect(find("水泳")).toBeNull();
});

test("やり方の検索: ひらがなとカタカナを区別しない", () => {
  const names = (word: string) => searchHowTo(word).map((h) => h.name);
  expect(names("すくわっと")).toEqual([
    "スクワット",
    "ブルガリアンスクワット",
    "ワイドスクワット",
    "ジャンプスクワット",
    "スプリットスクワット",
  ]);
  expect(names("ぷらんく")).toEqual([
    "プランクショルダータップ",
    "リバースプランク",
    "プランク",
    "サイドプランク",
    "サイドプランクヒップアップ",
    "プランクジャック",
    "ベアプランク",
  ]);
  expect(names("ﾌﾟﾗﾝｸ")).toEqual(names("プランク"));
  expect(names("フクラハギ")).toEqual([
    "カーフレイズ",
    "ジャンプスクワット",
    "片足カーフレイズ",
    "ふくらはぎのストレッチ",
  ]);
  expect(names("ヒザつき")).toEqual(["膝つき腕立て伏せ"]);
  expect(names("すいえい")).toEqual([]);
  expect(names("（スクワット）")).toEqual(names("スクワット"));
  expect(names("・")).toEqual([]);
  expect(names("お腹・体幹")).toEqual([
    "プランク",
    "デッドバグ",
    "ホローホールド",
    "プランクジャック",
    "Vシット",
    "ベアプランク",
  ]);
  expect(names("だんべる せなか")).toEqual(["ダンベルローイング"]);
});

test("やり方の検索: 漢字の読みでも見つかる", () => {
  const names = (word: string) => searchHowTo(word).map((h) => h.name);
  expect(names("けんすい")).toEqual(["懸垂"]);
  expect(names("うでたて")).toEqual([
    "腕立て伏せ",
    "膝つき腕立て伏せ",
    "インクラインプッシュアップ",
    "壁腕立て伏せ",
  ]);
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

const near = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test("やり方の図: 動きの途中も枠に収まり、手足の長さが変わらず、急に飛ばない", () => {
  for (const howTo of HOW_TO) {
    const { name } = howTo;
    const { frames } = animate(howTo);
    const lines = frames.map(({ head, body, near, back }) => [[head], body, ...near, ...back]);
    const outside = lines
      .flat(2)
      .filter(([x, y]) => x < 4 || x > 116 || y < 4 || y > 96)
      .map((p) => p.map(Math.round));
    expect({ name, outside }).toEqual({ name, outside: [] });
    for (const [i, frame] of frames.entries()) {
      for (const [root, joint] of [...frame.near, ...frame.back]) {
        const length = root && joint ? near(root, joint) : 0;
        expect([13, 19]).toContain(Math.round(length * 100) / 100);
      }
      const next = lines[(i + 1) % lines.length]?.flat() ?? [];
      const jump = Math.max(...(lines[i]?.flat() ?? []).map((p, j) => near(p, next[j] ?? p)));
      expect({ name, jump: jump > 12 ? jump : 0 }).toEqual({ name, jump: 0 });
    }
  }
});

test("やり方の図: 左右を入れ替える種目は、両側の手足が同じだけ動く", () => {
  const { frames } = animate({
    poses: [
      { hip: [50, 71], torso: -13, leg: [90, 178], arm: [90, 90] },
      {
        hip: [50, 71],
        torso: -13,
        leg: [90, 178],
        leg2: [184, 180],
        arm: [-14, -10],
        arm2: [90, 90],
      },
    ],
    alternate: true,
  });
  const range = (side: "near" | "back", part: number) => {
    const ys = frames.map((f) => f[side][part]?.[2]?.[1] ?? 0);
    return Math.max(...ys) - Math.min(...ys);
  };
  for (const part of [0, 1]) {
    expect(range("near", part)).toBeGreaterThan(5);
    expect(range("near", part)).toBeCloseTo(range("back", part));
  }
});

test("やり方の回転: 全種目の途中の姿勢も、どの向きでも枠内で長さを保つ", () => {
  for (const howTo of HOW_TO) {
    const motion = animate(howTo);
    const frames = motion.frames.flatMap((frame, i) => [
      frame,
      motion.at((i + 0.5) / motion.frames.length),
    ]);
    const lines = frames.map((frame) => figureLines(frame, howTo));
    const overhead = howTo.floor === false;
    const scale = figureScale(
      motion.frames.map((frame) => figureLines(frame, howTo)),
      overhead,
    );
    let outside = 0;
    let lengthError = 0;
    let wrapError = 0;
    for (const [i, shape] of frames.entries()) {
      const body = lift(shape, howTo.front);
      for (const points of [...body.near, ...body.back]) {
        const expected = points.length === 4 ? [19, 19, 6] : [13, 13];
        for (let j = 1; j < points.length; j++) {
          const length = Math.hypot(...points[j]!.map((v, k) => v - points[j - 1]![k]!));
          lengthError = Math.max(lengthError, Math.abs(length - expected[j - 1]!));
        }
      }
      for (const degrees of [0, 45, 90, 135, 180, 225, 270, 315, 360, -90]) {
        for (const { points, width } of lines[i]!) {
          for (const point of points) {
            const turned = rotate(point, degrees, overhead);
            const [x, y] = [60 + (turned[0] - 60) * scale, 50 + (turned[1] - 50) * scale];
            if (
              !turned.every(Number.isFinite) ||
              x - width / 2 < 0 ||
              x + width / 2 > 120 ||
              y - width / 2 < 0 ||
              y + width / 2 > 100
            )
              outside++;
            if (degrees === 360)
              wrapError = Math.max(
                wrapError,
                ...turned.map((v, k) => Math.abs(v - rotate(point, 0, overhead)[k]!)),
              );
          }
          for (let j = 1; j < points.length; j++) {
            const [a, b] = [
              rotate(points[j - 1]!, degrees, overhead),
              rotate(points[j]!, degrees, overhead),
            ];
            const before = Math.hypot(...points[j]!.map((v, k) => v - points[j - 1]![k]!));
            const after = Math.hypot(...b.map((v, k) => v - a[k]!));
            lengthError = Math.max(lengthError, Math.abs(before - after));
          }
        }
      }
    }
    expect({ name: howTo.name, outside }).toEqual({ name: howTo.name, outside: 0 });
    expect(lengthError).toBeLessThan(0.000001);
    expect(wrapError).toBe(0);
  }
});

test("やり方の向き: 最初の視点と一周を読み上げ、真横でも正面の図に厚みがある", () => {
  expect(directionOf(0)).toBe("右側");
  expect(directionOf(0, true)).toBe("正面");
  expect(directionOf(45, true)).toBe("右ななめ前");
  expect(directionOf(360, true)).toBe(directionOf(0, true));
  expect(directionOf(-90, true)).toBe("左側");
  expect(directionOf(90, true, true)).toBe("真上・90度");
  for (const howTo of HOW_TO.filter((h) => h.front && h.floor !== false)) {
    const { near } = lift(draw(howTo.poses[0]!, true), true);
    const xs = near.flat().map((p) => rotate(p, 90)[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(4);
  }
});

test("やり方の図: 背中の曲がりは正で背中側、負で逆側へふくらむ", () => {
  const base = {
    hip: [50, 71] as [number, number],
    torso: 0,
    leg: [90, 180] as [number, number],
    arm: [90, 90] as [number, number],
  };
  const flat = draw(base).body[2]![1];
  const rounded = draw({ ...base, curve: 6 }).body[2]![1];
  const arched = draw({ ...base, curve: -6 }).body[2]![1];
  expect(rounded).toBeLessThan(flat);
  expect(arched).toBeGreaterThan(flat);
  expect(flat - rounded).toBeCloseTo(6);
  expect(arched - flat).toBeCloseTo(6);
});

test("やり方: 器具の要る種目と自重の種目が分かれている", () => {
  expect(HOW_TO.filter((h) => h.gear).map((h) => h.name)).toEqual([
    "ルーマニアンデッドリフト",
    "ベンチプレス",
    "ショルダープレス",
    "サイドレイズ",
    "アームカール",
    "ダンベルローイング",
    "ラットプルダウン",
    "懸垂",
  ]);
});

test("やり方: Muse のガイドに、すべての種目名が載っている", async () => {
  const guide = await Bun.file(`${import.meta.dir}/../public/muse-guide.md`).text();
  expect(HOW_TO.filter((h) => !guide.includes(h.name)).map((h) => h.name)).toEqual([]);
});

import { expect, test } from "bun:test";

import { add } from "./avatarPose.ts";
import { animate, directionOf, draw, lift, rotate } from "./figure.ts";
import { findHowTo, HOW_TO, type HowTo, searchHowTo, toReading } from "./howto.ts";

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

test("やり方の図: 動きの途中も、手足の長さが変わらず、急に飛ばない", () => {
  for (const howTo of HOW_TO) {
    const { name } = howTo;
    const { frames } = animate(howTo);
    const lines = frames.map(({ head, body, near, back }) => [[head], body, ...near, ...back]);
    for (const [i, frame] of frames.entries()) {
      for (const [root, joint] of [...frame.near, ...frame.back]) {
        const length = root && joint ? near(root, joint) : 0;
        expect([13, 19]).toContain(Math.round(length * 100) / 100);
      }
      const next = lines[(i + 1) % lines.length]?.flat() ?? [];
      const jump = Math.max(...(lines[i]?.flat() ?? []).map((p, j) => near(p, next[j] ?? p)));
      expect({ name, jump: jump > 14 ? jump : 0 }).toEqual({ name, jump: 0 });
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

test("やり方の向き: つま先が手前を向く視点を正面と呼び、左右も絵に合わせる", () => {
  for (const name of ["スクワット", "ワイドスクワット"]) {
    const howTo = findHowTo(name)!.howTo;
    const { near } = lift(draw(howTo.poses[0]!, howTo), howTo);
    const ankle = near[0]![2]!;
    // 正面の図は手前、横からの図は右を向く
    const toe = add(ankle, howTo.front ? [0, 0, -1] : [1, 0, 0]);
    for (const degrees of [0, 45, 90, 135, 180, 225, 270, 315, 360, -90]) {
      const a = rotate(ankle, degrees);
      const b = rotate(toe, degrees);
      const [x, z] = [b[0] - a[0], b[2] - a[2]];
      const expected =
        Math.abs(x) < 0.001
          ? z < 0
            ? "正面"
            : "後ろ"
          : Math.abs(z) < 0.001
            ? x > 0
              ? "右側"
              : "左側"
            : `${x > 0 ? "右" : "左"}ななめ${z < 0 ? "前" : "後ろ"}`;
      expect({ name, degrees, direction: directionOf(degrees, howTo.front) }).toEqual({
        name,
        degrees,
        direction: expected,
      });
    }
  }
  const squat = findHowTo("スクワット")!.howTo;
  const { head, body } = lift(draw(squat.poses[1]!), squat);
  expect(rotate(head, 90)[2]).toBeLessThan(rotate(body[0]!, 90)[2]);
  expect(directionOf(90)).toBe("正面");
});

test("座る図: 脚が前に出て、上体が後ろへ傾く", () => {
  const { howTo } = findHowTo("ロシアンツイスト")!;
  for (const frame of animate(howTo).frames) {
    const { head, body, near, back } = lift(frame, howTo);
    for (const [, knee, ankle] of [near[0]!, back[0]!]) {
      expect(knee![2]).toBeLessThan(-10);
      expect(ankle![2]).toBeLessThan(knee![2]);
    }
    expect(head[2]).toBeGreaterThan(body[2]![2] + 10);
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

/** 1 周を 0.05 秒ごとに見て、0.1 秒より長く動かない所の秒数を並べる */
const pausesOf = (howTo: HowTo) => {
  const { at, seconds } = animate(howTo);
  const count = Math.round(seconds / 0.05);
  // はじめの姿勢で止まる所が 2 つに分かれないように、動きの途中から見る
  const frames = Array.from({ length: count + 1 }, (_, i) => JSON.stringify(at(i / count - 0.02)));
  const runs = [0];
  for (const [i, frame] of frames.entries()) {
    if (i && frame === frames[i - 1]) runs[runs.length - 1]! += 0.05;
    else runs.push(0);
  }
  return runs.filter((run) => run > 0.1);
};

test("やり方の図: 手順で止める種目だけ、左右とも止まり、ほかは止まらずに動き続ける", () => {
  for (const howTo of HOW_TO.filter((h) => h.poses.length > 1)) {
    const { name, alternate, poses, steps } = howTo;
    const stops = poses.filter((pose) => pose.stop).length * (alternate ? 2 : 1);
    const pauses = pausesOf(howTo);
    expect({ name, pauses: pauses.length }).toEqual({ name, pauses: stops });
    for (const pause of pauses) expect(Math.abs(pause - 1.2)).toBeLessThan(0.11);
    // 手順に秒数で止めるとある種目は、止める姿勢を持つ
    if (/\d秒(止|保|キープ)/.test(steps.join("")))
      expect({ name, stops: stops > 0 }).toEqual({ name, stops: true });
  }
});

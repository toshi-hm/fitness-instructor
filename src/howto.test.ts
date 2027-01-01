import { expect, test } from "bun:test";

import {
  accentAt,
  animate,
  directionOf,
  draw,
  figureLines,
  figureScale,
  lift,
  rotate,
} from "./figure.ts";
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
      const body = lift(shape, howTo);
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

test("やり方の向き: つま先が手前を向く視点を正面と呼び、左右も絵に合わせる", () => {
  for (const name of ["スクワット", "ワイドスクワット"]) {
    const howTo = findHowTo(name)!.howTo;
    const { near } = lift(draw(howTo.poses[0]!, howTo.front), howTo);
    const [, , ankle, toe] = near[0]!;
    if (howTo.front) expect(toe![2]).toBeLessThan(ankle![2]);
    for (const degrees of [0, 45, 90, 135, 180, 225, 270, 315, 360, -90]) {
      const a = rotate(ankle!, degrees);
      const b = rotate(toe!, degrees);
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

test("正面の図: ひざ・ひじ・つま先は手前に出て、真横にも厚みがある", () => {
  for (const howTo of HOW_TO.filter((h) => h.front && h.floor !== false)) {
    const { near, back } = lift(draw(howTo.poses[0]!, true), howTo);
    for (const points of [...near, ...back]) {
      expect(points[1]![2]).toBeLessThan(points[0]![2]);
      expect(points[2]![2]).toBeLessThan(points[0]![2]);
      if (points[3]) expect(points[3][2]).toBeLessThan(points[2]![2]);
    }
    const xs = near.flat().map((p) => rotate(p, 90)[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(4);
  }
});

test("顔の印: 首に垂直な前側に付き、後ろからは頭の奥に隠れる", () => {
  for (const howTo of HOW_TO) {
    const { frames } = animate(howTo);
    if (howTo.floor === false) {
      for (const frame of frames)
        expect(
          figureLines(frame, howTo).some((line) => line.width === 4 && line.color === "ink"),
        ).toBe(false);
      continue;
    }
    const noses = frames.map((frame) => lift(frame, howTo).nose);
    for (const [i, nose] of noses.entries()) {
      const next = noses[(i + 1) % noses.length]!;
      expect(Math.hypot(...nose.map((v, k) => v - next[k]!))).toBeLessThan(12);
    }
    for (const pose of howTo.poses) {
      const shape = draw(pose, howTo.front);
      const { head, nose } = lift(shape, howTo);
      const neckAngle = ((pose.neck ?? pose.torso) * Math.PI) / 180;
      const offset = nose.map((v, i) => v - head[i]!);
      expect(Math.hypot(...offset)).toBeCloseTo(7);
      // 座る図の首は、画面の奥へも傾く
      if (!howTo.seated)
        expect(offset[0]! * Math.cos(neckAngle) + offset[1]! * Math.sin(neckAngle)).toBeCloseTo(0);
      // 仰向けは上、うつ伏せは下、横向き寝は手前
      const lying = howTo.steps[0]!.match(/仰向け|うつ伏せ|横向き/)?.[0];
      if (lying === "仰向け")
        expect({ name: howTo.name, up: offset[1]! < 0 }).toEqual({ name: howTo.name, up: true });
      if (lying === "うつ伏せ")
        expect({ name: howTo.name, down: offset[1]! > 0 }).toEqual({
          name: howTo.name,
          down: true,
        });
      if (lying === "横向き")
        expect({ name: howTo.name, z: offset[2] }).toEqual({ name: howTo.name, z: -7 });
      const facing = (Math.atan2(offset[0]!, -offset[2]!) * 180) / Math.PI;
      expect(rotate(nose, facing)[2]).toBeLessThanOrEqual(rotate(head, facing)[2] + 0.000001);
      expect(rotate(nose, facing + 180)[2]).toBeGreaterThanOrEqual(
        rotate(head, facing + 180)[2] - 0.000001,
      );
    }
  }
  const bridgeMotion = findHowTo("ヒップリフト")!.howTo;
  const bridge = lift(draw(bridgeMotion.poses[0]!), bridgeMotion);
  expect(bridge.nose[1]).toBeLessThan(bridge.head[1]);
  const noseOf = (name: string) => {
    const { howTo } = findHowTo(name)!;
    const { head, nose } = lift(draw(howTo.poses[0]!), howTo);
    return [nose[0] - head[0], nose[1] - head[1]] as const;
  };
  expect(noseOf("リバースプランク")[1]).toBeLessThan(0);
  // 手で支えて頭を下げると、顔は足の側を向く
  expect(noseOf("パイクプッシュアップ")[0]).toBeLessThan(0);
  expect(directionOf(90, true, true)).toBe("真上・90度");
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

test("図の重なり: 床だけに印が付き、台は奥行きで並ぶ", () => {
  const { howTo } = findHowTo("インクラインプッシュアップ")!;
  const lines = figureLines(draw(howTo.poses[0]!), howTo).filter((l) => l.color === "line");
  expect(lines.map((l) => l.floor ?? false)).toEqual([
    true,
    true,
    true,
    true,
    false,
    false,
    false,
    false,
  ]);
});

test("図の色: 体と手前は accent、奥だけ連続的に sub になる", () => {
  expect(accentAt(-7)).toBe(100);
  expect(accentAt(0)).toBe(100);
  expect(accentAt(2)).toBe(50);
  expect(accentAt(4)).toBe(0);
  expect(accentAt(7)).toBe(0);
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

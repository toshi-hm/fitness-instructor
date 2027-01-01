import { expect, test } from "bun:test";

import { parse } from "./avatarModel.ts";
import { ASPECT, FLOOR, type Scene, skinPoint, stage } from "./avatarPose.ts";
import type { Point3 } from "./figure.ts";
import { findHowTo, HOW_TO } from "./howto.ts";

const packed = await Bun.file(`${import.meta.dir}/avatar.bin`).bytes();
const { rig } = parse(Bun.gunzipSync(packed).buffer as ArrayBuffer);
const bone = (name: string) => rig.bones.findIndex((b) => b.name === name);
const at = (scene: Scene, name: string) => scene.poses[bone(name)]!.at;
const gap = (a: Point3, b: Point3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const skin = (scene: Scene) => rig.skin.map((point) => skinPoint(point, scene.poses, rig));
const sceneOf = (name: string, index = 0) => stage(findHowTo(name)!.howTo, rig).still(index);

// 種目ごとに分け、遅い環境でも制限時間に収める
const limbs = ["Left", "Right"].flatMap((side) =>
  [
    ["Arm", "ForeArm"],
    ["ForeArm", "Hand"],
    ["UpLeg", "Leg"],
    ["Leg", "Foot"],
  ].map(([a, b]) => [bone(side + a), bone(side + b)] as const),
);
test.each(HOW_TO.map((howTo) => [howTo.name, howTo] as const))(
  "人体: %s の途中でも、骨の長さが変わらず、関節がつながり、急に飛ばない",
  (_, howTo) => {
    const jumps: object[] = [];
    let lengthError = 0;
    const set = stage(howTo, rig);
    // 画面と同じ、1 秒に 60 コマで見る
    const count = Math.round(set.seconds * 60);
    const scenes = Array.from({ length: count }, (_, i) => set.at(i / count));
    for (const [i, { poses }] of scenes.entries()) {
      for (const [a, b] of limbs)
        lengthError = Math.max(
          lengthError,
          Math.abs(gap(poses[a]!.at, poses[b]!.at) - gap(rig.bones[a]!.at, rig.bones[b]!.at)),
        );
      for (const { turn } of poses)
        for (const column of turn)
          lengthError = Math.max(lengthError, Math.abs(Math.hypot(...column) - 1));
      const next = scenes[(i + 1) % count]!.poses;
      let jump = 0;
      let flip = 0;
      for (const [k, { at, turn }] of poses.entries()) {
        jump = Math.max(jump, gap(at, next[k]!.at));
        for (const [c, column] of turn.entries())
          flip = Math.max(flip, gap(column, next[k]!.turn[c]!));
      }
      if (jump > 6 || flip > 1) jumps.push({ i, jump, flip });
    }
    expect(jumps).toEqual([]);
    // NaN も、ここで落とす
    expect(lengthError).toBeLessThan(0.001);
  },
);

test("人体: 床に沈まず、どの向きから見ても枠に収まる", () => {
  for (const howTo of HOW_TO) {
    const { name } = howTo;
    const { at: sceneAt, view } = stage(howTo, rig);
    const pitch = (view.pitch * Math.PI) / 180;
    for (const t of [0, 0.1, 0.25, 0.4, 0.5, 0.75]) {
      const points = skin(sceneAt(t));
      const low = Math.max(...points.map((p) => p[1]));
      expect({ name, t, sunk: low > FLOOR + 0.01 }).toEqual({ name, t, sunk: false });
      let widest = 0;
      for (const [x, y, z] of points) {
        const radius = Math.hypot(x - view.center[0], z - view.center[2]);
        const tall = Math.abs(y - view.center[1]) * Math.cos(pitch) + radius * Math.sin(pitch);
        widest = Math.max(widest, radius, tall * ASPECT);
      }
      expect({ name, t, outside: widest > view.width / 2 }).toEqual({ name, t, outside: false });
    }
  }
});

test("人体の向き: 仰向けは顔が上、うつ伏せは下、横向き寝は手前を向く", () => {
  for (const howTo of HOW_TO) {
    const lying = howTo.steps[0]!.match(/仰向け|うつ伏せ|横向き/)?.[0];
    if (!lying) continue;
    const chest = stage(howTo, rig).still(0).poses[bone("Spine2")]!.turn;
    // 素材は z の負が正面
    const facing = chest[2].map((v) => -v);
    const direction = { 仰向け: -facing[1]!, うつ伏せ: facing[1]!, 横向き: -facing[2]! }[lying]!;
    expect({ name: howTo.name, ok: direction > 0.7 }).toEqual({ name: howTo.name, ok: true });
  }
});

test("人体の左右: 右を向いて立つと、手前が右手になる", () => {
  const stand = sceneOf("スクワット");
  expect(at(stand, "RightHand")[2]).toBeLessThan(at(stand, "LeftHand")[2]);
  const front = sceneOf("ワイドスクワット");
  expect(at(front, "RightFoot")[0]).toBeLessThan(at(front, "LeftFoot")[0]);
});

test("人体の手足: 腕立て伏せは手とつま先が床に着き、懸垂は手の位置が変わらない", () => {
  for (const index of [0, 1]) {
    const scene = sceneOf("腕立て伏せ", index);
    for (const name of ["LeftHand", "RightHand", "LeftToeBase", "RightToeBase"])
      expect(FLOOR - at(scene, name)[1]).toBeLessThan(5);
  }
  const [low, high] = [sceneOf("懸垂", 0), sceneOf("懸垂", 1)];
  expect(gap(at(low, "LeftHand"), at(high, "LeftHand"))).toBeLessThan(1.5);
  expect(at(low, "Hips")[1] - at(high, "Hips")[1]).toBeGreaterThan(8);
  expect(low.props.map((p) => p.shape)).toEqual(["rod"]);
});

test.each(["サイドプランク", "サイドプランクヒップアップ"])(
  "人体の支え: %s は、ひじと足が床に着く",
  (name) => {
    const { at: sceneAt } = stage(findHowTo(name)!.howTo, rig);
    for (const t of [0, 0.25, 0.5, 0.75]) {
      const points = skin(sceneAt(t));
      // 図の人は手前を向き、左を下にしている
      for (const part of ["LeftForeArm", "LeftFoot"]) {
        const low = Math.max(
          ...rig.skin.flatMap(({ bones }, i) =>
            bones.some(([b, weight]) => b === bone(part) && weight > 0.5) ? [points[i]![1]] : [],
          ),
        );
        expect({ part, t, floating: FLOOR - low > 1.2 }).toEqual({ part, t, floating: false });
      }
    }
  },
);

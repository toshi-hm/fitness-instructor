import { expect, test } from "bun:test";

import { parse } from "./avatarModel.ts";
import { ASPECT, FLOOR, type Scene, skinPoint, stage } from "./avatarPose.ts";
import type { Point3 } from "./figure.ts";
import { findHowTo, HOW_TO } from "./howto.ts";

const packed = await Bun.file(`${import.meta.dir}/avatar.bin`).bytes();
const model = parse(Bun.gunzipSync(packed).buffer as ArrayBuffer);
const { rig } = model;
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
    // いちばん大きく回るコマの間を細かく分け、それでも残る差は、途切れとみなす
    const turned = (a: Scene, b: Scene) =>
      Math.max(
        ...a.poses.flatMap(({ turn }, k) => turn.map((c, n) => gap(c, b.poses[k]!.turn[n]!))),
      );
    const turns = scenes.map((scene, i) => turned(scene, scenes[(i + 1) % count]!));
    for (const [i] of [...turns.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)) {
      let [from, to] = [i / count, (i + 1) / count];
      for (let n = 0; n < 9; n++) {
        const half = (from + to) / 2;
        const middle = set.at(half);
        if (turned(set.at(from), middle) > turned(middle, set.at(to))) to = half;
        else from = half;
      }
      const left = turned(set.at(from), set.at(to));
      expect({ from, broken: left > 0.05 ? left : 0 }).toEqual({ from, broken: 0 });
    }
    // NaN も、ここで落とす
    expect(lengthError).toBeLessThan(0.001);
  },
);

const minus = (a: Point3, b: Point3): Point3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Point3, b: Point3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Point3): Point3 => [a[0] / gap(a, ZERO), a[1] / gap(a, ZERO), a[2] / gap(a, ZERO)];
const ZERO: Point3 = [0, 0, 0];
const degrees = (radians: number) => (radians * 180) / Math.PI;
/** 成人の関節が動く範囲。前・外・曲げる向きが正 */
const RANGE: Record<string, [number, number]> = {
  背中の曲げ: [-46, 80],
  首の傾き: [-46, 46],
  股関節の曲げ: [-31, 126],
  股関節の開き: [-36, 51],
  ひざの曲げ: [-6, 151],
  足首の曲げ: [-54, 30],
  足首のねじれ: [-16, 16],
  つま先の反り: [-1, 66],
  ひじの曲げ: [0, 146],
  手首の曲げ: [0, 86],
  // 腕を後ろへ引いた量から、その向きで引ける量を引いたもの
  肩の引きすぎ: [-9, 0.03],
};
const jointsOf = ({ poses }: Scene): [joint: string, value: number][] => {
  const pose = (name: string) => poses[bone(name)]!;
  /** 骨 name から見た、左・上・前の成分 */
  const from = (name: string, v: Point3) => {
    const [x, y, z] = pose(name).turn;
    return { left: dot(v, x), up: -dot(v, y), ahead: -dot(v, z) };
  };
  const axis = (name: string, k: 0 | 1 | 2, sign = 1) =>
    pose(name).turn[k].map((v) => v * sign) as Point3;
  const toward = (a: string, b: string) => unit(minus(pose(b).at, pose(a).at));
  const chest = from("Hips", axis("Spine2", 1, -1));
  const head = from("Spine2", axis("Head", 1, -1));
  return [
    ["背中の曲げ", degrees(Math.atan2(chest.ahead, chest.up))],
    ["首の傾き", degrees(Math.asin(head.left))],
    ...["Left", "Right"].flatMap((side): [string, number][] => {
      const out = side === "Left" ? 1 : -1;
      const thigh = from("Hips", toward(`${side}UpLeg`, `${side}Leg`));
      const shin = from(`${side}UpLeg`, axis(`${side}Leg`, 1));
      const foot = from(`${side}Leg`, axis(`${side}Foot`, 2, -1));
      const toes = from(`${side}Foot`, axis(`${side}ToeBase`, 2, -1));
      const upper = toward(`${side}Arm`, `${side}ForeArm`);
      const fore = toward(`${side}ForeArm`, `${side}Hand`);
      const arm = from("Spine2", upper);
      const hand = toward(`${side}Hand`, `${side}HandMiddle1`);
      return [
        ["股関節の曲げ", degrees(Math.atan2(thigh.ahead, -thigh.up))],
        ["股関節の開き", degrees(Math.asin(thigh.left * out))],
        ["ひざの曲げ", degrees(Math.atan2(-shin.ahead, -shin.up))],
        ["足首の曲げ", degrees(Math.atan2(foot.up, Math.hypot(foot.ahead, foot.left)))],
        ["足首のねじれ", degrees(Math.atan2(foot.left, foot.ahead))],
        ["つま先の反り", degrees(Math.atan2(toes.up, toes.ahead))],
        ["ひじの曲げ", degrees(Math.acos(Math.min(1, dot(upper, fore))))],
        ["手首の曲げ", degrees(Math.acos(Math.min(1, dot(fore, hand))))],
        // 腕を下ろしているほど、後ろへ引ける
        [
          "肩の引きすぎ",
          -arm.ahead - (0.4 + 1.2 * Math.max(0, -arm.up) + 0.2 * Math.abs(arm.left)),
        ],
      ];
    }),
  ];
};
test.each(HOW_TO.map((howTo) => [howTo.name, howTo] as const))(
  "人体の関節: %s の途中でも、人が曲げられる範囲に収まる",
  (_, howTo) => {
    const set = stage(howTo, rig);
    const count = Math.round(set.seconds * 12);
    const outside = Array.from({ length: count }, (_, i) =>
      jointsOf(set.at(i / count)).flatMap(([joint, value]) => {
        const [low, high] = RANGE[joint]!;
        return value >= low && value <= high ? [] : [`${i}/${count} ${joint} ${value.toFixed(2)}`];
      }),
    ).flat();
    expect(outside).toEqual([]);
  },
);

test.each([
  ["ブルガリアンスクワット", "RightFoot"],
  ["片足ヒップリフト", "LeftFoot"],
  ["スクワット", "LeftFoot"],
])("人体の足: %s は、体を支える足の裏が床に着く", (name, foot) => {
  for (const index of [0, 1]) {
    const scene = sceneOf(name, index);
    const sole = scene.poses[bone(foot)]!.turn[1];
    expect(sole[1]).toBeGreaterThan(0.95);
    expect(FLOOR - at(scene, foot)[1]).toBeLessThan(5);
  }
});

test("人体の手: 体を支える手と、床に置く手は、手のひらが床に着く", () => {
  const floats = new Float32Array(model.vertices);
  const bytes = new Uint8Array(model.vertices);
  /** 手の甲と手のひらの皮膚。指は含めない */
  const palmOf = (side: string) =>
    Array.from({ length: model.firstHair }, (_, i) => ({
      at: [floats[i * 8]!, floats[i * 8 + 1]!, floats[i * 8 + 2]!] as Point3,
      bones: [0, 1, 2, 3].map((n): [number, number] => [
        bytes[i * 32 + 24 + n]!,
        bytes[i * 32 + 28 + n]! / 255,
      ]),
    })).filter(({ bones }) =>
      bones.some(([b, weight]) => b === bone(`${side}Hand`) && weight > 0.5),
    );
  const palms = [palmOf("Left"), palmOf("Right")];
  // 種目と、手を床に着けている姿勢の番号
  const resting: Record<string, number[]> = {
    ヒップリフト: [0, 1],
    片足ヒップリフト: [0, 1],
    ドンキーキック: [0, 1],
    ファイヤーハイドラント: [0, 1],
    腕立て伏せ: [0, 1],
    膝つき腕立て伏せ: [0, 1],
    パイクプッシュアップ: [0, 1],
    ダイヤモンドプッシュアップ: [0, 1],
    プランクショルダータップ: [0],
    リバースプランク: [0],
    プランク: [0],
    プランクジャック: [0, 1],
    バードドッグ: [0],
    レッグレイズ: [0, 1],
    マウンテンクライマー: [0, 1],
    フラッターキック: [0, 1],
    リバースクランチ: [0, 1],
    ベアプランク: [0],
    お尻のストレッチ: [0],
    猫と牛のポーズ: [0, 1],
    チャイルドポーズ: [1],
    コブラのポーズ: [0, 1],
    バーピー: [1, 2],
    インチワーム: [1, 2],
    ひざ抱えのポーズ: [0],
  };
  const floating = Object.entries(resting).flatMap(([name, indexes]) =>
    indexes.flatMap((index) => {
      const { poses } = sceneOf(name, index);
      const gaps = palms.map(
        (palm) => FLOOR - Math.max(...palm.map((point) => skinPoint(point, poses, rig)[1])),
      );
      return Math.max(...gaps) < 1.3 ? [] : [`${name} ${index}: ${gaps.join(" ")}`];
    }),
  );
  expect(floating).toEqual([]);
});

/** 線分 pq が、三角形 abc を突き抜けるか */
const pierces = (p: Point3, q: Point3, [a, b, c]: Point3[]) => {
  const cross = (u: Point3, v: Point3): Point3 => [
    u[1] * v[2] - u[2] * v[1],
    u[2] * v[0] - u[0] * v[2],
    u[0] * v[1] - u[1] * v[0],
  ];
  const [line, e1, e2, from] = [minus(q, p), minus(b!, a!), minus(c!, a!), minus(p, a!)];
  const h = cross(line, e2);
  const det = dot(e1, h);
  if (Math.abs(det) < 1e-8) return false;
  const r = cross(from, e1);
  const [u, v, t] = [dot(from, h) / det, dot(line, r) / det, dot(e2, r) / det];
  return u >= 0 && v >= 0 && u + v <= 1 && t > 0 && t < 1;
};
test("人体の足: クラムシェルは、床の上でかかとをつけたまま、上のひざだけを開く", () => {
  const { at: sceneAt, still } = stage(findHowTo("クラムシェル")!.howTo, rig);
  // 足首の骨ではなく、描く足の表面で測る
  const floats = new Float32Array(model.vertices);
  const bytes = new Uint8Array(model.vertices);
  const footOf = (side: string) => {
    const [foot, toes] = [bone(`${side}Foot`), bone(`${side}ToeBase`)];
    const points = new Map<number, (typeof rig.skin)[number]>();
    for (let i = 0; i < model.firstHair; i++) {
      const bones = [0, 1, 2, 3].map((n): [number, number] => [
        bytes[i * 32 + 24 + n]!,
        bytes[i * 32 + 28 + n]! / 255,
      ]);
      if (bones.some(([b, weight]) => (b === foot || b === toes) && weight > 0.5))
        points.set(i, { at: [floats[i * 8]!, floats[i * 8 + 1]!, floats[i * 8 + 2]!], bones });
    }
    const heel = [...points.keys()].filter((i) => points.get(i)!.at[2] > rig.bones[foot]!.at[2]);
    const faces: number[][] = [];
    for (let i = 0; i < model.body; i += 3) {
      const face = [...model.indices.slice(i, i + 3)];
      if (face.every((k) => points.has(k))) faces.push(face);
    }
    return { points, heel, faces };
  };
  const feet = [footOf("Left"), footOf("Right")];
  // 開いて戻るだけなので、前半を見る
  for (let t = 0; t <= 0.5; t += 0.02) {
    const { poses } = sceneAt(t);
    const [lower, upper] = feet.map(({ points, heel, faces }) => {
      const moved = new Map([...points].map(([i, point]) => [i, skinPoint(point, poses, rig)]));
      return {
        heel: heel.map((i) => moved.get(i)!),
        faces: faces.map((face) => {
          const corners = face.map((i) => moved.get(i)!);
          const side = (k: 0 | 1 | 2) => corners.map((p) => p[k]);
          return {
            corners,
            low: ([0, 1, 2] as const).map((k) => Math.min(...side(k))),
            high: ([0, 1, 2] as const).map((k) => Math.max(...side(k))),
          };
        }),
      };
    });
    const nearest = Math.min(...lower!.heel.flatMap((p) => upper!.heel.map((q) => gap(p, q))));
    expect(nearest).toBeLessThan(0.75);
    // 下の足は床に置いたまま
    expect(FLOOR - Math.max(...lower!.heel.map((p) => p[1]))).toBeLessThan(2.5);
    const crossing = lower!.faces.some((a) =>
      upper!.faces.some(
        (b) =>
          [0, 1, 2].every((k) => a.low[k]! <= b.high[k]! && b.low[k]! <= a.high[k]!) &&
          [0, 1, 2].some(
            (k) =>
              pierces(a.corners[k]!, a.corners[(k + 1) % 3]!, b.corners) ||
              pierces(b.corners[k]!, b.corners[(k + 1) % 3]!, a.corners),
          ),
      ),
    );
    expect({ t, crossing }).toEqual({ t, crossing: false });
  }
  const knees = (scene: Scene) => gap(at(scene, "LeftLeg"), at(scene, "RightLeg"));
  expect(knees(still(1)) - knees(still(0))).toBeGreaterThan(6);
}, 20_000);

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

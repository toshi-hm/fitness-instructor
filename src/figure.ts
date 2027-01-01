/** やり方の図。棒人間を、関節の角度か手足の着く位置で表す */
type Point = [x: number, y: number];
/** 付け根側と先側の角度（0 = 右、90 = 下）か、先端の位置と曲がる向き */
type Limb = [upper: number, lower: number] | { to: Point; bend: 1 | -1 };

/** leg2・arm2・toe2 は反対側。省くと、横からの図では同じ動き、正面からの図では左右対称になる */
export interface Pose {
  hip: Point;
  /** 腰から首への角度。-90 で直立 */
  torso: number;
  /** 首から頭への角度。省くと背中の延長 */
  neck?: number;
  /** 背中のふくらみ。正なら背中側（四つんばいでは上）、負なら逆 */
  curve?: number;
  leg: Limb;
  leg2?: Limb;
  arm: Limb;
  arm2?: Limb;
  /** 足首からつま先への角度 */
  toe?: number;
  toe2?: number;
}

export interface Motion {
  /** 順に動き、最後からはじめに戻る。1 つだけなら止まる種目 */
  poses: Pose[];
  /** 続けて、左右を入れ替えた動きも見せる */
  alternate?: boolean;
  /** 正面から見た図 */
  front?: boolean;
  /** 床の線を描かない（真上から見た図など） */
  floor?: false;
  /** 横からの図で、顔が上（仰向け）か手前（横向き寝）を向く。省くと、立つと右・うつ伏せで下 */
  face?: "up" | "side";
  /** 正面からの図で、床に座って上体を後ろへ倒す */
  seated?: true;
}

const TORSO = 27;
const LEG = 19;
const ARM = 13;
/** 横からの図で、奥の手足をずらす量。重なって 1 本に見えるのを防ぐ */
const DEPTH: Point = [4, -2];
const CENTER = 60;
/** 1 つの姿勢から次までのコマ数と時間 */
const STEPS = 16;
const SECONDS = 1.6;

const add = ([x, y]: Point, [dx, dy]: Point): Point => [x + dx, y + dy];
const move = (from: Point, degrees: number, length: number): Point => {
  const a = (degrees * Math.PI) / 180;
  return add(from, [Math.cos(a) * length, Math.sin(a) * length]);
};
const angle = (from: Point, to: Point) =>
  (Math.atan2(to[1] - from[1], to[0] - from[0]) * 180) / Math.PI;

/** 付け根・ひざかひじ・先端 */
const limb = (root: Point, part: Limb, length: number): [Point, Point, Point] => {
  if (Array.isArray(part)) {
    const joint = move(root, part[0], length);
    return [root, joint, move(joint, part[1], length)];
  }
  const reach = Math.min(Math.hypot(part.to[0] - root[0], part.to[1] - root[1]), length * 2);
  const toward = angle(root, part.to);
  const bend = (Math.acos(reach / (length * 2)) * 180) / Math.PI;
  return [root, move(root, toward + part.bend * bend, length), move(root, toward, reach)];
};

const mirror = (part: Limb, axis: number): Limb =>
  Array.isArray(part)
    ? [180 - part[0], 180 - part[1]]
    : { to: [axis * 2 - part.to[0], part.to[1]], bend: part.bend === 1 ? -1 : 1 };

/** 省いた側を補う */
const complete = (pose: Pose, front = false): Required<Pose> => {
  const other = (part: Limb) => (front ? mirror(part, pose.hip[0]) : part);
  const toe = pose.toe ?? (front ? 60 : 10);
  return {
    ...pose,
    curve: pose.curve ?? 0,
    neck: pose.neck ?? pose.torso,
    leg2: pose.leg2 ?? other(pose.leg),
    arm2: pose.arm2 ?? other(pose.arm),
    toe,
    toe2: pose.toe2 ?? (front ? 180 - toe : toe),
  };
};

const swap = (p: Required<Pose>, front = false): Required<Pose> => {
  const other = (part: Limb) => (front ? mirror(part, CENTER) : part);
  const flip = (degrees: number) => (front ? 180 - degrees : degrees);
  return {
    hip: front ? [CENTER * 2 - p.hip[0], p.hip[1]] : p.hip,
    torso: flip(p.torso),
    neck: flip(p.neck),
    curve: p.curve,
    leg: other(p.leg2),
    leg2: other(p.leg),
    arm: other(p.arm2),
    arm2: other(p.arm),
    toe: flip(p.toe2),
    toe2: flip(p.toe),
  };
};

const shoulder = (p: Pose) => move(p.hip, p.torso, TORSO - 3);

/** 描く線。どの姿勢でも線と点の数が同じなので、間を動かせる */
export const draw = (pose: Pose, front = false) => {
  const p = complete(pose, front);
  const neck = move(p.hip, p.torso, TORSO);
  // 正面からの図では、左右の付け根を腰と肩の幅だけ離す
  const wide = (root: Point, width: number) => (front ? add(root, [width, 0]) : root);
  const far = (points: Point[]) => (front ? points : points.map((point) => add(point, DEPTH)));
  const leg = (part: Limb, width: number, toe: number) => {
    const points = limb(wide(p.hip, width), part, LEG);
    return [...points, move(points[2], toe, 6)];
  };
  const arm = (part: Limb, width: number) => limb(wide(shoulder(p), width), part, ARM);
  const near = [leg(p.leg, 4, p.toe), arm(p.arm, 7)];
  const back = [far(leg(p.leg2, -4, p.toe2)), far(arm(p.arm2, -7))];
  const spine = [0, 0.25, 0.5, 0.75, 1].map((t) =>
    move(mixPoint(p.hip, neck, t), p.torso - 90, t * (1 - t) * 4 * p.curve),
  );
  const head = move(neck, p.neck, 7);
  return {
    head,
    face: move(head, p.neck + 90, 7),
    body: front
      ? [
          wide(p.hip, -4),
          wide(p.hip, 4),
          p.hip,
          neck,
          shoulder(p),
          wide(shoulder(p), -7),
          wide(shoulder(p), 7),
        ]
      : spine,
    near,
    back,
  };
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixPoint = (a: Point, b: Point, t: number): Point => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
/** 近いほうへ回す */
const turn = (a: number, b: number, t: number) =>
  a + (((((b - a + 180) % 360) + 360) % 360) - 180) * t;

const blend = (a: Required<Pose>, b: Required<Pose>, t: number): Required<Pose> => {
  const part = (key: "leg" | "leg2" | "arm" | "arm2"): Limb => {
    const [from, to] = [a[key], b[key]];
    // 着いている手足は、着いたまま動かす
    if (!Array.isArray(from) && !Array.isArray(to)) {
      return { to: mixPoint(from.to, to.to, t), bend: to.bend };
    }
    const angles = (p: Pose, value: Limb): [number, number] => {
      if (Array.isArray(value)) return value;
      const isLeg = key.startsWith("leg");
      const [root, joint, end] = limb(isLeg ? p.hip : shoulder(p), value, isLeg ? LEG : ARM);
      return [angle(root, joint), angle(joint, end)];
    };
    const [x, y] = [angles(a, from), angles(b, to)];
    return [turn(x[0], y[0], t), turn(x[1], y[1], t)];
  };
  return {
    hip: mixPoint(a.hip, b.hip, t),
    torso: turn(a.torso, b.torso, t),
    neck: turn(a.neck, b.neck, t),
    curve: mix(a.curve, b.curve, t),
    leg: part("leg"),
    leg2: part("leg2"),
    arm: part("arm"),
    arm2: part("arm2"),
    toe: turn(a.toe, b.toe, t),
    toe2: turn(a.toe2, b.toe2, t),
  };
};

/** くり返しの 1 周分のコマと秒数。関節の角度で動かすので、途中で手足の長さが変わらない */
export const animate = ({ poses, alternate, front }: Motion) => {
  const own = poses.map((pose) => complete(pose, front));
  const all = alternate ? [...own, ...own.map((pose) => swap(pose, front))] : own;
  const at = (progress: number) => {
    const index = (((progress % 1) + 1) % 1) * all.length;
    const pose = all[Math.floor(index)]!;
    const next = all[(Math.floor(index) + 1) % all.length]!;
    // それぞれの姿勢で少し止める
    const t = Math.min(1, Math.max(0, (index % 1) * 1.4 - 0.2));
    return draw(blend(pose, next, t * t * (3 - 2 * t)), front);
  };
  const frames = Array.from({ length: all.length * STEPS }, (_, i) => at(i / (all.length * STEPS)));
  return { frames, poses: all, seconds: all.length * SECONDS, at };
};

/** 座る図で上体を後ろへ倒す角度 */
const LEAN = (30 * Math.PI) / 180;

export type Point3 = [x: number, y: number, z: number];
type Shape = ReturnType<typeof draw>;
export interface FigureLine {
  points: Point3[];
  width: number;
  color: "accent" | "ink" | "line";
  floor?: true;
}

/** 元の姿勢に厚みを付ける。正面の手足は、長さを保って少し前へ曲げる */
export const lift = (shape: Shape, { front = false, face, seated }: Motion) => {
  const facing = face === "up" ? -1 : 1;
  const hipY = shape.body[0]![1];
  const [cos, sin] = [Math.cos(LEAN), Math.sin(LEAN)];
  /** 座る図の上体を、腰を軸に後ろへ倒す */
  const lean = ([x, y, z]: Point3): Point3 =>
    seated ? [x, hipY + (y - hipY) * cos + z * sin, z * cos - (y - hipY) * sin] : [x, y, z];
  const part = (points: Point[], depth: number, isLeg: boolean): Point3[] => {
    if (!front) return points.map(([x, y]) => [x, y, depth]);
    const depths = !seated ? [0, -4, -1, -7] : isLeg ? [0, -13, -20, -25] : [0, -7, -15];
    const result: Point3[] = [];
    for (const [i, [x, y]] of points.entries()) {
      const previous = points[i - 1];
      const root = result[i - 1];
      if (!previous || !root) {
        result.push([x, y, 0]);
        continue;
      }
      const length = Math.hypot(x - previous[0], y - previous[1]);
      const dz = (depths[i] ?? 0) - (depths[i - 1] ?? 0);
      const scale = Math.sqrt(Math.max(0, length ** 2 - dz ** 2)) / (length || 1);
      result.push([
        root[0] + (x - previous[0]) * scale,
        root[1] + (y - previous[1]) * scale,
        root[2] + dz,
      ]);
    }
    return isLeg ? result : result.map(lean);
  };
  return {
    head: lean([...shape.head, front ? -2 : 0]),
    nose:
      front || face === "side"
        ? lean([...shape.head, front ? -9 : -7])
        : ([
            shape.head[0] + (shape.face[0] - shape.head[0]) * facing,
            shape.head[1] + (shape.face[1] - shape.head[1]) * facing,
            0,
          ] as Point3),
    body: shape.body.map(([x, y], i) => lean([x, y, front && i === 3 ? 2 : 0])),
    near: shape.near.map((points, i) => part(points, i === 0 ? -4 : -7, i === 0)),
    back: shape.back.map((points, i) => part(points, i === 0 ? 4 : 7, i === 0)),
  };
};

/** 真上の図は床に垂直な軸、それ以外は画面の縦軸で回す */
export const rotate = ([x, y, z]: Point3, degrees: number, overhead = false): Point3 => {
  const a = ((((degrees % 360) + 360) % 360) * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return overhead
    ? [60 + (x - 60) * c - (y - 50) * s, 50 + (x - 60) * s + (y - 50) * c, z]
    : [60 + (x - 60) * c + z * s, y, z * c - (x - 60) * s];
};

export const figureLines = (
  shape: Shape,
  motion: Motion & { weight?: boolean; bench?: [number, number, number] },
): FigureLine[] => {
  const { head, nose, body, near, back } = lift(shape, motion);
  const lines: FigureLine[] = [];
  const line = (points: Point3[], width: number, color: FigureLine["color"] = "accent") =>
    lines.push({ points, width, color });
  for (const parts of [back, near]) {
    for (const points of parts) {
      for (let i = 1; i < points.length; i++) line([points[i - 1]!, points[i]!], 5);
      const joint = points[1]!;
      line([joint, joint], 9);
    }
  }
  for (let i = 1; i < body.length; i++) line([body[i - 1]!, body[i]!], 5);
  if (!motion.front) {
    // 横からの図でも、回すと肩と腰の幅が見える
    for (const i of [0, 1]) line([back[i]![0]!, near[i]![0]!], 5);
  }
  line([head, head], 12);
  if (motion.floor !== false) line([nose, nose], 4, "ink");
  if (motion.weight) {
    for (const parts of motion.poses[0]?.arm2 ? [near] : [back, near]) {
      const hand = parts[1]![2]!;
      line([hand, hand], 8, "ink");
    }
  }
  if (motion.floor !== false) {
    const floor = (points: Point3[]) =>
      lines.push({ points, width: 2, color: "line", floor: true });
    for (const z of [-16, 16])
      floor([
        [4, 96, z],
        [116, 96, z],
      ]);
    for (const x of [4, 116])
      floor([
        [x, 96, -16],
        [x, 96, 16],
      ]);
  }
  if (motion.bench) {
    const [x, y, width] = motion.bench;
    for (const z of [-8, 8])
      line(
        [
          [x, y, z],
          [x + width, y, z],
        ],
        4,
        "line",
      );
    for (const end of [x, x + width])
      line(
        [
          [end, y, -8],
          [end, y, 8],
        ],
        4,
        "line",
      );
  }
  return lines;
};

/** どの向きでも同じ縮尺。床・台も含めて線の太さまで枠内に収める */
export const figureScale = (frames: FigureLine[][], overhead: boolean) => {
  let scale = 1;
  for (const lines of frames) {
    for (const { points, width } of lines) {
      for (const [x, y, z] of points) {
        const radius = overhead ? Math.hypot(x - 60, y - 50) : Math.hypot(x - 60, z);
        scale = Math.min(scale, (60 - width / 2 - 2) / (radius || 1));
        if (overhead) scale = Math.min(scale, (50 - width / 2 - 2) / (radius || 1));
        else scale = Math.min(scale, (50 - width / 2 - 2) / (Math.abs(y - 50) || 1));
      }
    }
  }
  return scale;
};

export const directionOf = (degrees: number, front = false, overhead = false) => {
  const [x, , z] = rotate(front ? [60, 0, -1] : [61, 0, 0], degrees);
  const angle = ((Math.atan2(x - 60, -z) * 180) / Math.PI + 360) % 360;
  const directions = [
    "正面",
    "右ななめ前",
    "右側",
    "右ななめ後ろ",
    "後ろ",
    "左ななめ後ろ",
    "左側",
    "左ななめ前",
  ];
  return overhead
    ? `真上・${Math.round(((degrees % 360) + 360) % 360)}度`
    : directions[Math.round(angle / 45) % 8]!;
};

/** 手前と体は元の色を保ち、腰幅より奥へ行くと sub にする */
export const accentAt = (depth: number) => Math.max(0, Math.min(100, 100 - depth * 25));

/** 止まっているときは進めない。ゆっくりのときは半分の速さで進める */
export const advanceTime = (time: number, deltaMs: number, slow: boolean, paused: boolean) =>
  paused || deltaMs <= 0 ? time : time + deltaMs * (slow ? 0.5 : 1);

/** アニメーションがオフのときに、次の姿勢へ進める */
export const nextPoseIndex = (current: number, count: number) =>
  count > 1 ? (current + 1) % count : 0;

/** 動かさずに離したときだけタップとみなす */
export const isFigureTap = (dx: number, dy: number, dScroll: number) =>
  Math.hypot(dx, dy) <= 6 && Math.abs(dScroll) < 2;

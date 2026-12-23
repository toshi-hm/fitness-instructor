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
  return {
    head: move(neck, p.neck, 7),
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
  const frames = all.flatMap((pose, i) => {
    const next = all[(i + 1) % all.length] ?? pose;
    return Array.from({ length: STEPS }, (_, step) => {
      // それぞれの姿勢で少し止める
      const t = Math.min(1, Math.max(0, (step / STEPS) * 1.4 - 0.2));
      return draw(blend(pose, next, t * t * (3 - 2 * t)), front);
    });
  });
  return { frames, seconds: all.length * SECONDS };
};

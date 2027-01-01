/** やり方の図の姿勢と動き。体を、関節の角度か手足の着く位置で表す */
type Point = [x: number, y: number];
/** 付け根側と先側の角度（0 = 右、90 = 下）か、先端の位置と曲がる向き */
type Limb = [upper: number, lower: number] | { to: Point; bend: 1 | -1 };

/** leg2・arm2・heel2 は反対側。省くと、横からの図では同じ動き、正面からの図では左右対称になる */
export interface Pose {
  hip: Point;
  /** 腰から首への角度。-90 で直立 */
  torso: number;
  /** 首から頭への角度。省くと背中の延長 */
  neck?: number;
  /** 背中のふくらみ。正なら背中側（四つんばいでは上）、負なら逆 */
  curve?: number;
  /** 腰に対する胸のひねり。正なら、leg・arm の側の肩を前に出す */
  twist?: number;
  leg: Limb;
  leg2?: Limb;
  arm: Limb;
  arm2?: Limb;
  /** かかとを上げてつま先で立つときの、足の裏の傾き。省くと、足の裏を床に着けるか、力を抜いた角度になる */
  heel?: number;
  heel2?: number;
  /** 付け根から見た奥行き。ひざひじ・先端の順で、手前が負。省くと向きごとの既定になる */
  depth?: Partial<Record<Side, Depth>>;
  /** この姿勢でしばらく止める。省くと、止まらずに次へ動く */
  stop?: true;
}
const SIDES = ["leg", "leg2", "arm", "arm2"] as const;
type Side = (typeof SIDES)[number];
type Depth = [joint: number, end: number];
type FullPose = Required<Omit<Pose, "stop">> & {
  stop?: true;
  depth: Record<Side, Depth>;
  /** 先端が床や物に着いている度合い。角度で動かす手足は 0 */
  fixed: Record<Side, number>;
};

export interface Motion {
  /** 順に動き、最後からはじめに戻る。1 つだけなら止まる種目 */
  poses: Pose[];
  /** 続けて、左右を入れ替えた動きも見せる */
  alternate?: boolean;
  /** 動きの速さ。quick はリズムよく続ける動き、round は同じ速さで回す動き。省くと、ゆっくり動く */
  tempo?: "quick" | "round";
  /** 正面から見た図 */
  front?: boolean;
  /** 床の線を描かない（真上から見た図など） */
  floor?: false;
  /** 顔が上（仰向け）か手前（横向き寝）を向く。省くと、横からの図で立つと右、真上の図と寝た図で下 */
  face?: "up" | "side";
  /** 正面からの図で、床に座って上体を後ろへ倒す */
  seated?: true;
}

const TORSO = 27;
const LEG = 19;
const ARM = 13;
const CENTER = 60;
/** 1 つの姿勢から次までのコマ数 */
const STEPS = 16;
/** 次の姿勢まで動く秒数と、止める姿勢で止まる秒数 */
const MOVE = { slow: 1.15, quick: 0.7, round: 0.7 };
const STOP = 1.2;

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

const perSide = <T>(value: (side: Side) => T) =>
  Object.fromEntries(SIDES.map((side) => [side, value(side)])) as Record<Side, T>;
const OPPOSITE = { leg: "leg2", leg2: "leg", arm: "arm2", arm2: "arm" } as const;

/** 省いた側を補う */
const complete = (pose: Pose, motion: View): FullPose => {
  const { front = false } = motion;
  const other = (part: Limb) => (front ? mirror(part, pose.hip[0]) : part);
  const limbs = {
    leg: pose.leg,
    leg2: pose.leg2 ?? other(pose.leg),
    arm: pose.arm,
    arm2: pose.arm2 ?? other(pose.arm),
  };
  const depthOf = (side: Side): Depth => {
    const isLeg = side.startsWith("leg");
    const usual = ((): Depth => {
      if (motion.face === "side") return [0, 0];
      if (!front || motion.floor === false) return [0, 0];
      // ひざは前、ひじは後ろに出る
      if (!motion.seated) return isLeg ? [-4, -1] : [2, -2];
      return isLeg ? [-13, -20] : [-7, -15];
    })();
    return pose.depth?.[side] ?? pose.depth?.[OPPOSITE[side]] ?? usual;
  };
  return {
    ...pose,
    ...limbs,
    depth: perSide(depthOf),
    fixed: perSide((side) => (Array.isArray(limbs[side]) ? 0 : 1)),
    curve: pose.curve ?? 0,
    twist: pose.twist ?? 0,
    neck: pose.neck ?? pose.torso,
    heel: pose.heel ?? 0,
    heel2: pose.heel2 ?? pose.heel ?? 0,
  };
};

const swap = (p: FullPose, front = false): FullPose => {
  const other = (part: Limb) => (front ? mirror(part, CENTER) : part);
  const flip = (degrees: number) => (front ? 180 - degrees : degrees);
  return {
    ...p,
    hip: front ? [CENTER * 2 - p.hip[0], p.hip[1]] : p.hip,
    torso: flip(p.torso),
    neck: flip(p.neck),
    twist: -p.twist,
    leg: other(p.leg2),
    leg2: other(p.leg),
    arm: other(p.arm2),
    arm2: other(p.arm),
    depth: perSide((side) => p.depth[OPPOSITE[side]]),
    fixed: perSide((side) => p.fixed[OPPOSITE[side]]),
    heel: p.heel2,
    heel2: p.heel,
  };
};

const shoulder = (p: Pose) => move(p.hip, p.torso, TORSO - 3);

type View = Pick<Motion, "front" | "floor" | "face" | "seated">;
/** 体の線。どの姿勢でも線と点の数が同じなので、間を動かせる */
export const draw = (pose: Pose, motion: View = {}) => trace(complete(pose, motion), motion.front);
const trace = (p: FullPose, front = false) => {
  const neck = move(p.hip, p.torso, TORSO);
  // 正面からの図では、左右の付け根を腰と肩の幅だけ離す
  const wide = (root: Point, width: number) => (front ? add(root, [width, 0]) : root);
  const leg = (part: Limb, width: number) => limb(wide(p.hip, width), part, LEG);
  const arm = (part: Limb, width: number) => limb(wide(shoulder(p), width), part, ARM);
  const near = [leg(p.leg, 4), arm(p.arm, 7)];
  const back = [leg(p.leg2, -4), arm(p.arm2, -7)];
  const spine = [0, 0.25, 0.5, 0.75, 1].map((t) =>
    move(mixPoint(p.hip, neck, t), p.torso - 90, t * (1 - t) * 4 * p.curve),
  );
  const head = move(neck, p.neck, 7);
  return {
    head,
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
    depth: p.depth,
    fixed: p.fixed,
    heel: { leg: p.heel, leg2: p.heel2 },
    twist: p.twist,
  };
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixPoint = (a: Point, b: Point, t: number): Point => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
/** 近いほうへ回す */
const turn = (a: number, b: number, t: number) =>
  a + (((((b - a + 180) % 360) + 360) % 360) - 180) * t;

const blend = (a: FullPose, b: FullPose, t: number, front = false): FullPose => {
  const part = (key: "leg" | "leg2" | "arm" | "arm2"): Limb => {
    const [from, to] = [a[key], b[key]];
    // 着いている手足は、着いたまま動かす
    if (!Array.isArray(from) && !Array.isArray(to)) {
      return { to: mixPoint(from.to, to.to, t), bend: to.bend };
    }
    const angles = (p: Pose, value: Limb): [number, number] => {
      if (Array.isArray(value)) return value;
      const isLeg = key.startsWith("leg");
      const width = front ? (isLeg ? 4 : 7) * (key.endsWith("2") ? -1 : 1) : 0;
      const from = add(isLeg ? p.hip : shoulder(p), [width, 0]);
      const [root, joint, end] = limb(from, value, isLeg ? LEG : ARM);
      return [angle(root, joint), angle(joint, end)];
    };
    const [x, y] = [angles(a, from), angles(b, to)];
    // 正面からの図では、体の前を横切らず、外側を通す
    const out = key.endsWith("2") ? 180 : 0;
    const upper = front ? mix(turn(out, x[0], 1), turn(out, y[0], 1), t) : turn(x[0], y[0], t);
    return [upper, upper + turn(x[1] - x[0], y[1] - y[0], t)];
  };
  return {
    hip: mixPoint(a.hip, b.hip, t),
    torso: turn(a.torso, b.torso, t),
    neck: turn(a.neck, b.neck, t),
    curve: mix(a.curve, b.curve, t),
    twist: mix(a.twist, b.twist, t),
    leg: part("leg"),
    leg2: part("leg2"),
    arm: part("arm"),
    arm2: part("arm2"),
    depth: perSide((side) => {
      const [x, y] = [a.depth[side], b.depth[side]];
      return [mix(x[0], y[0], t), mix(x[1], y[1], t)];
    }),
    fixed: perSide((side) => mix(a.fixed[side], b.fixed[side], t)),
    heel: mix(a.heel, b.heel, t),
    heel2: mix(a.heel2, b.heel2, t),
  };
};

/** くり返しの 1 周分のコマと秒数。関節の角度で動かすので、途中で手足の長さが変わらない */
export const animate = (motion: Motion) => {
  const { poses, alternate, front, tempo = "slow" } = motion;
  const own = poses.map((pose) => complete(pose, motion));
  const all = alternate ? [...own, ...own.map((pose) => swap(pose, front))] : own;
  const move = MOVE[tempo];
  /** それぞれの姿勢になる秒数。最後は 1 周の長さ */
  const starts = [0];
  for (const { stop } of all) starts.push(starts.at(-1)! + (stop ? STOP : 0) + move);
  const seconds = starts.at(-1)!;
  const at = (progress: number) => {
    const time = (((progress % 1) + 1) % 1) * seconds;
    const index = Math.max(
      0,
      starts.findLastIndex((start, i) => i < all.length && start <= time),
    );
    const pose = all[index]!;
    const next = all[(index + 1) % all.length]!;
    const t = Math.max(0, 1 - (starts[index + 1]! - time) / move);
    return trace(blend(pose, next, tempo === "round" ? t : t * t * (3 - 2 * t), front), front);
  };
  const frames = Array.from({ length: all.length * STEPS }, (_, i) => at(i / (all.length * STEPS)));
  /** 動きを止めて見せる姿勢 */
  const still = (index: number) => trace(all[index % all.length]!, front);
  return { frames, poses: all, seconds, at, still };
};

/** 座る図で上体を後ろへ倒す角度 */
const LEAN = (30 * Math.PI) / 180;

export type Point3 = [x: number, y: number, z: number];
type Shape = ReturnType<typeof draw>;
/** 元の姿勢に厚みを付ける。正面の手足は、長さを保って少し前へ曲げる */
export const lift = (shape: Shape, { front = false, seated }: View) => {
  const hipY = shape.body[0]![1];
  const [cos, sin] = [Math.cos(LEAN), Math.sin(LEAN)];
  /** 座る図の上体を、腰を軸に後ろへ倒す */
  const lean = ([x, y, z]: Point3): Point3 =>
    seated ? [x, hipY + (y - hipY) * cos + z * sin, z * cos - (y - hipY) * sin] : [x, y, z];
  const part = (points: Point[], side: Side): Point3[] => {
    const isLeg = side.startsWith("leg");
    const root = front ? 0 : (isLeg ? 4 : 7) * (side.endsWith("2") ? 1 : -1);
    const depths = [0, ...shape.depth[side]];
    const result: Point3[] = [];
    for (const [i, [x, y]] of points.entries()) {
      const previous = points[i - 1];
      const from = result[i - 1];
      if (!previous || !from) {
        result.push([x, y, root]);
        continue;
      }
      const length = Math.hypot(x - previous[0], y - previous[1]);
      const dz = (depths[i] ?? 0) - (depths[i - 1] ?? 0);
      const scale = Math.sqrt(Math.max(0, length ** 2 - dz ** 2)) / (length || 1);
      result.push([
        from[0] + (x - previous[0]) * scale,
        from[1] + (y - previous[1]) * scale,
        from[2] + dz,
      ]);
    }
    return isLeg ? result : result.map(lean);
  };
  return {
    head: lean([...shape.head, 0]),
    body: shape.body.map(([x, y]) => lean([x, y, 0])),
    near: shape.near.map((points, i) => part(points, i === 0 ? "leg" : "arm")),
    back: shape.back.map((points, i) => part(points, i === 0 ? "leg2" : "arm2")),
  };
};

/** 床に垂直な軸で回したときの、画面での位置。z は奥 */
export const rotate = ([x, y, z]: Point3, degrees: number): Point3 => {
  const a = ((((degrees % 360) + 360) % 360) * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return [60 + (x - 60) * c + z * s, y, z * c - (x - 60) * s];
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

/** 止まっているときは進めない。ゆっくりのときは半分の速さで進める */
export const advanceTime = (time: number, deltaMs: number, slow: boolean, paused: boolean) =>
  paused || deltaMs <= 0 ? time : time + deltaMs * (slow ? 0.5 : 1);

/** アニメーションがオフのときに、次の姿勢へ進める */
export const nextPoseIndex = (current: number, count: number) =>
  count > 1 ? (current + 1) % count : 0;

/** 動かさずに離したときだけタップとみなす */
export const isFigureTap = (dx: number, dy: number, dScroll: number) =>
  Math.hypot(dx, dy) <= 6 && Math.abs(dScroll) < 2;

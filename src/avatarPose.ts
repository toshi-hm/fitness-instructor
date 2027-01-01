/** やり方の図の姿勢から、人体の骨の向きと位置を求める */
import { animate, type draw, lift, type Motion, type Point3 } from "./figure.ts";
import type { HowTo } from "./howto.ts";

/** 列ごとに並べた 3×3 の回転と、位置 */
export interface BonePose {
  turn: [Point3, Point3, Point3];
  at: Point3;
}
export interface Rig {
  /** 直立で手前（z が負）を向く、画面と同じ軸の骨。親が先に並ぶ */
  bones: { name: string; parent: number; at: Point3 }[];
  /** 床との間を測るための、皮膚の点の一部 */
  skin: { at: Point3; bones: [index: number, weight: number][] }[];
}

/** 足の裏と背中が着く高さ */
export const FLOOR = 94;
/** 手のひらを床に着けたときの、手首の高さ */
const PALM = 0.7;

export const add = (a: Point3, b: Point3, k = 1): Point3 => [
  a[0] + b[0] * k,
  a[1] + b[1] * k,
  a[2] + b[2] * k,
];
const sub = (a: Point3, b: Point3) => add(a, b, -1);
const times = (a: Point3, k: number): Point3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Point3, b: Point3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Point3, b: Point3): Point3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const size = (a: Point3) => Math.hypot(...a);
const unit = (a: Point3): Point3 => times(a, 1 / (size(a) || 1));
const lerp = (a: Point3, b: Point3, t: number) => add(times(a, 1 - t), b, t);
/** a のうち、axis に垂直な向き */
const across = (a: Point3, axis: Point3) => unit(add(a, axis, -dot(a, axis)));
const smooth = (from: number, to: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** 真裏を向く角度では、どちら回りにも決まらない。上限に張り付いたまま反対側へ飛ばないよう、0 に戻していく */
const limited = (angle: number, limit: readonly [number, number]) =>
  clamp(angle, limit) * smooth(Math.PI, rad(120), Math.abs(angle));
const clamp = (v: number, [low, high]: readonly [number, number]) =>
  Math.min(high, Math.max(low, v));
const rad = (degrees: number) => (degrees * Math.PI) / 180;
const span = (low: number, high: number) => [rad(low), rad(high)] as const;
/** 関節の可動域。成人の一般的な範囲に合わせる */
const LIMIT = {
  /** 足首。正がつま先を上げる向き */
  ankle: span(-52, 28),
  footTilt: span(-20, 20),
  toes: span(0, 65),
  hip: rad(110),
  hipBack: rad(-15),
  /** 骨盤を後ろへ倒せる角度 */
  tuck: span(0, 45),
  hipTurn: span(-45, 45),
  knee: rad(150),
  elbow: rad(145),
  /** 前腕。正が手のひらを上に向ける向き */
  forearm: span(-80, 85),
  /** 手首。正が手のひらの側へ曲げる向き */
  wrist: span(-80, 75),
  wristSide: span(-28, 28),
};

type Turn = BonePose["turn"];
export const apply = (m: Turn, v: Point3): Point3 =>
  add(add(times(m[0], v[0]), m[1], v[1]), m[2], v[2]);
/** 2 つの向きの組を、別の組へ重ねる回転。1 つ目の向きを優先する */
const turnTo = (from: [Point3, Point3], to: [Point3, Point3]): Turn => {
  const basis = ([a, b]: [Point3, Point3]) => {
    const x = unit(a);
    const y = across(b, x);
    return [x, y, cross(x, y)] as const;
  };
  const [f, t] = [basis(from), basis(to)];
  const column = (k: 0 | 1 | 2) => add(add(times(t[0], f[0][k]), t[1], f[1][k]), t[2], f[2][k]);
  return [column(0), column(1), column(2)];
};
const multiply = (a: Turn, b: Turn): Turn => [apply(a, b[0]), apply(a, b[1]), apply(a, b[2])];
const around = (axis: Point3, radians: number): Turn => {
  const [c, s] = [Math.cos(radians), Math.sin(radians)];
  const column = (v: Point3) =>
    add(add(times(v, c), cross(axis, v), s), axis, dot(axis, v) * (1 - c));
  return [column([1, 0, 0]), column([0, 1, 0]), column([0, 0, 1])];
};
/** from から to への最短の回転を v にかける。真逆のときは side を軸に回す */
const carry = (v: Point3, from: Point3, to: Point3, side: Point3) => {
  const axis = cross(from, to);
  const s = size(axis);
  const spin = s < 0.02 ? side : times(axis, 1 / s);
  return apply(around(spin, Math.atan2(s, dot(from, to))), v);
};

const UP: Point3 = [0, -1, 0];
const DOWN: Point3 = [0, 1, 0];
const FORWARD: Point3 = [0, 0, -1];

/** 真上からの図は、寝ている体に直す。ほかは、そのまま */
const toWorld = ([x, y, z]: Point3, overhead: boolean): Point3 =>
  overhead ? [x, z + 70, 50 - y] : [x, y, z];

export type Exercise = Motion & Pick<HowTo, "weight" | "grip" | "hold" | "bench" | "wall">;

const solve = (shape: ReturnType<typeof draw>, motion: Exercise, rig: Rig): BonePose[] => {
  const { front = false, face } = motion;
  const overhead = front && motion.floor === false;
  const lifted = lift(shape, motion);
  const world = (p: Point3) => toWorld(p, overhead);
  const spine = (front ? [2, 2, 3, 3] : [0, 1, 3, 4]).map((i) => world(lifted.body[i]!)) as [
    Point3,
    Point3,
    Point3,
    Point3,
  ];
  const pelvis = front ? sub(spine[3], spine[0]) : sub(spine[1], spine[0]);
  const high = front ? pelvis : sub(spine[3], spine[2]);
  const middle = unit(sub(spine[3], spine[0]));
  const headUp = unit(sub(world(lifted.head), spine[3]));
  // 体の正面
  const facing = ((): Point3 => {
    if (overhead) return face === "up" ? UP : DOWN;
    if (face === "side") return FORWARD;
    if (front) return across(FORWARD, middle);
    const ahead: Point3 = [-middle[1], middle[0], 0];
    return face === "up" ? times(ahead, -1) : ahead;
  })();
  const left = unit(cross(middle, facing));
  const forwardOf = (up: Point3) => unit(cross(left, unit(up)));
  const bodyTurn = (up: Point3) => turnTo([UP, FORWARD], [up, forwardOf(up)]);

  // 股関節だけで足りない分は、骨盤を後ろへ倒して、腰を丸める
  const flexions = [lifted.near, lifted.back].map(([leg]) => {
    const thigh = sub(world(leg![1]!), world(leg![0]!));
    return Math.atan2(dot(thigh, forwardOf(pelvis)), -dot(thigh, unit(pelvis)));
  });
  const tuck = Math.min(
    Math.max(...flexions) - LIMIT.hip,
    // 後ろに伸ばした脚の股関節が、反りすぎない範囲で
    Math.min(...flexions) - LIMIT.hipBack,
  );
  const low = apply(around(left, -clamp(tuck, LIMIT.tuck)), pelvis);

  const index = new Map(rig.bones.map((b, i) => [b.name, i]));
  const rest = (name: string) => rig.bones[index.get(name)!]!.at;
  const poses = new Map<string, BonePose>();
  const attach = (name: string, parent: string, turn: Turn) => {
    const from = poses.get(parent)!;
    const pose = { turn, at: add(from.at, apply(from.turn, sub(rest(name), rest(parent)))) };
    poses.set(name, pose);
    return pose;
  };
  const hips = bodyTurn(low);
  const hipRest = lerp(rest("LeftUpLeg"), rest("RightUpLeg"), 0.5);
  poses.set("Hips", {
    turn: hips,
    // 骨盤を倒しても、背骨の付け根は動かさない
    at: add(
      add(spine[0], apply(bodyTurn(pelvis), sub(rest("Spine"), hipRest))),
      apply(hips, sub(rest("Hips"), rest("Spine"))),
    ),
  });
  attach("Spine", "Hips", bodyTurn(lerp(unit(low), middle, 0.6)));
  // 横向き寝では、ひじが上にあるほうが上の腕
  const nearIsLeft =
    face === "side"
      ? lifted.near[1]![1]![1] > lifted.back[1]![1]![1]
      : dot(left, sub(world(lifted.near[1]![0]!), world(lifted.back[1]![0]!))) > 0;
  const chestUp = unit(high);
  const twist = ((nearIsLeft ? -1 : 1) * shape.twist * Math.PI) / 180;
  attach(
    "Spine1",
    "Spine",
    multiply(around(chestUp, twist / 2), bodyTurn(lerp(middle, chestUp, 0.5))),
  );
  const chest = multiply(around(chestUp, twist), bodyTurn(high));
  const chestForward = apply(chest, FORWARD);
  const chestLeft = apply(chest, [1, 0, 0]);
  attach("Spine2", "Spine1", chest);
  // 首の傾きは、左右にも前後にもなる
  const nod = (t: number) => {
    const up = unit(lerp(chestUp, headUp, t));
    return turnTo(
      [UP, FORWARD],
      [up, across(carry(apply(around(chestUp, -twist / 2), chestForward), chestUp, up, left), up)],
    );
  };
  attach("Neck", "Spine2", nod(0.5));
  attach("Head", "Neck", nod(1));

  // 脚まで決めて体を床に合わせてから、手をつく
  for (const [limbPart, near] of [
    ["leg", true],
    ["leg", false],
    ["arm", true],
    ["arm", false],
  ] as const) {
    if (limbPart === "arm" && near)
      settle(
        rig.bones.map(({ name }) => poses.get(name)),
        rig,
        overhead,
      );
    const side = near === nearIsLeft ? "Left" : "Right";
    const out = times(chestLeft, side === "Left" ? 1 : -1);
    const parts = near ? lifted.near : lifted.back;
    const flatParts = near ? shape.near : shape.back;
    /** 着いている先端は、奥行きを付けても図の位置から動かさない */
    const planted = (i: 0 | 1): Point3 => {
      const tip = parts[i]![2]!;
      return world(front && !motion.seated ? [...flatParts[i]![2]!, tip[2]] : tip);
    };
    const shift = (from: Point3, to: Point3) => {
      // 左右の幅の差だけをずらす。横向き寝では、奥行きのずれを体の左右に直す
      const gap = sub(to, from);
      return face === "side" ? gap : times(left, dot(gap, left));
    };
    /** 付け根・関節・先端の向きを決める。pole は関節の出る向き */
    const reach = (
      root: Point3,
      points: [Point3, Point3, Point3],
      lengths: [number, number],
      fixed: number,
      touch: Point3,
      usual: (direction: Point3) => Point3,
      adjust: (end: Point3) => Point3,
      /** 関節を曲げられる角度と、付け根から先をねじれる角度 */
      most: number,
      turning?: readonly [number, number],
    ) => {
      const [from, joint, tip] = points;
      const scale = (lengths[0] + lengths[1]) / (size(sub(joint, from)) + size(sub(tip, joint)));
      const free = add(root, sub(tip, from), scale);
      const end = adjust(lerp(free, add(touch, shift(from, root)), fixed));
      const line = sub(end, root);
      const toward = unit(line);
      const distance = Math.min(
        lengths[0] + lengths[1] - 0.01,
        Math.max(
          size(line),
          Math.sqrt(
            lengths[0] ** 2 + lengths[1] ** 2 + 2 * lengths[0] * lengths[1] * Math.cos(most),
          ),
        ),
      );
      const own = sub(joint, from);
      const bend = add(own, toward, -dot(own, toward));
      // ほとんど伸びているときは、曲がる向きが定まらないので、体に合わせる
      const known = smooth(1, 7, size(bend));
      const natural = usual(toward);
      // ひざとひじは、逆には曲がらない
      const against = Math.min(0, dot(unit(bend), natural));
      const wanted = across(lerp(natural, add(unit(bend), natural, -2 * against), known), toward);
      const straight = across(natural, toward);
      const spin = Math.atan2(dot(cross(straight, wanted), toward), dot(straight, wanted));
      const pole = turning ? apply(around(toward, clamp(spin, turning)), straight) : wanted;
      const along = (lengths[0] ** 2 - lengths[1] ** 2 + distance ** 2) / (2 * distance);
      const middleJoint = add(
        add(root, toward, along),
        pole,
        Math.sqrt(Math.max(0, lengths[0] ** 2 - along ** 2)),
      );
      return { joint: middleJoint, end: add(root, toward, distance), pole };
    };
    const place = (name: string, at: Point3, turn: Turn) => {
      poses.set(name, { at, turn });
    };
    const restOf = (...names: string[]) => names.map((n) => rest(side + n)) as Point3[];

    if (limbPart === "leg") {
      const [hip, knee, ankle, toe] = restOf("UpLeg", "Leg", "Foot", "ToeBase") as [
        Point3,
        Point3,
        Point3,
        Point3,
      ];
      const points = parts[0]!.map(world) as [Point3, Point3, Point3];
      const foot = size(sub(toe, ankle));
      const root = add(poses.get("Hips")!.at, apply(hips, sub(hip, rest("Hips"))));
      const key = near ? "leg" : "leg2";
      const heel = rad(shape.heel[key]);
      const lengths: [number, number] = [size(sub(knee, hip)), size(sub(ankle, knee))];
      const restHinge = (from: Point3, to: Point3) => cross(FORWARD, unit(sub(to, from)));
      const limbTurn = (from: Point3, to: Point3, a: Point3, b: Point3, pole: Point3) =>
        turnTo([sub(b, a), restHinge(a, b)], [sub(to, from), cross(pole, unit(sub(to, from)))]);
      /** 床に合わせる前の、足首の高さ */
      let height = 0;
      /** 足首を、すねの向きと床から決める。曲げる角度は可動域に収める */
      const footOf = (shin: Point3, end: Point3, leg: Turn): Turn => {
        const ahead = apply(leg, FORWARD);
        const aside = apply(leg, [1, 0, 0]);
        const up = apply(leg, UP);
        const local = (v: Point3) => [dot(v, aside), dot(v, up), dot(v, ahead)] as const;
        const level = unit(cross(DOWN, aside));
        const sole = add(times(level, Math.cos(heel)), DOWN, Math.sin(heel));
        const [x, y, z] = local(sole);
        const bed = motion.bench;
        const onBench =
          bed && end[1] < bed[1] + 2
            ? smooth(-5, -1, Math.min(end[0] - bed[0], bed[0] + bed[2] - end[0]))
            : 0;
        const ground = bed ? FLOOR + (bed[1] - FLOOR) * onBench : FLOOR;
        // 足の裏を着けるのは、床の近くで、すねが立っているとき
        const standing = Math.max(
          smooth(14, 5, ground - height) * smooth(0.15, 0.75, shin[1]),
          smooth(0, rad(20), heel),
        );
        const mix = (a: number, b: number) => a + (b - a) * standing;
        let bend = clamp(mix(rad(-22), Math.atan2(y, Math.hypot(x, z))), LIMIT.ankle);
        // 足の甲が床に当たるときは、つま先を伸ばす。当たるのは、真下を向く角度から room 以内のとき
        const down = Math.atan2(up[1], ahead[1]);
        const room = Math.acos(
          clamp((ground - 1.5 - end[1]) / (foot * Math.hypot(up[1], ahead[1]) || 1), [-1, 1]),
        );
        const pointed = clamp(down - room, LIMIT.ankle);
        // 反対側から当たり始めるときに足が飛ばないよう、少しずつ伸ばす
        const touch = smooth(0, rad(25), down + room - bend);
        bend += Math.min(0, pointed - bend) * touch * (1 - standing);
        const tilt = clamp(
          mix(0, -Math.asin(clamp(local(cross(level, DOWN))[1], [-1, 1]))),
          LIMIT.footTilt,
        );
        const forward = add(times(ahead, Math.cos(bend)), up, Math.sin(bend));
        return turnTo(
          [FORWARD, [1, 0, 0]],
          [forward, add(times(aside, Math.cos(tilt)), up, -Math.sin(tilt))],
        );
      };
      // 足の向きが決まると足首の高さが変わるので、落ち着くまでくり返す
      let drop = 2;
      let solved: ReturnType<typeof reach>;
      let lower: Turn;
      let footTurn: Turn;
      for (let i = 0; ; i++) {
        solved = reach(
          root,
          points,
          lengths,
          shape.fixed[key],
          planted(0),
          (direction) => carry(facing, times(middle, -1), direction, left),
          // つま先の付け根が床に沈まない高さまで、足首を上げる
          ([x, y, z]) => {
            height = y;
            return [x, Math.min(y, FLOOR - 1.2 - drop), z];
          },
          LIMIT.knee,
          LIMIT.hipTurn,
        );
        lower = limbTurn(solved.joint, solved.end, knee, ankle, solved.pole);
        footTurn = footOf(unit(sub(solved.end, solved.joint)), solved.end, lower);
        if (i === 3) break;
        drop = Math.max(0, apply(footTurn, sub(toe, ankle))[1]);
      }
      const { joint, end, pole } = solved;
      place(`${side}UpLeg`, root, limbTurn(root, joint, hip, knee, pole));
      place(`${side}Leg`, joint, lower);
      place(`${side}Foot`, end, footTurn);
      // かかとを上げて床を押すときは、指の付け根を反らして、指を床に着ける
      const pitch = Math.asin(clamp(apply(footTurn, FORWARD)[1], [-1, 1]));
      const ball = add(end, apply(footTurn, sub(toe, ankle)));
      const press = smooth(FLOOR - 6, FLOOR - 3, ball[1]) * clamp(pitch, LIMIT.toes);
      attach(
        `${side}ToeBase`,
        `${side}Foot`,
        multiply(around(apply(footTurn, [1, 0, 0]), -press), footTurn),
      );
    } else {
      const [collar, shoulder, elbow, wrist, finger, little, index1] = restOf(
        "Shoulder",
        "Arm",
        "ForeArm",
        "Hand",
        "HandMiddle1",
        "HandPinky1",
        "HandIndex1",
      ) as [Point3, Point3, Point3, Point3, Point3, Point3, Point3];
      const points = parts[1]!.map(world) as [Point3, Point3, Point3];
      const key = near ? "arm" : "arm2";
      // 角度で動かす腕も、まっすぐ下ろして床に届くなら、体を支えている
      const press = (direction: Point3) => (motion.weight ? 0 : smooth(0.7, 0.88, direction[1]));
      const reaching = Math.max(shape.fixed[key], press(unit(sub(points[2], points[1]))));
      // 腕を上げると、肩も一緒に上がる
      const rise = smooth(0, 1, dot(unit(sub(points[1], points[0])), chestUp));
      const clavicle = multiply(
        around(chestForward, (side === "Left" ? 1 : -1) * rise * 0.45),
        chest,
      );
      const chestPose = poses.get("Spine2")!;
      const base = add(chestPose.at, apply(chest, sub(collar, rest("Spine2"))));
      place(`${side}Shoulder`, base, clavicle);
      const root = add(base, apply(clavicle, sub(shoulder, collar)));
      const { joint, end, pole } = reach(
        root,
        points,
        [size(sub(elbow, shoulder)), size(sub(wrist, elbow))],
        shape.fixed[key],
        planted(1),
        (direction) => {
          // 下ろした腕のひじは後ろ、上げた腕は前、どちらも少し外を向く
          const height = dot(direction, chestUp);
          const behind = height < 0 ? height : height * 0.5;
          return across(
            add(
              add(
                times(out, 0.3 + 0.3 * smooth(-0.5, 0.2, height)),
                chestUp,
                -0.5 * (1 - Math.abs(height)),
              ),
              chestForward,
              behind,
            ),
            direction,
          );
        },
        // 床につく手は、手のひらが床に触れる高さにそろえる
        ([x, y, z]) => [x, y + (FLOOR - PALM - y) * smooth(14, 4, FLOOR - y) * reaching, z],
        LIMIT.elbow,
      );
      const restPole = across(sub(elbow, lerp(shoulder, wrist, 0.5)), unit(sub(wrist, shoulder)));
      const fore = unit(sub(end, joint));
      place(`${side}Arm`, root, turnTo([sub(elbow, shoulder), restPole], [sub(joint, root), pole]));
      // 手のひらの向き
      const grip = motion.weight === true || motion.hold !== undefined;
      const lifting = dot(fore, chestUp);
      const inward = times(out, -1);
      const flatness = 1 - Math.abs(lifting);
      const turned = motion.grip ? -1 : 1;
      // 横から上げた腕は、手のひらを前に向ける
      const aside = lifting > 0 ? Math.abs(dot(fore, out)) : 0;
      const relaxed = lerp(inward, chestForward, aside);
      const free = across(
        add(
          times(chestUp, -turned * flatness),
          grip ? times(chestForward, Math.sign(lifting) * turned) : relaxed,
          1 - flatness,
        ),
        fore,
      );
      // 床・壁・台に手をつく
      const onWall = (motion.wall ?? 0) > 60;
      const touching = (top: number) => smooth(18, 3, Math.abs(top - end[1]));
      const support = onWall
        ? 1
        : Math.max(touching(FLOOR), motion.bench ? touching(motion.bench[1]) : 0);
      const pressing = press(fore);
      const planting = overhead ? pressing : Math.max(shape.fixed[key], pressing);
      // 仰向けで体の横に置いた手は、足のほうを向く。向きが変わる境目では、力を抜く
      const back = face === "up" ? smooth(0.4, 0.8, -fore[0]) : 0;
      const flat = motion.hold ? 0 : planting * support * Math.abs(1 - 2 * back);
      const ahead: Point3 = onWall ? UP : overhead ? [0, 0, 1] : [back > 0.5 ? -1 : 1, 0, 0];
      const fingers = unit(lerp(fore, ahead, flat));
      // 床に寝かせた腕は、手のひらを下に向ける
      const resting =
        smooth(FLOOR - 10, FLOOR - 5, end[1]) * smooth(0.7, 0.4, Math.abs(fore[1])) * (1 - flat);
      const surface: Point3 = onWall ? [1, 0, 0] : DOWN;
      const palm = across(lerp(free, surface, Math.max(flat, resting)), fingers);
      const restFinger = sub(finger, wrist);
      const restPalm = times(
        cross(sub(index1, wrist), sub(little, wrist)),
        side === "Left" ? -1 : 1,
      );
      // 前腕のねじれと手首の曲がりに分けて、それぞれ可動域に収める
      const inner = side === "Left" ? 1 : -1;
      const flexing = across(times(pole, -1), fore);
      const medial = times(cross(fore, flexing), inner);
      const edge = across(cross(fingers, palm), fore);
      const level = cross(edge, fore);
      const wristBend = limited(Math.atan2(dot(fingers, level), dot(fingers, fore)), LIMIT.wrist);
      const wristSide = clamp(Math.asin(clamp(dot(fingers, edge), [-1, 1])), LIMIT.wristSide);
      const rolled = limited(Math.atan2(dot(level, flexing), dot(level, medial)), LIMIT.forearm);
      const base2 = add(times(medial, Math.cos(rolled)), flexing, Math.sin(rolled));
      const edge2 = cross(fore, base2);
      const straightened = add(times(fore, Math.cos(wristBend)), base2, Math.sin(wristBend));
      const pointed = add(times(straightened, Math.cos(wristSide)), edge2, Math.sin(wristSide));
      const facingPalm = add(times(base2, Math.cos(wristBend)), fore, -Math.sin(wristBend));
      const hand = turnTo([restFinger, restPalm], [pointed, facingPalm]);
      // 前腕は、ひじの向きと手の向きの間をとる
      const restFore = sub(wrist, elbow);
      const byElbow = across(pole, fore);
      const handTwist = across(apply(hand, restPole), fore);
      const fromElbow = across(
        apply(turnTo([restFore, restPole], [fore, byElbow]), restPole),
        fore,
      );
      const angle = Math.atan2(dot(cross(fromElbow, handTwist), fore), dot(fromElbow, handTwist));
      const half = (angle / 2) * (1 - smooth(2, Math.PI, Math.abs(angle)));
      const twist = apply(around(fore, half), fromElbow);
      place(`${side}ForeArm`, joint, turnTo([restFore, restPole], [fore, twist]));
      place(`${side}Hand`, end, hand);
      /** 床や台に着けて、指を開いている度合い */
      const spread = Math.max(flat, resting);
      const curl = (grip && !shape.fixed[key]) || motion.hold ? 1.25 : 0.25 - 0.35 * spread;
      const knuckles = unit(sub(little, index1));
      for (const bone of rig.bones) {
        if (!bone.name.startsWith(`${side}Hand`) || bone.name === `${side}Hand`) continue;
        const thumb = bone.name.includes("Thumb");
        const parent = rig.bones[bone.parent]!.name;
        const amount = (side === "Left" ? 1 : -1) * curl * (thumb ? 0.6 : 1);
        const bend = around(knuckles, amount);
        // 床につくときは、親指が手のひらより下に出ないように開く
        const open = around(
          unit(restFinger),
          bone.name.endsWith("Thumb1") ? -inner * 0.45 * spread : 0,
        );
        attach(bone.name, parent, multiply(poses.get(parent)!.turn, multiply(open, bend)));
      }
    }
  }
  const result = rig.bones.map(({ name }) => poses.get(name)!);
  settle(result, rig, overhead, true);
  return result;
};

/** 皮膚の点を動かす */
export const skinPoint = (
  { at, bones }: Rig["skin"][number],
  poses: BonePose[],
  rig: Rig,
): Point3 => {
  let sum: Point3 = [0, 0, 0];
  for (const [i, weight] of bones) {
    const pose = poses[i]!;
    sum = add(sum, add(pose.at, apply(pose.turn, sub(at, rig.bones[i]!.at))), weight);
  }
  return sum;
};

/**
 * 体のいちばん低い所を床に合わせる。跳んだりぶら下がったりして離れているときは、そのままにする。
 * まだ決めていない骨の皮膚は見ない。raise なら、沈んだときに持ち上げるだけにする
 */
const settle = (poses: (BonePose | undefined)[], rig: Rig, overhead: boolean, raise = false) => {
  const known = poses as BonePose[];
  const low = Math.max(
    ...rig.skin
      .filter(({ bones }) => bones.every(([i]) => poses[i]))
      .map((point) => skinPoint(point, known, rig)[1]),
  );
  const gap = FLOOR - low;
  const fit = overhead || gap < 3 ? gap : Math.max(0, (3 * (9 - gap)) / 6);
  const move = raise ? Math.min(0, gap) : fit;
  for (const pose of poses) if (pose) pose.at = [pose.at[0], pose.at[1] + move, pose.at[2]];
};

/** 人のほかに描くもの。箱は中心と 3 辺の半分、棒は両端と太さで表す */
export interface Prop {
  shape: "box" | "rod";
  turn: BonePose["turn"];
  at: Point3;
  color: "mat" | "seat" | "metal" | "towel" | "wall";
}
const box = (
  color: Prop["color"],
  [x0, x1]: [number, number],
  [y0, y1]: [number, number],
  [z0, z1]: [number, number],
): Prop => ({
  shape: "box",
  color,
  at: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2],
  turn: [
    [(x1 - x0) / 2, 0, 0],
    [0, (y1 - y0) / 2, 0],
    [0, 0, (z1 - z0) / 2],
  ],
});
const rod = (color: Prop["color"], from: Point3, to: Point3, radius: number): Prop => {
  const half = times(sub(to, from), 0.5);
  const side = across(Math.abs(unit(half)[1]) < 0.9 ? DOWN : FORWARD, unit(half));
  return {
    shape: "rod",
    color,
    at: lerp(from, to, 0.5),
    turn: [half, times(side, radius), times(unit(cross(half, side)), radius)],
  };
};

const props = (poses: BonePose[], motion: Exercise, rig: Rig): Prop[] => {
  const result: Prop[] = [];
  if (motion.bench) {
    const [x, top, width] = motion.bench;
    const depth = 11;
    result.push(box("seat", [x, x + width], [top, top + 3], [-depth, depth]));
    for (const leg of [x + 2, x + width - 2])
      for (const z of [-depth + 2, depth - 2])
        result.push(box("metal", [leg - 0.8, leg + 0.8], [top + 3, FLOOR], [z - 0.8, z + 0.8]));
  }
  if (motion.wall !== undefined)
    result.push(
      motion.wall > 60
        ? box("wall", [motion.wall, motion.wall + 1.5], [4, FLOOR], [-22, 22])
        : box("wall", [motion.wall - 1.5, motion.wall], [4, FLOOR], [-22, 22]),
    );
  if (motion.hold === "fist" || (!motion.weight && !motion.hold)) return result;
  const at = (name: string) => poses[rig.bones.findIndex((b) => b.name === name)]!.at;
  const hand = (side: "Left" | "Right") => {
    const [wrist, index, little] = [
      at(`${side}Hand`),
      at(`${side}HandIndex1`),
      at(`${side}HandPinky1`),
    ];
    const palm = times(
      unit(cross(sub(index, wrist), sub(little, wrist))),
      side === "Left" ? -1 : 1,
    );
    return {
      center: add(lerp(wrist, lerp(index, little, 0.5), 0.95), palm, 1.5),
      axis: unit(sub(little, index)),
    };
  };
  if (motion.hold) {
    const [a, b] = [hand("Left").center, hand("Right").center];
    const along = unit(sub(b, a));
    const extra = motion.hold === "bar" ? 9 : 2;
    result.push(
      rod(
        motion.hold === "bar" ? "metal" : "towel",
        add(a, along, -extra),
        add(b, along, extra),
        motion.hold === "bar" ? 0.7 : 1,
      ),
    );
    return result;
  }
  // 反対の手を別に動かす種目では、動かす手だけがおもりを持つ
  for (const side of motion.poses[0]?.arm2 ? (["Right"] as const) : (["Left", "Right"] as const)) {
    const { center, axis } = hand(side);
    result.push(rod("metal", add(center, axis, -2.5), add(center, axis, 2.5), 0.6));
    for (const end of [-1, 1])
      result.push(rod("metal", add(center, axis, end * 2.1), add(center, axis, end * 4), 1.9));
  }
  return result;
};

export interface Scene {
  poses: BonePose[];
  props: Prop[];
}
export interface View {
  /** 床から見上げる角度の逆。大きいほど上から見る */
  pitch: number;
  /** 回す軸の上にあり、画面の中央に来る点 */
  center: Point3;
  /** center の位置で、画面の幅に入る長さ */
  width: number;
}
/** 図の縦と横の比 */
export const ASPECT = 120 / 100;

/** 種目の動きと、どの向きから見ても全体が収まる見え方 */
export const stage = (motion: Exercise, rig: Rig) => {
  const { at, still, poses, seconds } = animate(motion);
  const overhead = motion.front === true && motion.floor === false;
  const scene = (shape: ReturnType<typeof draw>): Scene => {
    const bones = solve(shape, motion, rig);
    return { poses: bones, props: props(bones, motion, rig) };
  };
  const low: Point3 = [Infinity, Infinity, Infinity];
  const high: Point3 = [-Infinity, -Infinity, -Infinity];
  const points: Point3[] = [];
  const include = (point: Point3) => {
    points.push(point);
    for (const k of [0, 1, 2] as const) {
      low[k] = Math.min(low[k], point[k]);
      high[k] = Math.max(high[k], point[k]);
    }
  };
  const samples = poses.length * 2;
  const shapes = [
    ...poses.map((_, i) => still(i)),
    ...Array.from({ length: samples }, (_, i) => at((i + 0.5) / samples)),
  ];
  for (const shape of shapes) {
    const { poses: bones, props: things } = scene(shape);
    for (const point of rig.skin) include(skinPoint(point, bones, rig));
    for (const { turn, at: middle } of things)
      for (const x of [-1, 1])
        for (const y of [-1, 1])
          for (const z of [-1, 1]) include(add(middle, apply(turn, [x, y, z])));
  }
  const center = lerp(low, high, 0.5);
  const reach = (k: 0 | 2) => (high[k] - low[k]) / 2 + 5;
  const mat = box(
    "mat",
    [center[0] - reach(0), center[0] + reach(0)],
    [FLOOR, FLOOR + 1],
    [center[2] - reach(2), center[2] + reach(2)],
  );
  include([center[0] + reach(0), FLOOR + 1, center[2] + reach(2)]);
  const pitch = overhead ? 50 : 10;
  const [cos, sin] = [Math.cos((pitch * Math.PI) / 180), Math.sin((pitch * Math.PI) / 180)];
  let half = 0;
  for (const [x, y, z] of points) {
    const radius = Math.hypot(x - center[0], z - center[2]);
    half = Math.max(half, radius, (Math.abs(y - center[1]) * cos + radius * sin) * ASPECT);
  }
  // 手前に来た所は少し大きく見えるので、その分の余白をとる
  const view: View = { pitch, center, width: half * 2 * 1.13 };
  return {
    view,
    poses,
    seconds,
    /** 0〜1 で 1 周する */
    at: (progress: number) => scene(at(progress)),
    /** 動きを止めて見せる姿勢 */
    still: (index: number) => scene(still(index)),
    mat,
  };
};

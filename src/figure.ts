/** やり方の図。横から見た棒人間を、関節の角度か手足の着く位置で表す */
type Point = [x: number, y: number];
/** 付け根側と先側の角度（0 = 右、90 = 下）か、先端の位置と曲がる向き */
type Limb = [upper: number, lower: number] | { to: Point; bend: 1 | -1 };

export interface Pose {
  hip: Point;
  /** 腰から首への角度。-90 で直立 */
  torso: number;
  leg: Limb;
  leg2?: Limb;
  arm: Limb;
  arm2?: Limb;
  /** 足首からつま先への角度 */
  toe?: number;
}

const TORSO = 27;
const LEG = 19;
const ARM = 13;

const move = ([x, y]: Point, degrees: number, length: number): Point => {
  const a = (degrees * Math.PI) / 180;
  return [x + Math.cos(a) * length, y + Math.sin(a) * length];
};

const limb = (root: Point, part: Limb, length: number): Point[] => {
  if (Array.isArray(part)) {
    const joint = move(root, part[0], length);
    return [root, joint, move(joint, part[1], length)];
  }
  const [dx, dy] = [part.to[0] - root[0], part.to[1] - root[1]];
  const reach = Math.min(Math.hypot(dx, dy), length * 2);
  const toward = (Math.atan2(dy, dx) * 180) / Math.PI;
  const bend = (Math.acos(reach / (length * 2)) * 180) / Math.PI;
  const joint = move(root, toward + part.bend * bend, length);
  return [root, joint, move(root, toward, reach)];
};

/** 描く線と頭の位置。同じ種目の姿勢どうしは線の数がそろい、間を動かせる */
export const draw = (pose: Pose) => {
  const neck = move(pose.hip, pose.torso, TORSO);
  const shoulder = move(pose.hip, pose.torso, TORSO - 3);
  const leg = (part: Limb) => {
    const points = limb(pose.hip, part, LEG);
    return [...points, move(points[2] ?? pose.hip, pose.toe ?? 10, 6)];
  };
  const arm = limb(shoulder, pose.arm, ARM);
  return {
    head: move(neck, pose.torso, 7),
    hand: arm[2] ?? shoulder,
    front: [[pose.hip, neck], leg(pose.leg), arm],
    back: [
      ...(pose.leg2 ? [leg(pose.leg2)] : []),
      ...(pose.arm2 ? [limb(shoulder, pose.arm2, ARM)] : []),
    ],
  };
};

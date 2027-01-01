/** 図の人体の素材（avatar.bin）を、描ける形に直す。素材の作り方は scripts/avatar.ts */
import type { Rig } from "./avatarPose.ts";
import type { Point3 } from "./figure.ts";

/** 素材の 1 単位（10cm）を、図の座標に直す */
const UNIT = 5;

export interface Model {
  rig: Rig;
  vertices: ArrayBuffer;
  indices: Uint16Array<ArrayBuffer>;
  /** 体の三角形の点の数。箱と棒が後ろに続く */
  body: number;
  firstEye: number;
  /** 服の境目を決める、素材の座標での目印 */
  marks: Record<string, Point3 | undefined>;
}

/** 髪の生える所は 1、ほかは 0。額の生え際から、耳の上を通って、うなじへ下がる */
const hairAt = ([x, y, z]: Point3, eye: Point3) => {
  const ear = Math.hypot((y - eye[1] - 0.85) / 1.75, (z - eye[2] - 3.7) / 1.2);
  if (Math.abs(x) > 3.4 && ear < 1.1) return 0;
  const ramp = (from: number, to: number, v: number) => {
    const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
    return t * t * (3 - 2 * t);
  };
  const line = eye[1] - 3.4 + 6.4 * ramp(eye[2] + 1.2, eye[2] + 5, z);
  return ramp(line, line - 1.6, y);
};

export const parse = (buffer: ArrayBuffer): Model => {
  const length = new DataView(buffer).getUint32(0, true);
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length))) as {
    count: number;
    eyes: number;
    bones: [string, number, number, number, number][];
  };
  const { count } = meta;
  const data = buffer.slice(4 + length);
  const at = new Int16Array(data, 0, count * 3);
  const joints = new Uint8Array(data, count * 6, count * 4);
  const weights = new Uint8Array(data, count * 10, count * 4);
  const quads = new Uint16Array(data, count * 14);
  const place = (x: number, y: number, z: number): Point3 => [x * UNIT, -y * UNIT, -z * UNIT];
  const position = Array.from({ length: count }, (_, i) =>
    place(at[i * 3]! / 2000, at[i * 3 + 1]! / 2000, at[i * 3 + 2]! / 2000),
  );
  const normal = new Float32Array(count * 3);
  const indices = new Uint16Array((quads.length / 4) * 6);
  for (let q = 0; q < quads.length / 4; q++) {
    const [a, b, c, d] = quads.subarray(q * 4, q * 4 + 4) as unknown as [
      number,
      number,
      number,
      number,
    ];
    indices.set([a, b, c, a, c, d], q * 6);
    const [p, r, s, t] = [position[a]!, position[b]!, position[c]!, position[d]!];
    const [u, v] = [
      [s[0] - p[0], s[1] - p[1], s[2] - p[2]] as Point3,
      [t[0] - r[0], t[1] - r[1], t[2] - r[2]] as Point3,
    ];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const i of [a, b, c, d]) for (const k of [0, 1, 2]) normal[i * 3 + k]! += n[k]!;
  }
  const bones = meta.bones.map(([name, parent, x, y, z]) => ({
    name,
    parent,
    at: place(x, y, z),
  }));
  const eyes = position.slice(count - meta.eyes).filter(([x]) => x > 0);
  const eye = [0, 1, 2].map((k) => eyes.reduce((sum, p) => sum + p[k]!, 0) / eyes.length) as Point3;
  const marks = { ...Object.fromEntries(bones.map((b) => [b.name, b.at])), eye };
  const total = count + SOLIDS.points.length;
  const vertices = new ArrayBuffer(total * STRIDE);
  const floats = new Float32Array(vertices);
  const bytes = new Uint8Array(vertices);
  for (let i = 0; i < count; i++) {
    const n = normal.subarray(i * 3, i * 3 + 3);
    const size = Math.hypot(...n) || 1;
    const at = position[i]!;
    // 髪の厚み
    const thick = i < count - meta.eyes ? hairAt(at, eye) * 1.1 : 0;
    floats.set(
      [0, 1, 2].map((k) => at[k]! + (n[k]! / size) * thick),
      i * 8,
    );
    floats.set([n[0]! / size, n[1]! / size, n[2]! / size], i * 8 + 3);
    bytes.set(joints.subarray(i * 4, i * 4 + 4), i * STRIDE + 24);
    bytes.set(weights.subarray(i * 4, i * 4 + 4), i * STRIDE + 28);
  }
  for (const [i, point] of SOLIDS.points.entries()) {
    floats.set(point, (count + i) * 8);
    bytes[(count + i) * STRIDE + 28] = 255;
  }
  const skin: Rig["skin"] = [];
  for (let i = 0; i < count; i += 11) {
    skin.push({
      at: position[i]!,
      bones: [0, 1, 2, 3]
        .map((k) => [joints[i * 4 + k]!, weights[i * 4 + k]! / 255] as [number, number])
        .filter(([, w]) => w > 0),
    });
  }
  return {
    rig: { bones, skin },
    vertices,
    indices: new Uint16Array([...indices, ...[...SOLIDS.box, ...SOLIDS.rod].map((i) => i + count)]),
    body: indices.length,
    firstEye: count - meta.eyes,
    marks,
  };
};

/** 1 点のバイト数。位置・法線・骨の番号・重みの順 */
export const STRIDE = 32;

/** 1 辺が 2 の箱と、x 軸に沿った半径 1 の棒 */
export const SOLIDS = (() => {
  const points: number[][] = [];
  const box: number[] = [];
  const rod: number[] = [];
  const quad = (to: number[], corners: [Point3, Point3][]) => {
    const i = points.length;
    for (const [p, n] of corners) points.push([...p, ...n]);
    to.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  for (const axis of [0, 1, 2])
    for (const sign of [-1, 1]) {
      const at = (u: number, v: number): [Point3, Point3] => {
        const p = [0, 0, 0] as Point3;
        const n = [0, 0, 0] as Point3;
        p[axis] = sign;
        n[axis] = sign;
        p[(axis + 1) % 3] = u;
        p[(axis + 2) % 3] = v;
        return [p, n];
      };
      quad(box, [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)]);
    }
  const sides = 24;
  for (let i = 0; i < sides; i++) {
    const [a, b] = [i, i + 1].map((k) => {
      const angle = (k / sides) * Math.PI * 2;
      return [Math.cos(angle), Math.sin(angle)] as const;
    }) as [readonly [number, number], readonly [number, number]];
    const wall = ([y, z]: readonly [number, number], x: number): [Point3, Point3] => [
      [x, y, z],
      [0, y, z],
    ];
    quad(rod, [wall(a, -1), wall(a, 1), wall(b, 1), wall(b, -1)]);
    for (const x of [-1, 1])
      quad(
        rod,
        ([[0, 0], a, b, b] as const).map(([y, z]) => [
          [x, y, z],
          [x, 0, 0],
        ]),
      );
  }
  return { points, box, rod };
})();

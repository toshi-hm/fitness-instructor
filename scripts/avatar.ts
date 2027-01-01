// 図の人体(src/avatar.bin)を、MakeHuman の CC0 素材から作る。
// 使い方: bun scripts/avatar.ts <素材を置くフォルダ>（無いファイルは mpfb2 から取得する）
import { gunzipSync, gzipSync } from "node:zlib";

type V = [number, number, number];
const SOURCE = "https://raw.githubusercontent.com/makehumancommunity/mpfb2/HEAD/src/mpfb/data/";
const folder = Bun.argv[2];
if (!folder) throw new Error("素材を置くフォルダを指定してください");

const load = async (path: string) => {
  const file = Bun.file(`${folder}/${path.split("/").at(-1)}`);
  if (!(await file.exists())) {
    const response = await fetch(SOURCE + path);
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    await Bun.write(file, await response.arrayBuffer());
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  return new TextDecoder().decode(path.endsWith(".gz") ? gunzipSync(bytes) : bytes);
};

// 引き締まった大人の体格。数値は差分を足す割合
const SHAPE: [string, number][] = [
  ["asian-male-young", 0.6],
  ["asian-female-young", 0.4],
  ["universal-male-young-averagemuscle-averageweight", 0.6],
  ["universal-female-young-averagemuscle-averageweight", 0.4],
  ["universal-male-young-maxmuscle-averageweight", 0.2],
  ["universal-female-young-maxmuscle-averageweight", 0.15],
  ["proportions/male-young-averagemuscle-averageweight-idealproportions", 0.5],
  ["proportions/female-young-averagemuscle-averageweight-idealproportions", 0.3],
];

// 20 代前半の、中性的でやさしい顔立ち。左の部位は右にも同じだけ足す
const FACE: [string, number][] = [
  ["head/head-oval", 0.5],
  ["head/head-age-decr", 0.25],
  ["head/head-fat-decr", 0.2],
  ["chin/chin-width-decr", 0.6],
  ["chin/chin-bones-decr", 0.4],
  ["eyes/l-eye-scale-incr", 0.8],
  ["eyes/l-eye-height2-incr", 0.7],
  ["eyes/l-eye-height1-incr", 0.3],
  ["eyes/l-eye-height3-incr", 0.3],
  ["eyes/l-eye-bag-decr", 0.5],
  ["nose/nose-scale-horiz-decr", 0.4],
  ["nose/nose-point-width-decr", 0.4],
  ["nose/nose-flaring-decr", 0.3],
  ["mouth/mouth-angles-up", 0.5],
  ["mouth/mouth-scale-horiz-incr", 0.15],
];

const verts: V[] = [];
const groups = new Map<string, number[][]>();
let group = "";
for (const line of (await load("3dobjs/base.obj")).split("\n")) {
  const [kind, ...rest] = line.trim().split(/\s+/);
  if (kind === "v") verts.push(rest.map(Number) as V);
  if (kind === "g") group = rest[0]!;
  if (kind === "f") {
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push(rest.map((v) => Number.parseInt(v, 10) - 1));
  }
}
for (const [name, amount] of [
  ...SHAPE.map(([name, amount]) => [`macrodetails/${name}`, amount] as const),
  ...FACE.flatMap(([name, amount]) =>
    name.includes("/l-")
      ? ([
          [name, amount],
          [name.replace("/l-", "/r-"), amount],
        ] as const)
      : ([[name, amount]] as const),
  ),
]) {
  for (const line of (await load(`targets/${name}.target.gz`)).split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const [i, x, y, z] = line.split(/\s+/).map(Number) as [number, number, number, number];
    const v = verts[i]!;
    v[0] += x * amount;
    v[1] += y * amount;
    v[2] += z * amount;
  }
}

const mean = (ids: number[]): V => {
  const sum: V = [0, 0, 0];
  for (const id of ids) for (const k of [0, 1, 2] as const) sum[k] += verts[id]![k] / ids.length;
  return sum;
};
interface Bone {
  head: { cube_name?: string; vertex_indices?: number[] };
  parent: string;
}
const rig = (
  JSON.parse(await load("rigs/standard/rig.mixamo.json")) as {
    bones: Record<string, Bone>;
  }
).bones;
const weights = (
  JSON.parse(await load("rigs/standard/weights.mixamo.json")) as {
    weights: Record<string, [number, number][]>;
  }
).weights;
// 親が先に来る順に並べる
const names: string[] = [];
const visit = (parent: string) => {
  for (const [name, bone] of Object.entries(rig)) {
    if (bone.parent !== parent) continue;
    names.push(name);
    visit(name);
  }
};
visit("");
const bones = names.map((name) => {
  const { head, parent } = rig[name]!;
  const ids = head.cube_name
    ? [...new Set(groups.get(head.cube_name)!.flat())]
    : head.vertex_indices!;
  return { name: name.replace("mixamorig:", ""), parent: names.indexOf(parent), at: mean(ids) };
});

const faces = ["body", "helper-l-eye", "helper-r-eye"].flatMap((name) =>
  groups.get(name)!.map((ids) => ({ ids, eye: name !== "body" })),
);
const used = [...new Set(faces.flatMap((f) => f.ids))].sort((a, b) => a - b);
const index = new Map(used.map((id, i) => [id, i]));
const position = used.map((id) => verts[id]!);
const eye = new Set(faces.filter((f) => f.eye).flatMap((f) => f.ids.map((id) => index.get(id)!)));

// 胸と腹をならして、布の張りに見せる
const neighbours = new Map<number, Set<number>>();
for (const { ids } of faces)
  for (const [k, id] of ids.entries()) {
    const i = index.get(id)!;
    if (!neighbours.has(i)) neighbours.set(i, new Set());
    neighbours
      .get(i)!
      .add(index.get(ids[(k + 1) % 4]!)!)
      .add(index.get(ids[(k + 3) % 4]!)!);
  }
const relax = (rounds: number, inside: (v: V) => boolean) => {
  const cloth = position.flatMap((v, i) => (inside(v) ? [i] : []));
  for (let round = 0; round < rounds; round++) {
    const next = cloth.map((i): V => {
      const near = [...neighbours.get(i)!].map((j) => position[j]!);
      return [0, 1, 2].map((k) => near.reduce((sum, v) => sum + v[k]!, 0) / near.length) as V;
    });
    for (const [n, i] of cloth.entries()) position[i] = next[n]!;
  }
};
// 胸の先は点が密なので、まわりの面になじむまで続ける
relax(2000, ([x, y, z]) => z > 0.3 && Math.hypot(Math.abs(x) - 0.8, y - 3.2) < 0.6);
relax(14, ([x, y]) => Math.abs(x) < 1.75 && y > 0.6 && y < 4.5);

/** 真ん中で分けた髪。分け目とつむじから、房を頭に沿わせて流す */
const hair = (() => {
  const sight = mean([...eye].filter((i) => position[i]![0] > 0).map((i) => used[i]!));
  const middle: V = [0, sight[1] + 0.25, sight[2] - 0.85];
  const isEar = ([x, y, z]: V) =>
    Math.abs(x) > 0.66 && Math.hypot((y - sight[1] + 0.17) / 0.42, (z - sight[2] + 0.74) / 0.3) < 1;
  const scalp = faces.flatMap(({ ids, eye: isEye }) => {
    const v = ids.map((id) => position[index.get(id)!]!) as [V, V, V, V];
    if (isEye || v.some((p) => p[1] < sight[1] - 1.5 || isEar(p))) return [];
    return [[v[0], v[1], v[2]] as const, [v[0], v[2], v[3]] as const];
  });
  const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a: V, b: V): V => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  /** 頭の中心から見た、その向きの頭皮までの距離 */
  const radius = (direction: V) => {
    let far = 0;
    for (const [a, b, c] of scalp) {
      const [u, v] = [sub(b, a), sub(c, a)];
      const p = cross(direction, v);
      const det = dot(u, p);
      if (Math.abs(det) < 1e-9) continue;
      const from = sub(middle, a);
      const s = dot(from, p) / det;
      const q = cross(from, u);
      const t = dot(direction, q) / det;
      if (s >= 0 && t >= 0 && s + t <= 1) far = Math.max(far, dot(v, q) / det);
    }
    return far;
  };
  const toward = (azimuth: number, height: number): V => {
    const [a, h] = [(azimuth * Math.PI) / 180, (height * Math.PI) / 180];
    return [Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h)];
  };
  const mix = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t));
  const LOCKS = 22;
  const ACROSS = 6;
  const ALONG = 16;
  const points: V[] = [];
  const places: [number, number][] = [];
  const quads: number[][] = [];
  for (const side of [1, -1]) {
    for (let lock = 0; lock < LOCKS; lock++) {
      const start = points.length;
      // 房ごとに、長さと厚みを少し変える
      const noise = Math.sin(lock * 12.9898 + side * 78.233) * 43758.5453;
      const vary = noise - Math.floor(noise);
      for (let i = 0; i <= ACROSS; i++) {
        const u = i / ACROSS;
        // 隣の房と少し重ねる
        const s = (lock + u * 1.35 - 0.17) / LOCKS;
        const top = mix(30, 125, s / 0.6);
        const root = toward(top > 90 ? 180 : 0, top > 90 ? 180 - top : top);
        const azimuth = mix(36, 180, s);
        const low = s < 0.35 ? mix(-9, -18, s / 0.35) : mix(-18, -46, (s - 0.35) / 0.18);
        const bulge = Math.sin(Math.PI * u);
        const end = toward(azimuth, low + (1 - bulge) * 12 - vary * 12);
        const angle = Math.acos(dot(root, end));
        const line = Array.from({ length: ALONG + 1 }, (_, k): V => {
          const t = k / ALONG;
          const [p, q] = [Math.sin((1 - t) * angle), Math.sin(t * angle)];
          const d = [0, 1, 2].map((n) => (root[n]! * p + end[n]! * q) / Math.sin(angle)) as V;
          // 前髪は、根元で立ち上げてから横へ流す
          d[1] += Math.sin(Math.PI * t) * mix(0.16, 0, s / 0.3);
          const size = Math.hypot(...d);
          return d.map((n) => n / size) as V;
        });
        let far = line.map(radius);
        for (let k = 1; k < far.length; k++) if (!far[k]) far[k] = far[k - 1]!;
        for (let round = 0; round < 4; round++)
          far = far.map((v, k) => (v * 2 + (far[k - 1] ?? v) + (far[k + 1] ?? v)) / 4);
        for (const [k, d] of line.entries()) {
          const t = k / ALONG;
          // 耳にかかる所は、耳の外へ逃がす
          const ear = Math.max(0, 1 - Math.abs(azimuth - 92) / 30) * Math.max(0, t - 0.7) * 0.5;
          const lift =
            0.03 +
            (mix(0.14, 0.08, (s - 0.2) / 0.4) + vary * 0.04) * Math.sin(Math.PI * t ** 0.55) +
            mix(0.06, 0, s / 0.25) * t +
            ear;
          const ridge = (bulge - 0.4) * 0.05 * Math.sin(Math.PI * Math.min(1, t + 0.15));
          const r = far[k]! + lift + ridge;
          points.push([side * d[0] * r, middle[1] + d[1] * r, middle[2] + d[2] * r]);
          places.push([i, k]);
        }
      }
      const at = (i: number, k: number) => start + i * (ALONG + 1) + k;
      for (let i = 0; i < ACROSS; i++)
        for (let k = 0; k < ALONG; k++) {
          const quad = [at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k)];
          quads.push(side > 0 ? quad : quad.toReversed());
        }
    }
  }
  return { points, places, quads };
})();

const influence: [number, number][][] = used.map(() => []);
for (const [b, name] of names.entries())
  for (const [id, weight] of weights[name] ?? []) {
    const i = index.get(id);
    if (i !== undefined && weight > 0.001) influence[i]!.push([b, weight]);
  }
const head = names.indexOf("mixamorig:Head");
for (const i of eye) influence[i] = [[head, 1]];
// 点は、体・髪・目の順に並べる
const skinned = position.length - eye.size;
if (Math.min(...eye) !== skinned) throw new Error("目の点が末尾にありません");
position.splice(skinned, 0, ...hair.points);
influence.splice(skinned, 0, ...hair.points.map((): [number, number][] => [[head, 1]]));

const count = position.length;
const bytes = new DataView(new ArrayBuffer(count * 14));
for (const [i, v] of position.entries()) {
  for (const [k, value] of v.entries())
    bytes.setInt16((i * 3 + k) * 2, Math.round(value * 2000), true);
  const top = influence[i]!.toSorted((a, b) => b[1] - a[1]).slice(0, 4);
  const total = top.reduce((sum, [, w]) => sum + w, 0);
  if (!total) throw new Error(`重みのない点: ${i}`);
  const scaled = top.map(([, w]) => Math.round((w / total) * 255));
  scaled[0]! += 255 - scaled.reduce((sum, w) => sum + w, 0);
  for (const [k, [bone]] of top.entries()) {
    bytes.setUint8(count * 6 + i * 4 + k, bone);
    bytes.setUint8(count * 10 + i * 4 + k, scaled[k]!);
  }
}
// 髪の点は、使わない骨の番号の欄に、房の中の位置を入れる。毛の筋を描くのに使う
for (const [i, place] of hair.places.entries())
  for (const [k, v] of place.entries()) bytes.setUint8(count * 6 + (skinned + i) * 4 + 1 + k, v);
const quads = new Uint16Array([
  ...faces.flatMap((f) => f.ids.map((id) => index.get(id)! + (f.eye ? hair.points.length : 0))),
  ...hair.quads.flatMap((ids) => ids.map((i) => i + skinned)),
]);
const meta = new TextEncoder().encode(
  JSON.stringify({
    count,
    eyes: eye.size,
    hair: hair.points.length,
    bones: bones.map((b) => [b.name, b.parent, ...b.at.map((v) => Math.round(v * 2000) / 2000)]),
  }),
);
const size = new Uint8Array(new Uint32Array([meta.length]).buffer);
const packed = gzipSync(
  Buffer.concat([size, meta, new Uint8Array(bytes.buffer), new Uint8Array(quads.buffer)]),
  { level: 9 },
);
await Bun.write(`${import.meta.dir}/../src/avatar.bin`, packed);
console.info({
  count,
  quads: quads.length / 4,
  bytes: packed.length,
  top: Math.max(...position.map((v) => v[1])),
  low: Math.min(...position.map((v) => v[1])),
});
for (const b of bones)
  if (!/Hand.+\d/.test(b.name)) console.info(b.name, b.at.map((v) => v.toFixed(2)).join(" "));

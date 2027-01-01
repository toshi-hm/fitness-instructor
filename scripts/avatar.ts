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
for (const [name, amount] of SHAPE) {
  for (const line of (await load(`targets/macrodetails/${name}.target.gz`)).split("\n")) {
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

const influence: [number, number][][] = used.map(() => []);
for (const [b, name] of names.entries())
  for (const [id, weight] of weights[name] ?? []) {
    const i = index.get(id);
    if (i !== undefined && weight > 0.001) influence[i]!.push([b, weight]);
  }
const head = names.indexOf("mixamorig:Head");
for (const i of eye) influence[i] = [[head, 1]];

const count = used.length;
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
const quads = new Uint16Array(faces.flatMap((f) => f.ids.map((id) => index.get(id)!)));
const meta = new TextEncoder().encode(
  JSON.stringify({
    count,
    eyes: [...eye].length,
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

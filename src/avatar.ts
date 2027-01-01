/** やり方の図の人体を WebGL で描く。素材と作り方は scripts/avatar.ts */
import avatarUrl from "./avatar.bin?url";
import { type Model, parse, SOLIDS, STRIDE } from "./avatarModel.ts";
import { ASPECT, type BonePose, FLOOR, type Prop, type Scene, type View } from "./avatarPose.ts";
import type { Point3 } from "./figure.ts";

const MAX_BONES = 52;

let loading: Promise<void> | null = null;
/** 読み込みの状態は、全部の図で共有する */
const listeners = new Set<() => void>();
let state: { model: Model | null; failed: boolean } = { model: null, failed: false };
const update = (next: typeof state) => {
  state = next;
  for (const listener of listeners) listener();
};
export const avatarState = () => state;
export const subscribeAvatar = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

let packed: Promise<ArrayBuffer> | null = null;
/** 素材だけを先に取っておく。あとで通信が切れても、図を開ける */
export const fetchAvatar = () => {
  packed ??= fetch(avatarUrl)
    .then((response) => {
      if (!response.ok || !response.body) throw new Error("図を読み込めませんでした");
      return new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    })
    .catch((error: unknown) => {
      packed = null;
      throw error;
    });
  return packed;
};

/** 読み込めていなければ読み込む。失敗したあとに呼ぶと、もう一度試す */
export const loadAvatar = () => {
  loading ??= fetchAvatar()
    .then((buffer) => {
      const model = parse(buffer);
      // WebGL が使えない端末では、ここで失敗にする
      renderer ??= create(model);
      update({ model, failed: false });
    })
    .catch(() => {
      loading = null;
      update({ model: null, failed: true });
    });
};

const VERTEX = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in uvec4 joints;
layout(location=3) in vec4 weights;
uniform vec4 bones[${MAX_BONES * 3}];
uniform mat4 camera;
uniform float ground;
flat out float vEye;
flat out float vHair;
out vec2 vStrand;
uniform int firstHair;
uniform int firstEye;
out vec3 vRest;
out vec3 vNormal;
out vec3 vWorld;
void main() {
  vec4 a = vec4(0), b = vec4(0), c = vec4(0);
  for (int i = 0; i < 4; i++) {
    int j = int(joints[i]) * 3;
    a += bones[j] * weights[i];
    b += bones[j + 1] * weights[i];
    c += bones[j + 2] * weights[i];
  }
  vec4 p = vec4(position, 1);
  vWorld = vec3(dot(a, p), dot(b, p), dot(c, p));
  vNormal = vec3(dot(a.xyz, normal), dot(b.xyz, normal), dot(c.xyz, normal));
  vRest = position;
  vEye = gl_VertexID >= firstEye ? 1.0 : 0.0;
  vHair = gl_VertexID >= firstHair ? 1.0 - vEye : 0.0;
  vStrand = vec2(joints.yz);
  // 影は、光の向きに沿って床へ落とす
  if (ground > 0.0) vWorld += vec3(0.12, 1, 0.12) * (ground - vWorld.y);
  gl_Position = camera * vec4(vWorld, 1);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
flat in float vEye;
flat in float vHair;
in vec2 vStrand;
in vec3 vRest;
in vec3 vNormal;
in vec3 vWorld;
uniform vec3 eye;
uniform vec4 plain;
uniform vec3 shirt;
uniform vec3 shorts;
uniform vec3 shoulder;
uniform vec3 elbow;
uniform vec3 neck;
uniform vec3 hip;
uniform vec3 knee;
uniform vec3 iris;
out vec4 color;
float over(float edge, float v) {
  float w = fwidth(v);
  return smoothstep(edge - w, edge + w, v);
}
void main() {
  if (plain.a < 0.9) { color = vec4(plain.rgb * plain.a, plain.a); return; }
  vec3 n = normalize(vNormal);
  vec3 view = normalize(eye - vWorld);
  vec3 base = plain.rgb;
  float soft = 0.0;
  if (plain.r < 0.0) {
    vec3 p = vec3(abs(vRest.x), vRest.yz);
    vec3 skin = vec3(0.86, 0.64, 0.50);
    vec3 arm = normalize(elbow - shoulder);
    float along = dot(p - shoulder, arm);
    // 腕の軸から遠い所は、胴とみなす
    float limb = max(1.0 - step(5.0, length(p - shoulder - arm * along)), step(11.5, p.x));
    float cuff = length(elbow - shoulder) * 0.62;
    float sleeve = 1.0 - limb * over(cuff, along);
    // 襟ぐりは、首を囲む楕円。あごと頭は含めない
    float rim = length(vec3(p.x / 4.6, (p.y - neck.y + 1.0) / 4.4, (p.z + 0.6) / 4.2));
    float collar = over(1.0, rim) * step(neck.y - 0.3, p.y);
    float hem = hip.y - 0.6;
    float top = sleeve * collar * (1.0 - over(hem, p.y));
    float leg = (p.y - hip.y) / (knee.y - hip.y);
    float torso = 1.0 - step(hip.x + 7.0, p.x);
    float pants = over(-0.2, leg) * (1.0 - over(0.7, leg)) * torso;
    soft = 1.0 - max(top, pants);
    base = mix(skin, shorts, pants);
    // すその縁取り
    base = mix(base, shorts * 1.5, pants * over(0.66, leg));
    base = mix(base, shirt, top);
    base = mix(base, shirt * 0.72, top * max(limb * over(cuff - 0.7, along), max(over(hem - 0.7, p.y) * (1.0 - limb), 1.0 - over(1.15, rim))));
    vec3 e = p - iris;
    float line = iris.y - 3.4 + 6.4 * smoothstep(iris.z + 1.2, iris.z + 5.0, p.z);
    float ear = step(3.4, p.x) * step(length(vec2((e.y - 0.85) / 1.75, (e.z - 3.55) / 1.05)), 1.0);
    float hair = (1.0 - over(line - 0.5, p.y)) * soft * (1.0 - ear);
    float strand = 0.85 + 0.15 * sin(atan(vRest.x, p.z + 1.0) * 60.0 + p.y * 1.5);
    vec3 dark = vec3(0.09, 0.075, 0.075);
    base = mix(base, dark * strand, hair);
    // 眉は、ゆるい弧で外へ細くなる
    float brow = smoothstep(1.0, 0.5, length(vec2((e.x - 0.08) / 1.12, (e.y + 1.3 - 0.1 * e.x * e.x) / (0.24 - 0.07 * e.x)))) * step(e.z, 0.5);
    base = mix(base, dark, brow * 0.75);
    float lips = smoothstep(1.0, 0.6, length(vec2(p.x / 1.05, (e.y - 3.6) / 0.42))) * step(e.z, 1.0);
    base = mix(base, vec3(0.78, 0.47, 0.42), lips * 0.6);
    // 上まぶたのきわと、二重の線
    float near = step(e.z, 0.6) * smoothstep(0.78, 0.6, abs(e.x));
    float lid = e.y + 0.3 - 0.75 * e.x * e.x;
    base = mix(base, dark, near * smoothstep(0.08, 0.04, abs(lid + 0.02)) * 0.9);
    base = mix(base, vec3(0.55, 0.33, 0.25), near * smoothstep(0.045, 0.01, abs(lid + 0.2 + 0.06 * e.x)) * 0.8);
    if (vEye > 0.5) {
      float d = length(e.xy);
      base = mix(vec3(0.95), vec3(0.24, 0.14, 0.09), 1.0 - over(0.36, d));
      base = mix(base, vec3(0.05, 0.03, 0.03), smoothstep(0.2, 0.15, d) + smoothstep(0.3, 0.36, d) * step(d, 0.37) * 0.6);
      // まぶたの影と、瞳の光
      base *= 0.55 + 0.45 * smoothstep(-0.28, -0.08, lid - 0.3);
      base = mix(base, vec3(1.3), smoothstep(0.09, 0.06, length(vec2(vRest.x - sign(vRest.x) * iris.x + 0.12, e.y + 0.12))));
      soft = 0.0;
    }
    soft *= 1.0 - hair;
    if (vHair > 0.5) {
      // 房に沿って流れる毛の筋と、頭を巻くつや
      float fine = 0.5 + 0.25 * sin(vStrand.x * 9.0) + 0.25 * sin(vStrand.x * 23.0 + 1.0);
      // 小さく描くときは、ちらつかないように筋を消す
      fine = mix(fine, 0.5, smoothstep(0.05, 0.2, fwidth(vStrand.x)));
      float ring = smoothstep(2.5, 5.5, vStrand.y) * smoothstep(9.5, 5.5, vStrand.y);
      base = dark * (0.75 + 0.6 * fine) + vec3(0.13, 0.12, 0.13) * ring * fine;
      soft = 0.0;
    }
  }
  vec3 light = normalize(vec3(-0.35, -0.8, -0.55));
  light = normalize(vec3(eye.x - 60.0, 0, eye.z) * 0.004 + vec3(0, -0.8, 0) + cross(normalize(vec3(eye.x - 60.0, 0, eye.z)), vec3(0, 1, 0)) * 0.4);
  float d = dot(n, light);
  float wrap = clamp((d + 0.45) / 1.45, 0.0, 1.0);
  vec3 lit = base * (vec3(0.42, 0.44, 0.50) + vec3(0.80, 0.76, 0.70) * wrap);
  lit += base * vec3(0.18, 0.05, 0.02) * soft * smoothstep(0.5, 0.0, abs(d));
  float edge = pow(1.0 - max(dot(n, view), 0.0), 3.0);
  lit += vec3(0.16) * edge;
  vec3 h = normalize(light + view);
  lit += vec3(0.07) * soft * pow(max(dot(n, h), 0.0), 24.0);
  color = vec4(lit, 1);
}`;
const DISTANCE = 420;
export const cameraOf = ({ pitch, center, width }: View, yaw: number) => {
  const [cy, sy] = [Math.cos((yaw * Math.PI) / 180), Math.sin((yaw * Math.PI) / 180)];
  const [cp, sp] = [Math.cos((pitch * Math.PI) / 180), Math.sin((pitch * Math.PI) / 180)];
  // 右・下・奥
  const right: Point3 = [cy, 0, sy];
  const ahead: Point3 = [-sy * cp, sp, cy * cp];
  const down: Point3 = [sy * sp, cp, -cy * sp];
  const at = (axis: Point3) => -(axis[0] * center[0] + axis[1] * center[1] + axis[2] * center[2]);
  const f = (2 * DISTANCE) / width;
  const [near, far] = [DISTANCE - 150, DISTANCE + 150];
  const [a, b] = [(far + near) / (far - near), (-2 * far * near) / (far - near)];
  const w = [...ahead, at(ahead) + DISTANCE] as const;
  const rows = [
    [...right, at(right)].map((v) => v * f),
    [...down, at(down)].map((v) => -v * f * ASPECT),
    w.map((v, i) => v * a + (i === 3 ? b : 0)),
    [...w],
  ];
  const matrix = new Float32Array(16);
  for (const [r, row] of rows.entries()) for (const [c, v] of row.entries()) matrix[c * 4 + r] = v;
  const eye: Point3 = [
    center[0] - ahead[0] * DISTANCE,
    center[1] - ahead[1] * DISTANCE,
    center[2] - ahead[2] * DISTANCE,
  ];
  return { matrix, eye };
};

const create = (model: Model) => {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: true, stencil: true });
  if (!gl) throw new Error("この端末では図を表示できません");
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost())
      throw new Error(gl.getShaderInfoLog(shader) ?? "shader");
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  gl.bindVertexArray(gl.createVertexArray());
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, model.vertices, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, model.indices, gl.STATIC_DRAW);
  for (const i of [0, 1, 2, 3]) gl.enableVertexAttribArray(i);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE, 0);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, STRIDE, 12);
  gl.vertexAttribIPointer(2, 4, gl.UNSIGNED_BYTE, STRIDE, 24);
  gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, STRIDE, 28);
  gl.enable(gl.DEPTH_TEST);
  const mark = (name: string, value: string) => gl.uniform3fv(uniform(name), model.marks[value]!);
  mark("shoulder", "LeftArm");
  mark("elbow", "LeftForeArm");
  mark("neck", "Neck");
  mark("hip", "LeftUpLeg");
  mark("knee", "LeftLeg");
  mark("iris", "eye");
  gl.uniform1i(uniform("firstHair"), model.firstHair);
  gl.uniform1i(uniform("firstEye"), model.firstEye);
  const matrices = new Float32Array(MAX_BONES * 12);
  const pack = (i: number, { turn, at }: BonePose, from: Point3) => {
    for (const k of [0, 1, 2] as const) {
      const row = [turn[0][k], turn[1][k], turn[2][k]] as const;
      matrices.set(
        [...row, at[k] - row[0] * from[0] - row[1] * from[1] - row[2] * from[2]],
        i * 12 + k * 4,
      );
    }
  };
  const [bonesAt, plainAt, groundAt, cameraAt, eyeAt] = [
    "bones",
    "plain",
    "ground",
    "camera",
    "eye",
  ].map(uniform) as [
    WebGLUniformLocation,
    WebGLUniformLocation,
    WebGLUniformLocation,
    WebGLUniformLocation,
    WebGLUniformLocation,
  ];
  gl.uniform3f(uniform("shirt"), 0.13, 0.55, 0.41);
  gl.uniform3f(uniform("shorts"), 0.2, 0.25, 0.3);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const draw = ({ poses, props }: Scene, mat: Prop, view: View, yaw: number, width: number) => {
    const height = Math.round(width / ASPECT);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    const { matrix, eye } = cameraOf(view, yaw);
    gl.uniformMatrix4fv(cameraAt, false, matrix);
    gl.uniform3fv(eyeAt, eye);
    const solid = ({ shape, turn, at, color }: Prop) => {
      const [r, g, b, a] = COLORS[color];
      gl.uniform4f(plainAt, r!, g!, b!, a!);
      pack(0, { turn, at }, [0, 0, 0]);
      gl.uniform4fv(bonesAt, matrices.subarray(0, 12));
      const start = model.body + (shape === "box" ? 0 : SOLIDS.box.length);
      gl.drawElements(gl.TRIANGLES, SOLIDS[shape].length, gl.UNSIGNED_SHORT, start * 2);
    };
    const figure = () => {
      for (const [i, pose] of poses.entries()) pack(i, pose, model.rig.bones[i]!.at);
      gl.uniform4fv(bonesAt, matrices);
      gl.drawElements(gl.TRIANGLES, model.body, gl.UNSIGNED_SHORT, 0);
    };
    gl.uniform1f(groundAt, 0);
    gl.enable(gl.BLEND);
    solid(mat);
    gl.disable(gl.BLEND);
    for (const prop of props) if (prop.color !== "wall") solid(prop);
    gl.uniform4f(plainAt, -1, 0, 0, 1);
    figure();
    gl.enable(gl.BLEND);
    // 重なっても濃くならないように、影は 1 度だけ塗る
    gl.enable(gl.STENCIL_TEST);
    gl.stencilFunc(gl.EQUAL, 0, 255);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
    gl.uniform1f(groundAt, FLOOR - 0.05);
    gl.uniform4f(plainAt, 0, 0, 0, 0.22);
    figure();
    gl.disable(gl.STENCIL_TEST);
    gl.uniform1f(groundAt, 0);
    for (const prop of props) if (prop.color === "wall") solid(prop);
    gl.disable(gl.BLEND);
    return canvas;
  };
  return { draw, lost: () => gl.isContextLost() };
};
/** mat と wall は透かして、明るい画面でも暗い画面でも使えるようにする */
const COLORS: Record<Prop["color"], [number, number, number, number]> = {
  mat: [0.36, 0.62, 0.5, 0.32],
  seat: [0.42, 0.47, 0.52, 1],
  metal: [0.3, 0.33, 0.36, 1],
  towel: [0.93, 0.9, 0.82, 1],
  wall: [0.5, 0.56, 0.54, 0.28],
};
let renderer: ReturnType<typeof create> | null = null;

/** 図を 1 枚描く。WebGL の画面は全部の図で使い回し、できた絵を写す */
export const paintAvatar = (
  canvas: HTMLCanvasElement,
  model: Model,
  yaw: number,
  { view, mat }: { view: View; mat: Prop },
  layers: { scene: Scene; opacity?: number }[],
) => {
  const width = Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 3));
  const context = canvas.getContext("2d");
  if (!width || !context) return;
  if (canvas.width !== width) {
    canvas.width = width;
    canvas.height = Math.round(width / ASPECT);
  }
  // iOS は、裏に回したアプリの WebGL を止めることがある
  if (renderer?.lost()) renderer = null;
  renderer ??= create(model);
  context.clearRect(0, 0, canvas.width, canvas.height);
  for (const { scene, opacity = 1 } of layers) {
    context.globalAlpha = opacity;
    context.drawImage(renderer.draw(scene, mat, view, yaw, width), 0, 0);
  }
};

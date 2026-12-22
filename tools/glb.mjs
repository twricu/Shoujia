// 极简 GLB 写出器和低多边形建模工具，供 gen-assets.mjs 使用。没有第三方依赖。
// 约定（D63 §2）：单位米，+Y 向上，+Z 为正前方，+X 为角色左手边；平直着色。
export const rad = (d) => (d * Math.PI) / 180;

// 欧拉角（度）→ 四元数 [x, y, z, w]，顺序 Y → X → Z
export function quat(x = 0, y = 0, z = 0) {
  const [a, b, c] = [rad(x) / 2, rad(y) / 2, rad(z) / 2];
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)];
  return [sx * cy * cz + cx * sy * sz, cx * sy * cz - sx * cy * sz, cx * cy * sz - sx * sy * cz, cx * cy * cz + sx * sy * sz];
}
const rotate = ([x, y, z], [qx, qy, qz, qw]) => {
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  return [x + qw * tx + qy * tz - qz * ty, y + qw * ty + qz * tx - qx * tz, z + qw * tz + qx * ty - qy * tx];
};

// 一个网格：按材质名分组的三角形
export class Mesh {
  constructor(origin = [0, 0, 0]) { this.tris = {}; this.o = origin; }
  tri(mat, a, b, c) { (this.tris[mat] ??= []).push([a, b, c].map((p) => p.map((v, i) => v - this.o[i]))); return this; }
  poly(mat, pts) { for (let i = 1; i < pts.length - 1; i++) this.tri(mat, pts[0], pts[i], pts[i + 1]); return this; }
  // 一个封闭实体：先画完，再按体积符号统一让所有面朝外
  solid(mat, build) {
    const tmp = new Mesh(); build(tmp);
    const all = Object.values(tmp.tris).flat();
    const vol = all.reduce((v, [a, b, c]) => v + a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]), 0);
    for (const [a, b, c] of all) vol < 0 ? this.tri(mat, a, c, b) : this.tri(mat, a, b, c);
    return this;
  }
  // 由上下两个多边形环围成的柱体
  loft(mat, bottom, top) { return this.solid(mat, (m) => m.rawLoft(mat, bottom, top)); }
  rawLoft(mat, bottom, top) {
    const n = bottom.length;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.poly(mat, [bottom[i], top[i], top[j], bottom[j]]); }
    this.poly(mat, top.slice().reverse()); this.poly(mat, bottom); return this;
  }
  // 长方体：中心 c，尺寸 s；taper 为顶面缩放；rot 为绕中心旋转的欧拉角
  box(mat, c, s, { taper = [1, 1], rot = [0, 0, 0] } = {}) {
    const q = quat(...rot), [w, h, d] = s.map((v) => v / 2);
    const ring = (y, kx, kz) => [[-w * kx, y, -d * kz], [w * kx, y, -d * kz], [w * kx, y, d * kz], [-w * kx, y, d * kz]].map((p) => rotate(p, q).map((v, i) => v + c[i]));
    return this.loft(mat, ring(-h, 1, 1), ring(h, taper[0], taper[1]));
  }
  // 从 a 到 b 的圆柱 / 圆锥，n 边
  rod(mat, a, b, r0, r1 = r0, n = 6) {
    const d = b.map((v, i) => v - a[i]), len = Math.hypot(...d), y = d.map((v) => v / len);
    const ref = Math.abs(y[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    let x = cross(ref, y); const xl = Math.hypot(...x); x = x.map((v) => v / xl);
    const z = cross(x, y);
    const ring = (o, r) => Array.from({ length: n }, (_, i) => { const t = (-2 * Math.PI * (i + 0.5)) / n; return o.map((v, k) => v + r * (Math.cos(t) * x[k] + Math.sin(t) * z[k])); });
    return this.loft(mat, ring(a, Math.max(r0, 1e-3)), ring(b, Math.max(r1, 1e-3)));
  }
  // 低多边形椭球
  ball(mat, c, r, { n = 8, m = 5, from = 0, to = 1 } = {}) {
    const R = Array.isArray(r) ? r : [r, r, r];
    const at = (i, j) => { const t = Math.PI * (from + ((to - from) * j) / m), p = (2 * Math.PI * i) / n; return [c[0] + R[0] * Math.sin(t) * Math.cos(p), c[1] + R[1] * Math.cos(t), c[2] + R[2] * Math.sin(t) * Math.sin(p)]; };
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const [a, b, d, e] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      if (j > 0 || from > 0) this.tri(mat, a, b, d);
      if (j < m - 1 || to < 1) this.tri(mat, a, d, e);
    }
    return this;
  }
  count() { return Object.values(this.tris).reduce((n, t) => n + t.length, 0); }
}

// nodes: [{ name, parent, t, q, mesh }]；clips: [{ name, tracks: [{ node, path, times, values }] }]
export function writeGlb({ nodes, clips = [], materials }) {
  const chunks = []; let offset = 0;
  const views = [], accessors = [];
  const push = (arr, type, target, minmax) => {
    const buf = Buffer.from(Float32Array.from(arr.flat()).buffer);
    views.push({ buffer: 0, byteOffset: offset, byteLength: buf.length, ...(target ? { target } : {}) });
    chunks.push(buf); offset += buf.length;
    const size = { SCALAR: 1, VEC3: 3, VEC4: 4 }[type], flat = Float32Array.from(arr.flat());
    const acc = { bufferView: views.length - 1, componentType: 5126, count: flat.length / size, type };
    if (minmax) { acc.min = []; acc.max = []; for (let k = 0; k < size; k++) { let lo = Infinity, hi = -Infinity; for (let i = k; i < flat.length; i += size) { lo = Math.min(lo, flat[i]); hi = Math.max(hi, flat[i]); } acc.min.push(lo); acc.max.push(hi); } }
    accessors.push(acc); return accessors.length - 1;
  };
  const matIndex = {}, mats = [], meshes = [];
  const mat = (name) => {
    if (name in matIndex) return matIndex[name];
    const m = materials[name]; if (!m) throw new Error(`unknown material ${name}`);
    const lin = [1, 3, 5].map((i) => { const v = parseInt(m.color.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    mats.push({ name, pbrMetallicRoughness: { baseColorFactor: [...lin, 1], metallicFactor: m.metallic ?? 0, roughnessFactor: m.roughness ?? 0.9 } });
    return (matIndex[name] = mats.length - 1);
  };
  const index = Object.fromEntries(nodes.map((n, i) => [n.name, i]));
  const outNodes = nodes.map((n) => {
    const o = { name: n.name };
    if (n.t?.some((v) => v)) o.translation = n.t;
    if (n.q) o.rotation = n.q;
    const children = nodes.flatMap((c, i) => (c.parent === n.name ? [i] : []));
    if (children.length) o.children = children;
    if (n.mesh && n.mesh.count()) {
      const primitives = Object.entries(n.mesh.tris).map(([name, tris]) => {
        const pos = [], nor = [];
        for (const [a, b, c] of tris) {
          const u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]);
          let k = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
          const l = Math.hypot(...k); if (l < 1e-10) continue; k = k.map((v) => v / l);
          pos.push(a, b, c); nor.push(k, k, k);
        }
        return { attributes: { POSITION: push(pos, 'VEC3', 34962, true), NORMAL: push(nor, 'VEC3', 34962) }, material: mat(name) };
      });
      meshes.push({ name: n.name, primitives }); o.mesh = meshes.length - 1;
    }
    return o;
  });
  const animations = clips.map((c) => {
    const samplers = [], channels = [];
    for (const t of c.tracks) {
      samplers.push({ input: push(t.times, 'SCALAR', 0, true), output: push(t.values, t.path === 'rotation' ? 'VEC4' : 'VEC3'), interpolation: 'LINEAR' });
      channels.push({ sampler: samplers.length - 1, target: { node: index[t.node], path: t.path } });
    }
    return { name: c.name, samplers, channels };
  });
  const json = {
    asset: { version: '2.0', generator: 'shoujia gen-assets' }, scene: 0,
    scenes: [{ nodes: nodes.flatMap((n, i) => (n.parent ? [] : [i])) }],
    nodes: outNodes, ...(meshes.length ? { meshes, materials: mats } : {}), accessors, bufferViews: views, buffers: [{ byteLength: offset }],
    ...(animations.length ? { animations } : {}),
  };
  const pad = (b, ch) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, ch)]);
  const js = pad(Buffer.from(JSON.stringify(json)), 0x20), bin = pad(Buffer.concat(chunks), 0);
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + js.length + bin.length, 8);
  const ch = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
  return Buffer.concat([head, ch(js.length, 0x4e4f534a), js, ch(bin.length, 0x004e4942), bin]);
}

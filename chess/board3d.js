// The 3D board: plain WebGL, no library. It draws only when something changes.
// Pieces are lathed from profiles, knights are extruded from the same outline as the flat art,
// and tiles (xiangqi, janggi, shogi) wear a texture cut from the SVG art.
import { KNIGHT_OUTLINE, THEMES, boardInner, layout2D, pieceSVG, artFor } from './art.js';
import { NEUTRAL } from './engine/core.js';

const VS = `attribute vec3 p;attribute vec3 n;attribute vec2 uv;uniform mat4 vp,m;varying vec3 vn;varying vec2 vu;varying vec3 vw;
void main(){vec4 w=m*vec4(p,1.);vw=w.xyz;vn=mat3(m)*n;vu=uv;gl_Position=vp*w;}`;
const FS = `precision mediump float;varying vec3 vn;varying vec2 vu;varying vec3 vw;uniform vec4 col;uniform float tex,lit;uniform sampler2D map;uniform vec3 eye;
void main(){vec4 c=col;if(tex>.5){vec4 t=texture2D(map,vu);c=vec4(mix(c.rgb,t.rgb,t.a),c.a*(lit>.5?1.:t.a));}
if(lit>.5){vec3 N=normalize(vn),L=normalize(vec3(.45,.9,.35)),V=normalize(eye-vw),H=normalize(L+V);float d=max(dot(N,L),0.);float s=pow(max(dot(N,H),0.),36.)*.28;float a=.46+.18*N.y;
gl_FragColor=vec4(c.rgb*(a+d*.62)+s,c.a);}else gl_FragColor=c;}`;

// ---------- small matrix helpers (column-major)

const persp = (fov, asp, near, far) => { const f = 1 / Math.tan(fov / 2), d = 1 / (near - far); return [f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * d, -1, 0, 0, 2 * far * near * d, 0]; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
function lookAt(e, c, u) {
  const z = norm(sub(e, c)), x = norm(cross(u, z)), y = cross(z, x);
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1];
}
function mul(a, b) {
  const o = new Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; }
  return o;
}
function invert(m) {
  const a = m, o = new Array(16);
  const b00 = a[0] * a[5] - a[1] * a[4], b01 = a[0] * a[6] - a[2] * a[4], b02 = a[0] * a[7] - a[3] * a[4], b03 = a[1] * a[6] - a[2] * a[5], b04 = a[1] * a[7] - a[3] * a[5], b05 = a[2] * a[7] - a[3] * a[6];
  const b06 = a[8] * a[13] - a[9] * a[12], b07 = a[8] * a[14] - a[10] * a[12], b08 = a[8] * a[15] - a[11] * a[12], b09 = a[9] * a[14] - a[10] * a[13], b10 = a[9] * a[15] - a[11] * a[13], b11 = a[10] * a[15] - a[11] * a[14];
  const det = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
  o[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * det; o[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * det; o[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * det; o[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * det;
  o[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * det; o[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * det; o[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * det; o[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * det;
  o[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * det; o[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * det; o[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * det; o[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * det;
  o[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * det; o[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * det; o[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * det; o[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * det;
  return o;
}

// ---------- meshes

function lathe(profile, seg = 20) {
  // Profile runs bottom to top as [radius, height]. Normals come from the profile's slope.
  const pos = [], nor = [], uv = [], idx = [];
  const rows = profile.length;
  for (let i = 0; i < rows; i++) {
    const [r, y] = profile[i];
    const prev = profile[Math.max(i - 1, 0)], next = profile[Math.min(i + 1, rows - 1)];
    let nx = next[1] - prev[1], ny = prev[0] - next[0];
    const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    for (let s = 0; s <= seg; s++) {
      const a = (s / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      pos.push(r * ca, y, r * sa); nor.push(nx * ca, ny, nx * sa); uv.push(0, 0);
    }
  }
  for (let i = 0; i < rows - 1; i++) for (let s = 0; s < seg; s++) {
    const a = i * (seg + 1) + s, b = a + seg + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  return { pos, nor, uv, idx };
}
function merge(...ms) {
  const o = { pos: [], nor: [], uv: [], idx: [] };
  for (const m of ms) {
    const base = o.pos.length / 3;
    o.pos.push(...m.pos); o.nor.push(...m.nor); o.uv.push(...m.uv);
    for (const i of m.idx) o.idx.push(i + base);
  }
  return o;
}
const shift = (m, x, y, z, s = 1) => ({ ...m, pos: m.pos.map((v, i) => v * s + (i % 3 === 0 ? x : i % 3 === 1 ? y : z)) });
function sphere(r, seg = 10) {
  const p = [];
  for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 + (i / 8) * Math.PI; p.push([Math.cos(a) * r, Math.sin(a) * r]); }
  return lathe(p, seg);
}
function box(hx, hy, hz) {
  const f = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [1, 0, 0], [0, -1, 0]]];
  const o = { pos: [], nor: [], uv: [], idx: [] };
  const h = [hx, hy, hz];
  for (const [n, u, v] of f) {
    const b = o.pos.length / 3;
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      for (let k = 0; k < 3; k++) o.pos.push((n[k] + u[k] * su + v[k] * sv) * h[k]);
      o.nor.push(...n); o.uv.push(0, 0);
    }
    o.idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
  }
  return o;
}

// Ear clipping for the simple outlines we extrude.
function triangulate(pts) {
  const idx = [], list = pts.map((_, i) => i);
  let area = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; }
  const ccw = area > 0;
  const inTri = (p, a, b, c) => {
    const s = (u, v, w) => (u[0] - w[0]) * (v[1] - w[1]) - (v[0] - w[0]) * (u[1] - w[1]);
    const d1 = s(p, a, b), d2 = s(p, b, c), d3 = s(p, c, a);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  };
  let guard = 0;
  while (list.length > 2 && guard++ < 2000) {
    let cut = false;
    for (let i = 0; i < list.length; i++) {
      const ia = list[(i + list.length - 1) % list.length], ib = list[i], ic = list[(i + 1) % list.length], a = pts[ia], b = pts[ib], c = pts[ic];
      const cr = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (ccw ? cr <= 0 : cr >= 0) continue;
      if (list.some(j => j !== ia && j !== ib && j !== ic && inTri(pts[j], a, b, c))) continue;
      idx.push(ia, ib, ic); list.splice(i, 1); cut = true;
      break;
    }
    if (!cut) break;
  }
  return { idx, ccw };
}

function extrude(outline, depth) {
  // Outline in the x/y plane (y up), extruded along z with hard side normals.
  const { idx } = triangulate(outline);
  const o = { pos: [], nor: [], uv: [], idx: [] }, d = depth / 2;
  const n = outline.length;
  for (const sgn of [1, -1]) {
    const base = o.pos.length / 3;
    for (const [x, y] of outline) { o.pos.push(x, y, d * sgn); o.nor.push(0.0, 0.1, sgn); o.uv.push(0, 0); }
    for (let i = 0; i < idx.length; i += 3) sgn > 0 ? o.idx.push(idx[i] + base, idx[i + 1] + base, idx[i + 2] + base) : o.idx.push(idx[i] + base, idx[i + 2] + base, idx[i + 1] + base);
  }
  let area = 0;
  for (let i = 0; i < n; i++) { const a = outline[i], b = outline[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const s = area > 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const a = outline[i], b = outline[(i + 1) % n], base = o.pos.length / 3;
    const nx = (b[1] - a[1]) * s, ny = -(b[0] - a[0]) * s, l = Math.hypot(nx, ny) || 1;
    for (const [p, z] of [[a, d], [a, -d], [b, -d], [b, d]]) { o.pos.push(p[0], p[1], z); o.nor.push(nx / l, ny / l, 0); o.uv.push(0, 0); }
    o.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return o;
}

const H = 0.01; // profile units are hundredths of a cell
const scaleP = p => p.map(([r, y]) => [r * H, y * H]);
const foot = hw => [[hw, 0], [hw, 7], [hw - 4, 11]];
const PROFILES = {
  P: scaleP([[0, 0], ...foot(25), [18, 15], [12, 26], [9, 40], [9, 46], [15, 47], [15, 51], [9, 53], [13, 58], [16, 66], [15, 73], [10, 80], [0, 83]]),
  R: scaleP([[0, 0], ...foot(28), [20, 16], [16, 34], [15, 58], [20, 62], [22, 72], [22, 86], [15, 86], [15, 79], [0, 79]]),
  B: scaleP([[0, 0], ...foot(27), [19, 16], [13, 30], [10, 46], [10, 52], [18, 53], [18, 57], [11, 59], [15, 66], [17, 74], [13, 86], [6, 96], [3, 99], [6, 103], [4, 108], [0, 110]]),
  Q: scaleP([[0, 0], ...foot(29), [21, 16], [14, 32], [11, 50], [11, 56], [20, 57], [20, 62], [12, 64], [16, 76], [24, 94], [26, 104], [20, 102], [12, 104], [0, 108]]),
  K: scaleP([[0, 0], ...foot(29), [21, 16], [14, 32], [11, 52], [11, 58], [20, 59], [20, 64], [12, 66], [17, 78], [23, 92], [21, 102], [12, 108], [0, 110]]),
  E: scaleP([[0, 0], ...foot(27), [20, 16], [13, 30], [11, 46], [11, 52], [19, 53], [19, 57], [12, 59], [18, 68], [21, 76], [17, 87], [9, 93], [0, 95]]),
  F: scaleP([[0, 0], ...foot(26), [19, 16], [12, 30], [10, 44], [19, 48], [21, 66], [14, 72], [8, 80], [0, 82]]),
  L: scaleP([[0, 0], ...foot(26), [19, 16], [13, 30], [11, 46], [18, 50], [17, 64], [20, 80], [10, 74], [0, 72]]),
  W: scaleP([[0, 0], ...foot(25), [18, 15], [14, 30], [14, 48], [19, 51], [20, 62], [20, 70], [13, 70], [0, 66]]),
  S: scaleP([[0, 0], ...foot(26), [19, 16], [13, 30], [11, 46], [18, 50], [18, 54], [11, 56], [17, 68], [15, 80], [10, 86], [0, 88]]),
  G: scaleP([[0, 0], ...foot(24), [17, 14], [10, 28], [9, 40], [16, 44], [20, 56], [14, 66], [0, 70]]),
};

function knightMesh(extra) {
  // The flat art outline is 100 units with y pointing down; here y points up and the piece stands on 0.
  const outline = KNIGHT_OUTLINE.map(([x, y]) => [(x - 50) * H, (84 - y) * 1.15 * H + 0.1]);
  const body = extrude(outline, 0.3);
  const baseMesh = lathe(PROFILES.P.slice(0, 5).concat([[0.16, 0.13], [0, 0.13]]));
  return merge(baseMesh, body, ...(extra || []));
}

function buildMesh(art) {
  if (art === 'N') return knightMesh();
  if (art === 'A') return knightMesh([shift(sphere(0.06), -0.15, 1.08, 0)]);
  if (art === 'C') return knightMesh([shift(box(0.09, 0.05, 0.09), 0.04, 1.02, 0)]);
  if (art === 'Z') return knightMesh([shift(sphere(0.09), -0.02, 1.02, 0)]);
  if (art === 'Y') return knightMesh([shift(box(0.03, 0.12, 0.03), -0.05, 1.1, 0), shift(box(0.09, 0.03, 0.03), -0.05, 1.12, 0)]);
  if (art === 'U') return knightMesh([shift(lathe([[0.04, 0], [0.002, 0.26]], 8), -0.25, 0.92, 0)]);
  if (art === 'K') return merge(lathe(PROFILES.K), shift(box(0.035, 0.11, 0.035), 0, 1.2, 0), shift(box(0.1, 0.033, 0.035), 0, 1.22, 0));
  if (art === 'Q') {
    const balls = [];
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; balls.push(shift(sphere(0.042, 8), Math.cos(a) * 0.25, 1.08, Math.sin(a) * 0.25)); }
    return merge(lathe(PROFILES.Q), shift(sphere(0.055), 0, 1.12, 0), ...balls);
  }
  if (art === 'R') {
    const merlons = [];
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + 0.26; merlons.push(shift(box(0.055, 0.05, 0.055), Math.cos(a) * 0.185, 0.9, Math.sin(a) * 0.185)); }
    return merge(lathe(PROFILES.R), ...merlons);
  }
  return lathe(PROFILES[art] || PROFILES.P);
}

// A disc or a five-sided tile whose top carries a texture.
function tileMesh(kind, r = 0.44) {
  const top = kind === 'sg' ? 0.09 : 0.14;
  let outline;
  if (kind === 'sg') outline = [[0, 0.46], [0.26, 0.36], [0.38, -0.44], [-0.38, -0.44], [-0.26, 0.36]];
  else {
    const n = kind === 'jg' ? 8 : 28;
    outline = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + (kind === 'jg' ? Math.PI / 8 : 0); outline.push([Math.cos(a) * r, Math.sin(a) * r]); }
  }
  const m = { pos: [], nor: [], uv: [], idx: [] };
  const { idx } = triangulate(outline);
  // Top face, textured: x/z in the plane, uv mapped from the same box as the 100-unit art.
  for (const [x, z] of outline) { m.pos.push(x, top, -z); m.nor.push(0, 1, 0); m.uv.push(x / 1.08 + 0.5, 0.5 - z / 1.08); }
  for (let i = 0; i < idx.length; i += 3) m.idx.push(idx[i], idx[i + 2], idx[i + 1]);
  const n = outline.length;
  for (let i = 0; i < n; i++) {
    const a = outline[i], b = outline[(i + 1) % n], base = m.pos.length / 3;
    const nx = b[1] - a[1], nz = b[0] - a[0], l = Math.hypot(nx, nz) || 1;
    const s = [nx / l, 0, nz / l];
    for (const [p, y] of [[a, top], [a, 0], [b, 0], [b, top]]) { m.pos.push(p[0], y, -p[1]); m.nor.push(s[0], s[1], s[2]); m.uv.push(0, 0); }
    m.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  return m;
}

const MATERIAL = [[0.95, 0.93, 0.87], [0.11, 0.11, 0.14]];

export class Board3D {
  constructor(host, V, { flip = false, theme = 'blue', onCell = () => {} } = {}) {
    this.host = host; this.V = V; this.flip = flip; this.theme = theme; this.onCell = onCell;
    this.el = document.createElement('div');
    this.el.className = 'board3d';
    this.canvas = document.createElement('canvas');
    this.el.append(this.canvas);
    host.append(this.el);
    const gl = this.gl = this.canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true });
    if (!gl) { this.failed = true; return; }
    this.prog = this.program(VS, FS);
    gl.useProgram(this.prog);
    this.loc = {};
    for (const u of ['vp', 'm', 'col', 'tex', 'lit', 'map', 'eye']) this.loc[u] = gl.getUniformLocation(this.prog, u);
    this.attr = { p: gl.getAttribLocation(this.prog, 'p'), n: gl.getAttribLocation(this.prog, 'n'), uv: gl.getAttribLocation(this.prog, 'uv') };
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.meshes = new Map();
    this.textures = new Map();
    this.quad = this.upload({ pos: [-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5], nor: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], uv: [0, 0, 1, 0, 1, 1, 0, 1], idx: [0, 2, 1, 0, 3, 2] });
    this.disc = this.upload(this.discMesh());
    // Highlights take the shape of the board's own cells.
    this.cellMesh = V.geo.kind === 'hex' ? this.upload(this.hexMesh()) : this.quad;
    this.layerGap = V.geo.d > 1 ? 1.7 : 0;
    this.cells = this.cellPositions();
    const ext = this.extent;
    this.target = [0, (V.geo.d - 1) * this.layerGap * 0.5, 0];
    this.yaw = flip ? Math.PI : 0; this.pitch = V.geo.d > 1 ? 0.5 : 0.92;
    this.tall = (V.geo.d - 1) * this.layerGap + 1;
    void ext;
    this.anim = new Map();
    this.dirty = true;
    this.boardTex = this.blankTex();
    this.drawBoardTexture();
    this.resize();
    this.ro = new ResizeObserver(() => { this.resize(); this.kick(); });
    this.ro.observe(this.el);
    this.bindInput();
    this.state = null;
    this.kick();
  }

  destroy() { this.ro?.disconnect(); cancelAnimationFrame(this.raf); this.el.remove(); const lose = this.gl?.getExtension('WEBGL_lose_context'); lose?.loseContext(); }

  program(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    return p;
  }
  upload(m) {
    const gl = this.gl, buf = d => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW); return b; };
    const out = { p: buf(m.pos), n: buf(m.nor), uv: buf(m.uv), i: gl.createBuffer(), count: m.idx.length };
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, out.i);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(m.idx), gl.STATIC_DRAW);
    return out;
  }
  // A flat-topped hexagon, one world unit across, matching the cells of the hexagonal board.
  hexMesh() {
    const r = 0.5, h = (Math.sqrt(3) / 2) * r, ring = [[r, 0], [r / 2, h], [-r / 2, h], [-r, 0], [-r / 2, -h], [r / 2, -h]];
    const pos = [0, 0, 0], nor = [0, 1, 0], uv = [0.5, 0.5], idx = [];
    ring.forEach(([x, z], i) => { pos.push(x, 0, z); nor.push(0, 1, 0); uv.push(0.5, 0.5); idx.push(0, i + 1, ((i + 1) % 6) + 1); });
    return { pos, nor, uv, idx };
  }
  discMesh() {
    const pos = [0, 0, 0], nor = [0, 1, 0], uv = [0.5, 0.5], idx = [], n = 24;
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; pos.push(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5); nor.push(0, 1, 0); uv.push(0.5, 0.5); if (i < n) idx.push(0, i + 2, i + 1); }
    return { pos, nor, uv, idx };
  }
  blankTex() { const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([200, 200, 200, 255])); return t; }
  setTexture(tex, source) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  }

  // World positions of every cell. One cell is one world unit. The board lies flat at y = 0.
  cellPositions() {
    const V = this.V, g = V.geo, lay2 = layout2D(V, false), cells = new Array(g.n);
    if (g.kind === 'cube') {
      const w = g.w, off = (w - 1) / 2;
      for (let c = 0; c < g.n; c++) cells[c] = { x: g.x[c] - off, y: g.z[c] * this.layerGap, z: off - g.y[c], layer: g.z[c] };
      this.extent = { w: w, h: w };
      return cells;
    }
    const W = lay2.W / 100, Hh = lay2.H / 100;
    for (let c = 0; c < g.n; c++) {
      const p = lay2.pos[c];
      cells[c] = { x: (p.x + p.w / 2) / 100 - W / 2, y: 0, z: (p.y + p.h / 2) / 100 - Hh / 2, layer: 0 };
    }
    this.extent = { w: W, h: Hh };
    return cells;
  }

  drawBoardTexture() {
    const V = this.V;
    if (V.geo.kind === 'cube') { this.drawCubeTexture(); return; }
    const { svg, lay } = boardInner(V, this.theme, { flip: false, labels: true });
    // WebGL1 can only mipmap power-of-two textures, so the board is drawn into a square canvas and stretched.
    const size = 1024;
    const src = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${lay.W} ${lay.H}" preserveAspectRatio="none">${svg}</svg>`;
    const img = new Image();
    const url = URL.createObjectURL(new Blob([src], { type: 'image/svg+xml' }));
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = c.height = size;
      c.getContext('2d').drawImage(img, 0, 0, size, size);
      this.setTexture(this.boardTex, c);
      URL.revokeObjectURL(url);
      this.kick();
    };
    img.src = url;
  }
  drawCubeTexture() {
    const T = THEMES[this.theme] || THEMES.blue, c = document.createElement('canvas'), n = this.V.geo.w;
    this.layerTex = [0, 1].map(par => {
      c.width = c.height = 256;
      const x = c.getContext('2d');
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        x.fillStyle = (i + j + par) % 2 === 0 ? T.dark : T.light;
        x.fillRect((i * 256) / n, (j * 256) / n, 256 / n, 256 / n);
      }
      const t = this.gl.createTexture();
      this.setTexture(t, c);
      return t;
    });
  }

  tileTexture(art, col) {
    const key = art + col;
    let t = this.textures.get(key);
    if (t) return t;
    t = this.blankTex();
    this.textures.set(key, t);
    const img = new Image(), url = URL.createObjectURL(new Blob([pieceSVG(art, col).replace('<svg ', '<svg width="256" height="256" ')], { type: 'image/svg+xml' }));
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = c.height = 256;
      c.getContext('2d').drawImage(img, 0, 0, 256, 256);
      this.setTexture(t, c);
      URL.revokeObjectURL(url);
      this.kick();
    };
    img.src = url;
    return t;
  }

  mesh(art) {
    let m = this.meshes.get(art);
    if (!m) {
      const prefix = art.slice(0, 3);
      m = this.upload(prefix === 'xq:' ? tileMesh('xq') : prefix === 'jg:' ? tileMesh('jg', art === 'jg:K' ? 0.47 : art === 'jg:P' || art === 'jg:A' ? 0.36 : 0.42) : prefix === 'sg:' ? tileMesh('sg') : buildMesh(art));
      this.meshes.set(art, m);
    }
    return m;
  }

  resize() {
    const r = this.el.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(2, Math.round(r.width * dpr)); this.canvas.height = Math.max(2, Math.round(r.height * dpr));
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    if (!this.userZoom) {
      // Pull back until the whole board fits, whatever the shape of the window.
      const { w, h } = this.extent, asp = this.canvas.width / this.canvas.height;
      const radius = Math.hypot(w, h, this.V.geo.d > 1 ? this.tall : 0.5) / 2;
      this.dist = (radius / Math.sin(0.31)) * (this.V.geo.d > 1 ? 0.9 : 0.74) * Math.max(1, 1 / asp);
    }
  }

  kick() { if (!this.raf) this.raf = requestAnimationFrame(t => this.frame(t)); }

  camera() {
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const eye = [this.target[0] + sy * cp * this.dist, this.target[1] + sp * this.dist, this.target[2] + cy * cp * this.dist];
    const view = lookAt(eye, this.target, [0, 1, 0]);
    const asp = this.canvas.width / this.canvas.height;
    const proj = persp(0.62, asp, 0.1, 200);
    return { eye, vp: mul(proj, view) };
  }

  draw(m, model, col, opts = {}) {
    const gl = this.gl, a = this.attr;
    gl.bindBuffer(gl.ARRAY_BUFFER, m.p); gl.enableVertexAttribArray(a.p); gl.vertexAttribPointer(a.p, 3, gl.FLOAT, false, 0, 0);
    if (a.n >= 0) { gl.bindBuffer(gl.ARRAY_BUFFER, m.n); gl.enableVertexAttribArray(a.n); gl.vertexAttribPointer(a.n, 3, gl.FLOAT, false, 0, 0); }
    if (a.uv >= 0) { gl.bindBuffer(gl.ARRAY_BUFFER, m.uv); gl.enableVertexAttribArray(a.uv); gl.vertexAttribPointer(a.uv, 2, gl.FLOAT, false, 0, 0); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.i);
    gl.uniformMatrix4fv(this.loc.m, false, model);
    gl.uniform4fv(this.loc.col, col);
    gl.uniform1f(this.loc.tex, opts.tex ? 1 : 0);
    gl.uniform1f(this.loc.lit, opts.lit === false ? 0 : 1);
    if (opts.tex) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, opts.tex); gl.uniform1i(this.loc.map, 0); }
    gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
  }

  frame(now) {
    this.raf = 0;
    const gl = this.gl;
    const { eye, vp } = this.camera();
    this.vp = vp;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(this.loc.vp, false, vp);
    gl.uniform3fv(this.loc.eye, eye);
    const scale = (x, y, z, sx, sy, sz, ry = 0) => { const c = Math.cos(ry), s = Math.sin(ry); return [c * sx, 0, -s * sx, 0, 0, sy, 0, 0, s * sz, 0, c * sz, 0, x, y, z, 1]; };
    const V = this.V, g = V.geo, ext = this.extent;
    const model = this.state;

    // The plinth and the board.
    if (g.kind === 'cube') {
      for (let z = 0; z < g.d; z++) {
        const y = z * this.layerGap;
        gl.depthMask(z === 0);
        this.draw(this.quad, scale(0, y - 0.005, 0, ext.w, 1, ext.h), [1, 1, 1, z === 0 ? 1 : 0.5], { tex: this.layerTex ? this.layerTex[z % 2] : this.boardTex, lit: false });
        gl.depthMask(true);
      }
    } else {
      if (g.kind !== 'hex') this.draw(this.plinth(), scale(0, -0.14, 0, ext.w + 0.36, 0.14, ext.h + 0.36), [0.09, 0.09, 0.11, 1]);
      this.draw(this.quad, scale(0, 0.002, 0, ext.w, 1, ext.h), [1, 1, 1, 1], { tex: this.boardTex, lit: false });
    }

    // Marks lie just above the surface.
    if (model) {
      gl.depthMask(false);
      const mark = (c, col, s = 0.96, h = 0.012) => { const p = this.cells[c]; this.draw(this.cellMesh, scale(p.x, p.y + h, p.z, s, 1, s), col, { lit: false }); };
      if (model.last) for (const c of model.last) if (c >= 0) mark(c, [1, 0.85, 0.2, 0.55]);
      if (model.check >= 0) mark(model.check, [1, 0.12, 0.05, 0.75]);
      if (model.sel >= 0) mark(model.sel, [0.1, 0.9, 0.55, 0.7]);
      if (model.targets) for (const c of model.targets) {
        const p = this.cells[c];
        if (model.b[c]) mark(c, [1, 0.25, 0.1, 0.55]);
        else this.draw(this.disc, scale(p.x, p.y + 0.016, p.z, 0.34, 1, 0.34), [0.1, 0.9, 0.55, 0.9], { lit: false });
      }
      if (model.fog) for (let c = 0; c < g.n; c++) if (!model.fog[c]) mark(c, [0.05, 0.05, 0.08, 0.86], 1, 0.02);
      gl.depthMask(true);

      // Pieces, with a soft shadow disc under each.
      let moving = false;
      const t = now || performance.now();
      for (let c = 0; c < g.n; c++) {
        const v = model.b[c];
        if (!v) continue;
        if (v === NEUTRAL && !V.r.duck) { const p = this.cells[c]; this.draw(this.quad, scale(p.x, p.y + 0.03, p.z, 1, 1, 1), [0.03, 0.03, 0.04, 1], { lit: false }); continue; }
        const art = v === NEUTRAL ? 'R' : artFor(V, v), col = v > 0 && v !== NEUTRAL ? 0 : v === NEUTRAL ? 0 : 1;
        const cell = this.cells[c];
        let px = cell.x, py = cell.y, pz = cell.z;
        const an = this.anim.get(c);
        if (an) {
          const k = Math.min(1, (t - an.t0) / 220), e = 1 - (1 - k) * (1 - k);
          px = an.x + (cell.x - an.x) * e; py = an.y + (cell.y - an.y) * e + Math.sin(k * Math.PI) * 0.18; pz = an.z + (cell.z - an.z) * e;
          if (k >= 1) this.anim.delete(c); else moving = true;
        }
        gl.depthMask(false);
        this.draw(this.disc, scale(px, cell.y + 0.008, pz, 0.8, 1, 0.8), [0, 0, 0, 0.24], { lit: false });
        gl.depthMask(true);
        const isTile = art.includes(':');
        const big = g.kind === 'cube' ? 0.72 : isTile ? 1 : 1;
        const facing = col ? 0 : Math.PI; // knights look at the enemy
        if (isTile) {
          const flipTile = art.startsWith('sg:') && col ? Math.PI : 0;
          this.draw(this.mesh(art), scale(px, py, pz, 1, 1, 1, flipTile), [0.9, 0.78, 0.55, 1], { tex: this.tileTexture(art, art.startsWith('sg:') ? 0 : col) });
        } else if (v === NEUTRAL) {
          this.draw(this.mesh('E'), scale(px, py, pz, 0.8, 0.8, 0.8), [1, 0.75, 0.05, 1]);
        } else {
          const m = MATERIAL[col], knight = KNIGHTS.has(art);
          this.draw(this.mesh(art), scale(px, py, pz, big * (knight && col ? -1 : 1), big, big, knight ? (col ? -0.4 : 0.4) : facing), [m[0], m[1], m[2], 1]);
        }
      }
      if (moving) this.kick();
    }
  }

  plinth() {
    if (!this._plinth) this._plinth = this.upload(box(0.5, 0.5, 0.5));
    return this._plinth;
  }

  setTheme(theme) { this.theme = theme; this.drawBoardTexture(); this.kick(); }
  setFlip(flip) { if (flip !== this.flip) { this.flip = flip; this.yaw = flip ? Math.PI : 0; this.kick(); } }

  render(model) {
    const prev = this.state;
    if (prev && model.last && model.last.length === 2) {
      const [f, t] = model.last;
      if (f >= 0 && t >= 0 && prev.b[f] && model.b[t] === prev.b[f]) {
        const p = this.cells[f];
        this.anim.set(t, { x: p.x, y: p.y, z: p.z, t0: performance.now() });
      }
    }
    this.state = model;
    this.kick();
  }

  bindInput() {
    let down = null;
    this.canvas.addEventListener('pointerdown', e => {
      down = { x: e.clientX, y: e.clientY, yaw: this.yaw, pitch: this.pitch, moved: false };
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', e => {
      if (!down) return;
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (dx * dx + dy * dy > 49) down.moved = true;
      if (down.moved) {
        this.yaw = down.yaw - dx * 0.0065;
        this.pitch = Math.max(0.2, Math.min(1.5, down.pitch + dy * 0.005));
        this.kick();
      }
    });
    const end = e => {
      if (down && !down.moved && e.type === 'pointerup') {
        const c = this.pick(e);
        if (c >= 0) this.onCell(c, 'click');
      }
      down = null;
    };
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
    this.canvas.addEventListener('wheel', e => {
      e.preventDefault();
      this.userZoom = true;
      this.dist = Math.max(2.5, Math.min(60, this.dist * (1 + Math.sign(e.deltaY) * 0.08)));
      this.kick();
    }, { passive: false });
  }

  // Cast a ray through the click. On stacked levels the nearest playable cell along the ray wins.
  pick(e) {
    const r = this.canvas.getBoundingClientRect();
    const nx = ((e.clientX - r.left) / r.width) * 2 - 1, ny = 1 - ((e.clientY - r.top) / r.height) * 2;
    const { eye, vp } = this.camera(), inv = invert(vp);
    const un = (x, y, z) => { const w = inv[3] * x + inv[7] * y + inv[11] * z + inv[15]; return [(inv[0] * x + inv[4] * y + inv[8] * z + inv[12]) / w, (inv[1] * x + inv[5] * y + inv[9] * z + inv[13]) / w, (inv[2] * x + inv[6] * y + inv[10] * z + inv[14]) / w]; };
    const dir = norm(sub(un(nx, ny, 1), un(nx, ny, -1)));
    const model = this.state, hits = [];
    const g = this.V.geo;
    for (let c = 0; c < g.n; c++) {
      const p = this.cells[c];
      // Against the floor of the cell, and against the body of a piece standing on it.
      let best = 1e9;
      for (const h of [0, 0.35, 0.7]) {
        if (Math.abs(dir[1]) < 1e-4) continue;
        const t = (p.y + h - eye[1]) / dir[1];
        if (t <= 0) continue;
        const x = eye[0] + dir[0] * t, z = eye[2] + dir[2] * t;
        const reach = h === 0 ? 0.5 : 0.26;
        if (h > 0 && !(model && model.b[c])) continue;
        const dx = Math.abs(x - p.x), dz = Math.abs(z - p.z);
        // The floor of a hexagonal cell is a hexagon, so its corners do not reach into the neighbours.
        const inside = h === 0 && g.kind === 'hex' ? dz <= Math.sqrt(3) / 4 && dx + dz / Math.sqrt(3) <= 0.5 : dx <= reach && dz <= reach;
        if (inside) best = Math.min(best, t);
      }
      if (best < 1e9) hits.push({ c, t: best });
    }
    if (!hits.length) return -1;
    hits.sort((a, b) => a.t - b.t);
    if (model && model.targets) { const h = hits.find(x => model.targets.includes(x.c)); if (h) return h.c; }
    const withPiece = hits.find(x => model && model.b[x.c]);
    return g.d > 1 && withPiece ? withPiece.c : hits[0].c;
  }
}

const KNIGHTS = new Set(['N', 'A', 'C', 'Z', 'Y', 'U']);

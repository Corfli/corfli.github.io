// Every piece and board is drawn here as SVG text, so thumbnails, 2D boards and 3D textures share one source.
import { GLYPHS } from './glyphs.js';
import { NEUTRAL } from './engine/core.js';
import { setPiece, loadSet, SET_NAMES, SET_PIECES } from './piece-sets.js';

// Words drawn on a board. app.js swaps in the reader's language; this file also runs in Node, so it cannot ask i18n.js.
export const boardWords = { level: 'Level {l}' };

// Which look the standard pieces have: 'classic' or one of the sets in piece-sets.js.
let SET = 'classic';
export const PIECE_SETS = SET_NAMES;
export const pieceSet = () => SET;
export async function setPieceSet(k) {
  k = SET_NAMES[k] ? k : 'classic';
  try { await loadSet(k); SET = k; } catch { SET = 'classic'; } // the pictures did not arrive
}
export const usesPieceSets = V => V.types.some(tp => tp && SET_PIECES.includes(tp.art));

export const THEMES = {
  diagram: { name: 'Diagram', light: '#f4f2ea', dark: '#bdbab0', lastL: '#ffd84d', lastD: '#d9b100', line: '#14141a' },
  blue: { name: 'Blue', light: '#f4f2ea', dark: '#2f43f0', lastL: '#ffd84d', lastD: '#d9b100', line: '#14141a' },
  red: { name: 'Red', light: '#f7efe6', dark: '#e0391f', lastL: '#ffd84d', lastD: '#c79a00', line: '#14141a' },
  ink: { name: 'Ink', light: '#d8d8d4', dark: '#55565c', lastL: '#a9c7ff', lastD: '#4f78c9', line: '#14141a' },
  green: { name: 'Baize', light: '#eef0dc', dark: '#3f7a54', lastL: '#ffe066', lastD: '#c9a93a', line: '#14141a' },
  wood: { name: 'Wood', light: '#ecd5a8', dark: '#a86c3c', lastL: '#ffe48a', lastD: '#d1a33a', line: '#3b2412' },
};

const INK = '#14141a', PAPER = '#fbfaf5';

// A symmetric outline from right-side points, mirrored about x = 50. `head` runs from the top down the right side.
const sym = pts => {
  const r = pts.map(([x, y]) => `${50 + x} ${y}`), l = [...pts].reverse().map(([x, y]) => `${50 - x} ${y}`);
  return `M${r.join('L')}L${l.join('L')}Z`;
};
const circle = (cx, cy, r) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

// Concave stem: smooth steps from the collar down to the foot.
const stem = (top, y0, foot, y1) => {
  const out = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6, e = t * t * t * 0.75 + t * 0.25;
    out.push([+(top + (foot - top) * e).toFixed(1), +(y0 + (y1 - y0) * t).toFixed(1)]);
  }
  return out;
};
const base = (hw, y = 94, h = 10) => [[hw - 3, y - h], [hw, y - h + 3], [hw, y], [0, y]];

// Horse head facing left. Also the outline the 3D knight is extruded from.
export const KNIGHT_OUTLINE = [
  [24, 84], [26, 74], [31, 66], [38, 59], [42, 53], [37, 51], [28, 54], [20, 58], [14, 59], [10, 54], [11, 48], [17, 42], [24, 34],
  [29, 26], [33, 19], [35, 8], [42, 15], [46, 18], [55, 20], [65, 26], [73, 37], [78, 50], [79, 63], [78, 74], [76, 84],
];
const knightBody = 'M' + KNIGHT_OUTLINE.map(p => p.join(' ')).join('L') + 'Z';
const knightBase = 'M21 84H79L82 87V94H18V87Z';

// Returns [silhouette paths, detail paths]. Details are drawn in the contrast colour.
const SHAPES = {
  P: { fill: [sym([[0, 22], [10, 24], [15, 31], [16, 39], [13, 46], [9, 50], [15, 52], [15, 57], ...stem(9, 58, 21, 84), ...base(25)])] },
  R: { fill: [sym([[6, 16], [6, 26], [13, 26], [13, 16], [24, 16], [24, 35], [18, 41], ...stem(16, 42, 23, 84).slice(1), ...base(28)])], cut: ['M26 44H74', 'M28 40H72'] },
  B: { fill: [sym([[0, 6], [4, 8], [5.5, 13], [4, 17], [12, 26], [17, 37], [15, 46], [11, 50], [18, 52], [18, 57], ...stem(10, 58, 22, 84), ...base(27)])], cut: ['M57 24L46 37', 'M42 54H58'] },
  Q: { fill: [sym([[0, 10], [7, 28], [15, 12], [18, 30], [31, 15], [20, 48], [20, 53], [11, 54], ...stem(11, 55, 23, 84).slice(1), ...base(29)]), circle(50, 8, 5.5), circle(65, 10, 5), circle(35, 10, 5), circle(81.5, 13, 5), circle(18.5, 13, 5)], cut: ['M31 46H69'] },
  K: { fill: [sym([[3.5, 2], [3.5, 8], [10, 8], [10, 14], [3.5, 14], [3.5, 24], [18, 22], [25, 30], [21, 44], [18, 50], [20, 51], [20, 56], [11, 57], ...stem(11, 58, 23, 84).slice(1), ...base(29)])], cut: ['M31 44H69', 'M34 31Q50 37 66 31'] },
  N: { fill: [knightBody, knightBase], cut: ['M44 21Q58 30 63 62'], dot: [[28, 33, 3]] },
  // Fairy pieces build on the knight or on simpler heads.
  A: { fill: [knightBody, knightBase, circle(35, 5, 4.5)], cut: ['M46 24L61 42', 'M60 26L46 42'], dot: [[28, 33, 3]] },
  C: { fill: [knightBody, knightBase, 'M50 8H58V3H63V8H68V3H73V14H52Z'], cut: ['M66 58H79', 'M64 66H79'], dot: [[28, 33, 3]] },
  Z: { fill: [knightBody, knightBase, 'M45 3L49 11L54 3L57 11L63 4L62 16H47Z'], cut: ['M44 21Q58 30 63 62'], dot: [[28, 33, 3]] },
  Y: { fill: [knightBody, knightBase, 'M47 1H53V6H59V11H53V19H47V11H41V6H47Z'], cut: ['M44 21Q58 30 63 62'], dot: [[28, 33, 3]] },
  U: { fill: [knightBody, knightBase, 'M29 26L12 6L36 20Z'], cut: ['M44 21Q58 30 63 62'], dot: [[28, 33, 3]] },
  E: { fill: [sym([[0, 16], [9, 17], [19, 26], [22, 38], [18, 49], [20, 51], [20, 56], [11, 57], ...stem(11, 58, 23, 84).slice(1), ...base(29)])], cut: ['M31 42H69'] },
  G: { fill: [sym([[0, 92], [7, 74], [15, 90], [18, 72], [31, 87], [20, 54], [20, 49], [11, 48], ...stem(11, 47, 23, 18).slice(1), [26, 18], [29, 15], [29, 8], [0, 8]]), circle(50, 94, 4.5), circle(65, 92, 4.5), circle(35, 92, 4.5), circle(81.5, 89, 4.5), circle(18.5, 89, 4.5)], cut: ['M31 56H69'] },
  F: { fill: [sym([[0, 18], [8, 28], [17, 22], [20, 52], [12, 56], ...stem(11, 57, 22, 84).slice(1), ...base(26)])], cut: ['M34 47H66'] },
  L: { fill: [sym([[5, 20], [10, 12], [17, 8], [16, 26], [18, 44], [11, 50], [18, 52], [18, 57], ...stem(10, 58, 22, 84), ...base(27)])], cut: ['M42 54H58', 'M50 26V42'] },
  W: { fill: [sym([[6, 30], [6, 37], [12, 37], [12, 30], [21, 30], [21, 45], [16, 50], ...stem(14, 51, 22, 84).slice(1), ...base(26)])], cut: ['M30 53H70'] },
  S: { fill: [sym([[0, 16], [11, 18], [17, 32], [15, 46], [11, 50], [18, 52], [18, 57], ...stem(10, 58, 22, 84), ...base(27)])], cut: ['M42 54H58', 'M36 34H64'] },
};

function westernPiece(art, col) {
  const shape = SHAPES[art] || SHAPES.P;
  const fill = col ? INK : PAPER, edge = col ? PAPER : INK;
  const sw = col ? 2.4 : 3.4;
  let out = `<g fill="${fill}" stroke="${edge}" stroke-width="${sw}" stroke-linejoin="round" paint-order="stroke">`;
  for (const d of shape.fill) out += `<path d="${d}"/>`;
  out += '</g>';
  if (shape.cut) out += `<g fill="none" stroke="${edge}" stroke-width="${col ? 2.6 : 3}" stroke-linecap="round">${shape.cut.map(d => `<path d="${d}"/>`).join('')}</g>`;
  if (shape.dot) out += shape.dot.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${edge}"/>`).join('');
  return out;
}

const duckArt = `<path d="M18 62C16 78 32 90 54 90C76 90 90 76 88 56C84 62 76 64 70 60C76 50 76 36 66 26C54 16 34 22 30 36C29 40 29 44 30 47C22 45 12 46 6 42C6 52 16 58 30 56C34 64 26 62 18 62Z" fill="#ffc400" stroke="${INK}" stroke-width="3.4" stroke-linejoin="round"/><path d="M30 36C22 34 12 34 5 40C10 46 22 48 30 45Z" fill="#ff6a13" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><circle cx="46" cy="33" r="4" fill="${INK}"/><path d="M42 68C50 76 66 74 72 64" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;

const glyph = (ch, x, y, scale, fill) => `<path transform="translate(${x} ${y}) scale(${scale})" d="${GLYPHS[ch] || ''}" fill="${fill}"/>`;

const XQ = { K: '帥將', A: '仕士', B: '相象', N: '傌馬', R: '俥車', C: '炮砲', P: '兵卒' };
const JG = { K: '楚漢', A: '士士', B: '象象', N: '馬馬', R: '車車', C: '包包', P: '卒兵' };
const SG = { K: '王玉', R: '飛飛', B: '角角', G: '金金', S: '銀銀', N: '桂桂', L: '香香', P: '歩歩', '+R': '龍龍', '+B': '馬馬', '+S': '全全', '+N': '圭圭', '+L': '杏杏', '+P': 'とと' };

function xqPiece(code, col) {
  const c = col ? INK : '#c8201e', ch = XQ[code][col];
  return `<circle cx="50" cy="50" r="46" fill="#f1e2c0" stroke="${INK}" stroke-width="3"/><circle cx="50" cy="50" r="38.5" fill="none" stroke="${c}" stroke-width="2.6"/>${glyph(ch, 20, 19, 0.6, c)}`;
}
function jgPiece(code, col) {
  const big = code === 'K', small = code === 'P' || code === 'A';
  const r = big ? 47 : small ? 34 : 41, k = r * 0.41;
  const pts = [[-k, -r], [k, -r], [r, -k], [r, k], [k, r], [-k, r], [-r, k], [-r, -k]].map(([x, y]) => `${50 + x},${50 + y}`).join(' ');
  const c = col ? '#c8201e' : '#14538f', g = big ? 0.62 : small ? 0.46 : 0.54, o = 50 - g * 50;
  return `<polygon points="${pts}" fill="#f3ead6" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>${glyph(JG[code][col], o, o - 1, g, c)}`;
}
function sgPiece(code, col) {
  const promoted = code[0] === '+', big = code === 'K' || code === 'R' || code === 'B' || code === '+R' || code === '+B';
  const c = promoted ? '#c8201e' : INK, ch = SG[code][col];
  const body = `<polygon points="50,4 76,14 88,94 12,94 24,14" fill="#ecc98c" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>${glyph(ch, big ? 18 : 22, big ? 23 : 28, big ? 0.64 : 0.56, c)}`;
  return col ? `<g transform="rotate(180 50 50)">${body}</g>` : body;
}

// The inner markup of a piece in a 100×100 box.
export function pieceInner(art, col) {
  if (!art) return '';
  if (art === 'duck') return duckArt;
  if (art.startsWith('xq:')) return xqPiece(art.slice(3), col);
  if (art.startsWith('jg:')) return jgPiece(art.slice(3), col);
  if (art.startsWith('sg:')) return sgPiece(art.slice(3), col);
  return (SET !== 'classic' && setPiece(SET, art, col)) || westernPiece(art, col);
}
export const pieceSVG = (art, col) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 108 108">${pieceInner(art, col)}</svg>`;

// ---------- board geometry in layout units (one cell is about 100)

export function layout2D(V, flip = false) {
  const g = V.geo, kind = g.kind, pos = new Array(g.n);
  if (kind === 'square') {
    for (let c = 0; c < g.n; c++) {
      const x = g.x[c], y = g.y[c];
      pos[c] = { x: (flip ? g.w - 1 - x : x) * 100, y: (flip ? y : g.h - 1 - y) * 100, w: 100, h: 100 };
    }
    return { W: g.w * 100, H: g.h * 100, pos };
  }
  if (kind === 'hex') {
    const s = 50, sq = Math.sqrt(3), H = sq * s;
    let minX = 1e9, minY = 1e9;
    const raw = [];
    for (let c = 0; c < g.n; c++) {
      const q = flip ? -g.x[c] : g.x[c], r = flip ? -g.y[c] : g.y[c];
      const x = 1.5 * s * q, y = -sq * s * (r + q / 2);
      raw.push([x, y]);
      minX = Math.min(minX, x); minY = Math.min(minY, y);
    }
    for (let c = 0; c < g.n; c++) pos[c] = { x: raw[c][0] - minX, y: raw[c][1] - minY, w: 100, h: H, hex: true };
    return { W: 17 * s, H: 11 * H, pos };
  }
  // The cube, as five boards: top row E D C, bottom row B A.
  const size = g.w * 100, gap = 70;
  const slots = [[1, 1], [0, 1], [2, 0], [1, 0], [0, 0]]; // level A..E placed in a 3×2 grid, E top-left
  for (let c = 0; c < g.n; c++) {
    const lev = flip ? g.d - 1 - g.z[c] : g.z[c], [cx, cy] = slots[lev];
    const x = g.x[c], y = g.y[c];
    pos[c] = { x: cx * (size + gap) + (flip ? g.w - 1 - x : x) * 100, y: cy * (size + gap) + 50 + (flip ? y : g.h - 1 - y) * 100, w: 100, h: 100 };
  }
  return { W: size * 3 + gap * 2, H: size * 2 + gap + 50, pos, cube: true, size, gap, slots };
}

const hexPoints = (cx, cy, s) => {
  const h = (Math.sqrt(3) / 2) * s;
  return [[cx - s, cy], [cx - s / 2, cy - h], [cx + s / 2, cy - h], [cx + s, cy], [cx + s / 2, cy + h], [cx - s / 2, cy + h]].map(p => p.map(n => +n.toFixed(1)).join()).join(' ');
};

// The board as SVG markup. `labels` adds coordinates.
export function boardInner(V, theme, { flip = false, labels = false } = {}) {
  const g = V.geo, style = V.d.board, lay = layout2D(V, flip);
  const T = THEMES[theme] || THEMES.blue;
  let out = '';
  const font = 'font-family="Epilogue,Arial,sans-serif" font-weight="500"';

  if (style === 'xiangqi' || style === 'minixq' || style === 'janggi') {
    const W = g.w * 100, H = g.h * 100, line = '#2c1c0c';
    out += `<rect width="${W}" height="${H}" fill="${style === 'janggi' ? '#e7c98b' : '#eed5a2'}"/>`;
    const px = (x, y) => [(flip ? g.w - 1 - x : x) * 100 + 50, (flip ? y : g.h - 1 - y) * 100 + 50];
    let d = '';
    const seg = (a, b, c, e) => { const [x1, y1] = px(a, b), [x2, y2] = px(c, e); d += `M${x1} ${y1}L${x2} ${y2}`; };
    for (let y = 0; y < g.h; y++) seg(0, y, g.w - 1, y);
    const river = style === 'xiangqi';
    for (let x = 0; x < g.w; x++) {
      if (river && x > 0 && x < g.w - 1) { seg(x, 0, x, 4); seg(x, 5, x, 9); } else seg(x, 0, x, g.h - 1);
    }
    const [pl, pr] = style === 'minixq' ? [2, 4] : [3, 5];
    seg(pl, 0, pr, 2); seg(pr, 0, pl, 2); seg(pl, g.h - 1, pr, g.h - 3); seg(pr, g.h - 1, pl, g.h - 3);
    out += `<path d="${d}" fill="none" stroke="${line}" stroke-width="4"/>`;
    if (river) {
      const a = flip ? 0 : 1;
      const yc = 500;
      const left = flip ? ['界', '漢'] : ['楚', '河'], right = flip ? ['河', '楚'] : ['漢', '界'];
      [[left[0], 112], [left[1], 212], [right[0], 612], [right[1], 712]].forEach(([ch, x]) => { out += glyph(ch, x, yc - 38, 0.76, line); });
      void a;
    }
    return { svg: out, lay };
  }

  if (style === 'shogi') {
    const W = g.w * 100, H = g.h * 100, line = '#2c1c0c';
    out += `<rect width="${W}" height="${H}" fill="#e6c07c"/>`;
    let d = '';
    for (let x = 0; x <= g.w; x++) d += `M${x * 100} 0V${H}`;
    for (let y = 0; y <= g.h; y++) d += `M0 ${y * 100}H${W}`;
    out += `<path d="${d}" fill="none" stroke="${line}" stroke-width="4"/>`;
    if (g.w === 9) for (const [x, y] of [[3, 3], [6, 3], [3, 6], [6, 6]]) out += `<circle cx="${x * 100}" cy="${y * 100}" r="8" fill="${line}"/>`;
    return { svg: out, lay };
  }

  if (style === 'hex') {
    const shades = [T.light, mix(T.light, T.dark, 0.42), T.dark];
    for (let c = 0; c < g.n; c++) {
      const p = lay.pos[c];
      const k = (((g.x[c] - g.y[c]) % 3) + 3) % 3; // three colours; a bishop keeps to one
      out += `<polygon points="${hexPoints(p.x + 50, p.y + p.h / 2, 50)}" fill="${shades[k]}" stroke="${shades[k]}" stroke-width="1.2"/>`;
    }
    if (labels) for (let c = 0; c < g.n; c++) {
      if (g.rank(c, flip ? 1 : 0) !== 0) continue;
      const p = lay.pos[c];
      const k = (((g.x[c] - g.y[c]) % 3) + 3) % 3;
      out += `<text x="${p.x + 50}" y="${p.y + p.h - 6}" text-anchor="middle" font-size="17" ${font} fill="${k === 2 ? T.light : T.line}">${g.name(c)[0]}</text>`;
    }
    return { svg: out, lay };
  }

  if (style === 'cube') {
    for (let z = 0; z < g.d; z++) {
      const lev = flip ? g.d - 1 - z : z, [cx, cy] = lay.slots[lev];
      const ox = cx * (lay.size + lay.gap), oy = cy * (lay.size + lay.gap);
      out += `<text x="${ox + 4}" y="${oy + 38}" font-size="36" ${font} fill="currentColor">${boardWords.level.replace('{l}', String.fromCharCode(65 + z))}</text>`;
      out += `<rect x="${ox}" y="${oy + 50}" width="${lay.size}" height="${lay.size}" fill="${T.light}"/>`;
    }
    for (let c = 0; c < g.n; c++) {
      if ((g.x[c] + g.y[c] + g.z[c]) % 2 !== 0) continue;
      const p = lay.pos[c];
      out += `<rect x="${p.x}" y="${p.y}" width="100" height="100" fill="${T.dark}"/>`;
    }
    return { svg: out, lay };
  }

  out += `<rect width="${lay.W}" height="${lay.H}" fill="${T.light}"/>`;
  let dark = '';
  for (let c = 0; c < g.n; c++) if ((g.x[c] + g.y[c]) % 2 === 0) {
    const p = lay.pos[c];
    dark += `M${p.x} ${p.y}h100v100h-100z`;
  }
  out += `<path d="${dark}" fill="${T.dark}"/>`;
  if (V.r.hill) for (const name of V.r.hill) {
    const p = lay.pos[g.cell(name)];
    out += `<circle cx="${p.x + 50}" cy="${p.y + 50}" r="11" fill="${T.lastL}"/>`;
  }
  if (V.r.center) { const p = lay.pos[g.cell(V.r.center)]; out += `<circle cx="${p.x + 50}" cy="${p.y + 50}" r="11" fill="${T.lastL}"/>`; }
  if (labels) {
    const fs = 17;
    for (let c = 0; c < g.n; c++) {
      const p = lay.pos[c], isDark = (g.x[c] + g.y[c]) % 2 === 0, ink = isDark ? T.light : T.dark;
      if (p.y === lay.H - 100) out += `<text x="${p.x + 94}" y="${p.y + 94}" text-anchor="end" font-size="${fs}" ${font} fill="${ink}">${String.fromCharCode(97 + g.x[c])}</text>`;
      if (p.x === 0) out += `<text x="${p.x + 6}" y="${p.y + 21}" font-size="${fs}" ${font} fill="${ink}">${g.y[c] + 1}</text>`;
    }
  }
  return { svg: out, lay };
}

function mix(a, b, t) {
  const pa = a.match(/\w\w/g).map(h => parseInt(h, 16)), pb = b.match(/\w\w/g).map(h => parseInt(h, 16));
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

export function boardSVG(V, theme, opts = {}) {
  const { svg, lay } = boardInner(V, theme, opts);
  const pad = V.d.board === 'cube' ? 0 : 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${lay.W + 2 * pad} ${lay.H + 2 * pad}">${svg}</svg>`;
}

// The art key for a square's value in a variant.
export function artFor(V, v) {
  if (v === NEUTRAL) return V.r.duck ? 'duck' : 'hole';
  return V.types[Math.abs(v)].art;
}

// A position as one SVG, for the lobby's diagrams.
export function positionSVG(V, state, theme, { marks, arrows, dots, fog } = {}) {
  const { svg, lay } = boardInner(V, theme);
  const used = new Map(), g = V.geo;
  let defs = '', body = '', under = '', over = '';
  const center = c => { const p = lay.pos[c]; return [p.x + p.w / 2, p.y + p.h / 2]; };
  if (marks) for (const [color, cells] of Object.entries(marks)) for (const name of cells) {
    const p = lay.pos[g.cell(name)];
    under += `<rect x="${p.x}" y="${p.y}" width="100" height="100" fill="${color}" opacity=".78"/>`;
  }
  for (let c = 0; c < g.n; c++) {
    const v = state.b[c];
    if (!v) continue;
    const p = lay.pos[c];
    if (v === NEUTRAL && !V.r.duck) {
      if (!p.hex) body += `<rect x="${p.x}" y="${p.y}" width="100" height="100" fill="#0a0a0a"/>`;
      continue;
    }
    if (fog && !fog[c]) continue;
    const art = artFor(V, v), col = v === NEUTRAL ? 0 : v > 0 ? 0 : 1, key = art.replace(/[^\w]/g, '_') + col;
    if (!used.has(key)) { used.set(key, 1); defs += `<g id="${key}">${pieceInner(art, col)}</g>`; }
    body += p.hex ? `<use href="#${key}" transform="translate(${p.x + 6} ${p.y - 1.5}) scale(.88)"/>` : `<use href="#${key}" transform="translate(${p.x} ${p.y})"/>`;
  }
  if (fog) for (let c = 0; c < g.n; c++) if (!fog[c]) { const p = lay.pos[c]; under += `<rect x="${p.x - 0.5}" y="${p.y - 0.5}" width="101" height="101" fill="#0b0b12"/>`; }
  if (dots) for (const { c, cap } of dots) {
    const [x, y] = center(c);
    over += cap ? `<circle cx="${x}" cy="${y}" r="44" fill="none" stroke="#ff3b1f" stroke-width="9"/>` : `<circle cx="${x}" cy="${y}" r="17" fill="#12c26b"/>`;
  }
  if (arrows) for (const [from, to, color] of arrows) {
    const [x1, y1] = center(g.cell(from)), [x2, y2] = center(g.cell(to)), dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
    const hx = x2 - ux * 30, hy = y2 - uy * 30, w = 15, hd = 34;
    over += `<path d="M${x1 + ux * 24} ${y1 + uy * 24}L${hx - ux * hd * 0.7} ${hy - uy * hd * 0.7}" stroke="${color}" stroke-width="${w}" stroke-linecap="round"/>`;
    over += `<path d="M${hx} ${hy}L${hx - ux * hd - uy * hd * 0.7} ${hy - uy * hd + ux * hd * 0.7}L${hx - ux * hd + uy * hd * 0.7} ${hy - uy * hd - ux * hd * 0.7}Z" fill="${color}"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" color="#f4f2ea" viewBox="0 0 ${lay.W} ${lay.H}"><defs>${defs}</defs>${svg}${under}${body}${over}</svg>`;
}

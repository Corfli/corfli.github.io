// The rules engine shared by the browser, the bot worker and the server.
// A variant is data: a geometry, a set of pieces described as move atoms, and rule flags.
// Moves are 32-bit ints, states are small objects copied on every move.

export const DROP = 255, PASS = 254, NEUTRAL = 127;
export const F_EP = 1, F_DBL = 2, F_OO = 3, F_OOO = 4, F_DUCK = 5;
export const mk = (f, t, p = 0, fl = 0) => (f | (t << 8) | (p << 16) | (fl << 24));
export const mF = m => m & 255, mT = m => (m >>> 8) & 255, mP = m => (m >>> 16) & 255, mFl = m => (m >>> 24) & 15;

const LEAP = 0, RIDE = 1, CANNON = 2, GRASS = 3;

// ---------- geometry

function withTables(geo) {
  const memo = new Map();
  geo.table = v => {
    const key = v.join();
    let t = memo.get(key);
    if (t) return t;
    t = new Int16Array(geo.n);
    for (let c = 0; c < geo.n; c++) t[c] = geo.index(geo.x[c] + v[0], geo.y[c] + v[1], geo.z[c] + (v[2] || 0));
    memo.set(key, t);
    return t;
  };
  geo.mask = fn => { const m = new Uint8Array(geo.n); for (let c = 0; c < geo.n; c++) m[c] = fn(c) ? 1 : 0; return m; };
  geo.cell = name => { for (let c = 0; c < geo.n; c++) if (geo.name(c) === name) return c; return -1; };
  return geo;
}

export function squareGeo(w, h, { wrapX = false } = {}) {
  const n = w * h;
  const geo = { kind: 'square', w, h, d: 1, n, wrapX, x: new Int16Array(n), y: new Int16Array(n), z: new Int16Array(n) };
  for (let c = 0; c < n; c++) { geo.x[c] = c % w; geo.y[c] = (c / w) | 0; }
  geo.index = (x, y) => {
    if (wrapX) x = ((x % w) + w) % w;
    return x < 0 || x >= w || y < 0 || y >= h ? -1 : x + y * w;
  };
  geo.flip = v => [v[0], -v[1], 0];
  geo.rank = (c, col) => (col ? h - 1 - geo.y[c] : geo.y[c]);
  geo.file = c => geo.x[c];
  geo.name = c => String.fromCharCode(97 + geo.x[c]) + (geo.y[c] + 1);
  return withTables(geo);
}

export function cubeGeo(w, h, d) {
  const n = w * h * d;
  const geo = { kind: 'cube', w, h, d, n, x: new Int16Array(n), y: new Int16Array(n), z: new Int16Array(n) };
  for (let c = 0; c < n; c++) { geo.x[c] = c % w; geo.y[c] = ((c / w) | 0) % h; geo.z[c] = (c / (w * h)) | 0; }
  geo.index = (x, y, z) => (x < 0 || x >= w || y < 0 || y >= h || z < 0 || z >= d ? -1 : x + y * w + z * w * h);
  geo.flip = v => [v[0], -v[1], -(v[2] || 0)];
  geo.rank = (c, col) => (col ? h - 1 - geo.y[c] : geo.y[c]);
  geo.file = c => geo.x[c];
  geo.name = c => String.fromCharCode(65 + geo.z[c]) + String.fromCharCode(97 + geo.x[c]) + (geo.y[c] + 1);
  return withTables(geo);
}

// Flat-topped hexagons in axial coordinates: pixel x = 1.5q, y = sqrt3 (r + q/2), y pointing up.
export function hexGeo(radius) {
  const qs = [], rs = [];
  for (let q = -radius; q <= radius; q++)
    for (let r = Math.max(-radius, -radius - q); r <= Math.min(radius, radius - q); r++) { qs.push(q); rs.push(r); }
  const n = qs.length, map = new Map();
  qs.forEach((q, i) => map.set(q * 100 + rs[i], i));
  const FILES = 'abcdefghikl';
  const geo = { kind: 'hex', radius, w: radius * 2 + 1, h: radius * 2 + 1, d: 1, n, x: Int16Array.from(qs), y: Int16Array.from(rs), z: new Int16Array(n) };
  const rmin = q => Math.max(-radius, -radius - q), rmax = q => Math.min(radius, radius - q);
  geo.index = (q, r) => { const c = map.get(q * 100 + r); return c === undefined ? -1 : c; };
  geo.flip = v => [v[0], -v[1] - v[0], 0];
  geo.rank = (c, col) => (col ? rmax(geo.x[c]) - geo.y[c] : geo.y[c] - rmin(geo.x[c]));
  geo.file = c => geo.x[c] + radius;
  geo.name = c => FILES[geo.x[c] + radius] + (geo.y[c] - rmin(geo.x[c]) + 1);
  geo.last = (c, col) => (col ? geo.y[c] === rmin(geo.x[c]) : geo.y[c] === rmax(geo.x[c]));
  return withTables(geo);
}

// ---------- state

class State {
  constructor() {
    this.b = null; this.hand = null; this.turn = 0; this.cr = 0; this.ep = -1; this.epv = -1;
    this.half = 0; this.ply = 0; this.k0 = -1; this.k1 = -1; this.c0 = 0; this.c1 = 0;
    this.left = 1; this.tno = 1; this.phase = 0; this.duck = -1; this.end = 0; this.why = '';
    this.h = 0; this.h2 = 0; this.pp = 0; this.rk = null; this.kc = null;
  }
}

function copy(s) {
  const n = new State();
  n.b = s.b.slice(); n.hand = s.hand ? s.hand.slice() : null; n.turn = s.turn; n.cr = s.cr; n.ep = s.ep; n.epv = s.epv;
  n.half = s.half; n.ply = s.ply; n.k0 = s.k0; n.k1 = s.k1; n.c0 = s.c0; n.c1 = s.c1;
  n.left = s.left; n.tno = s.tno; n.phase = s.phase; n.duck = s.duck; n.end = s.end; n.why = s.why;
  n.h = s.h; n.h2 = s.h2; n.pp = s.pp; n.rk = s.rk; n.kc = s.kc;
  return n;
}

function rng(seed) {
  let h = 2166136261 ^ seed;
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return h | 0; };
}
function strHash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return h | 0 || 1; }

// ---------- variant compilation

export class Variant {
  constructor(d) {
    this.d = d; this.id = d.id; this.name = d.name; this.r = d.rules || {};
    const geo = this.geo = d.geo;
    this.letters = Object.keys(d.pieces);
    this.T = this.letters.length;
    this.types = [null, ...this.letters.map(l => ({ letter: l, ...d.pieces[l] }))];
    this.typeOf = Object.create(null);
    this.letters.forEach((l, i) => { this.typeOf[l] = i + 1; });
    const T = this.T;
    this.K = 2 * T + 2;
    const R = rng(strHash(d.id));
    const size = geo.n * this.K;
    this.z1 = new Int32Array(size); this.z2 = new Int32Array(size);
    for (let i = 0; i < size; i++) { this.z1[i] = R(); this.z2[i] = R(); }
    this.zh = new Int32Array(2 * (T + 1) * 64).map(() => R());
    this.zep = new Int32Array(geo.n).map(() => R());
    this.zcr = new Int32Array(16).map(() => R());
    this.zt = R(); this.zmisc = new Int32Array(256).map(() => R());

    this.isPawn = new Uint8Array(T + 1); this.isRoyal = new Uint8Array(T + 1);
    this.val = new Int32Array(T + 1); this.demote = new Uint8Array(T + 1);
    for (let t = 1; t <= T; t++) {
      const p = this.types[t];
      this.isPawn[t] = p.pawn ? 1 : 0; this.isRoyal[t] = p.royal ? 1 : 0;
      this.val[t] = p.val || 0; this.demote[t] = p.demote ? this.typeOf[p.demote] : t;
    }
    this.castleKT = this.typeOf[d.castleKing || 'K'] || 0;
    this.castleRT = this.typeOf.R || 0;
    this.castling = d.castling !== false && !!this.castleKT && !!this.castleRT;
    this.castleTo = d.castleTo || { kk: geo.w - 2, kr: geo.w - 3, qk: 2, qr: 3 };
    this.multi = !!d.movesFor;
    this.fifty = d.fifty === undefined ? 100 : d.fifty;
    this.repeats = d.repeats || 3;

    this.atoms = [[null], [null]];
    for (let c = 0; c < 2; c++)
      for (let t = 1; t <= T; t++) this.atoms[c][t] = this.types[t].atoms.map(a => this.compileAtom(a, c));
    this.rev = [this.compileReverse(0), this.compileReverse(1)];

    // Promotion tables per colour and type.
    this.promoZone = [[], []]; this.promoTo = [[], []]; this.mustPromote = [[], []];
    this.promoOptional = new Uint8Array(T + 1);
    for (let c = 0; c < 2; c++)
      for (let t = 1; t <= T; t++) {
        const p = this.types[t].promo;
        if (!p) { this.promoZone[c][t] = null; continue; }
        const inZone = p.zone || (x => geo.last ? geo.last(x, c) : geo.rank(x, c) === geo.h - 1);
        this.promoZone[c][t] = geo.mask(x => inZone(x, c, geo));
        const to = Array.isArray(p.to[0]) ? p.to[c] : p.to;
        this.promoTo[c][t] = to.map(l => this.typeOf[l]);
        this.mustPromote[c][t] = p.must ? geo.mask(x => p.must(x, c, geo)) : null;
        this.promoOptional[t] = p.optional ? 1 : 0;
      }
    this.promoFromToo = !!d.promoFromToo;

    // Where a piece may be dropped.
    this.dropMask = [[], []];
    for (let c = 0; c < 2; c++)
      for (let t = 1; t <= T; t++) {
        const fn = this.types[t].dropZone || d.dropZone;
        this.dropMask[c][t] = fn ? geo.mask(x => fn(x, c, geo)) : null;
      }
    this.nifuT = d.nifu ? this.typeOf[d.nifu] : 0;
    this.noDropMateT = d.noDropMate ? this.typeOf[d.noDropMate] : 0;

    if (this.r.hill) this.hillMask = geo.mask(c => this.r.hill.includes(geo.name(c)));
    if (this.r.center) this.centerCell = geo.cell(this.r.center);
    if (this.r.atomic) this.around = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].map(v => geo.table(v));

    this.royalFor = [false, false];
    this.buildPST();
  }

  compileAtom(a, c) {
    const geo = this.geo, o = c ? geo.flip : (v => v);
    const v = o(a.v);
    const neg = [-v[0], -v[1], -(v[2] || 0)];
    return {
      k: a.k, to: geo.table(v), rto: geo.table(neg),
      b1: a.block ? geo.table(o(a.block[0])) : null,
      b2: a.block && a.block[1] ? geo.table(o(a.block[1])) : null,
      mov: a.mov !== 0, cap: a.cap !== 0, dbl: !!a.dbl,
      from: a.from ? geo.mask(x => a.from(x, c, geo)) : null,
      dest: a.dest ? geo.mask(x => a.dest(x, c, geo)) : null,
      noSame: a.noSame ? this.typeOf[a.noSame] : 0, jump: !!a.jump,
    };
  }

  // For attack detection we walk outward from the target along reversed vectors.
  compileReverse(c) {
    const out = [], plain = new Map();
    for (let t = 1; t <= this.T; t++)
      for (const a of this.atoms[c][t]) {
        if (!a.cap) continue;
        const isPlain = !a.b1 && !a.from && !a.dest && !a.noSame;
        if (isPlain) {
          const key = a.k + '|' + plain.size;
          let hit = null;
          for (const e of plain.values()) if (e.k === a.k && e.rto === a.rto) { hit = e; break; }
          if (hit) { hit.mask[t] = 1; continue; }
          const e = { k: a.k, rto: a.rto, mask: new Uint8Array(this.T + 1), b1: null, b2: null, from: null, dest: null, noSame: 0 };
          e.mask[t] = 1; plain.set(key, e); out.push(e);
        } else {
          const e = { k: a.k, rto: a.rto, mask: new Uint8Array(this.T + 1), b1: a.b1, b2: a.b2, from: a.from, dest: a.dest, noSame: a.noSame };
          e.mask[t] = 1; out.push(e);
        }
      }
    // Short lookups first: most attacks come from leapers and pawns.
    return out.sort((x, y) => x.k - y.k);
  }

  buildPST() {
    const geo = this.geo, T = this.T;
    const mx = (Math.max(...geo.x) + Math.min(...geo.x)) / 2, my = (Math.max(...geo.y) + Math.min(...geo.y)) / 2, mz = (Math.max(...geo.z) + Math.min(...geo.z)) / 2;
    const center = new Float32Array(geo.n);
    let far = 0.001;
    for (let c = 0; c < geo.n; c++) {
      const d = Math.hypot(geo.x[c] - mx, geo.y[c] - my, geo.z[c] - mz);
      center[c] = d; if (d > far) far = d;
    }
    this.pst = [[null], [null]];
    for (let col = 0; col < 2; col++)
      for (let t = 1; t <= T; t++) {
        const p = this.types[t], tab = new Int16Array(geo.n);
        const cw = p.cw !== undefined ? p.cw : p.royal ? -14 : p.pawn ? 6 : 18;
        const aw = p.aw !== undefined ? p.aw : p.pawn ? 90 / Math.max(geo.h - 2, 1) : 0;
        for (let c = 0; c < geo.n; c++) tab[c] = Math.round(cw * (1 - center[c] / far)) + Math.round(aw * geo.rank(c, col));
        this.pst[col][t] = tab;
      }
  }

  code(v) { return v === NEUTRAL ? 2 * this.T + 1 : v > 0 ? v : this.T - v; }

  // ---------- starting position

  start(seed = 0) {
    const d = this.d;
    if (d.layout) return this.fromLayout(d.layout);
    return this.fromFen(typeof d.fen === 'function' ? d.fen(seed >>> 0) : d.fen);
  }

  blank() {
    const s = new State();
    s.b = new Int8Array(this.geo.n);
    s.rk = new Int16Array([-1, -1, -1, -1]); s.kc = new Int16Array([-1, -1]);
    if (this.d.hand) s.hand = new Int8Array(2 * (this.T + 1));
    return s;
  }

  finishSetup(s) {
    let h = 0, h2 = 0;
    for (let c = 0; c < this.geo.n; c++) {
      const v = s.b[c];
      if (!v) continue;
      const k = c * this.K + this.code(v);
      h ^= this.z1[k]; h2 ^= this.z2[k];
      if (v === NEUTRAL) { s.duck = c; continue; }
      if (this.isRoyal[Math.abs(v)]) { if (v > 0) s.k0 = c; else s.k1 = c; }
    }
    s.h = h; s.h2 = h2;
    if (this.multi) s.left = this.d.movesFor(0, 1);
    const anyRoyal = col => {
      for (let c = 0; c < this.geo.n; c++) { const v = s.b[c]; if (v && v !== NEUTRAL && (v > 0) === (col === 0) && this.isRoyal[Math.abs(v)]) return true; }
      if (s.hand) for (let t = 1; t <= this.T; t++) if (s.hand[col * (this.T + 1) + t] && this.isRoyal[t]) return true;
      return false;
    };
    this.royalFor = [anyRoyal(0), anyRoyal(1)];
    return s;
  }

  fromLayout(lay) {
    const s = this.blank();
    for (const [col, list] of [[0, lay.w], [1, lay.b]])
      for (const [l, cells] of Object.entries(list))
        for (const name of cells.split(' ')) {
          const c = this.geo.cell(name);
          if (c < 0) throw new Error('bad cell ' + name);
          s.b[c] = (col ? -1 : 1) * this.typeOf[l];
        }
    return this.finishSetup(s);
  }

  fromFen(fen) {
    const s = this.blank(), geo = this.geo;
    const parts = fen.trim().split(/\s+/);
    let boardPart = parts[0], handPart = '';
    const hb = boardPart.indexOf('[');
    if (hb >= 0) { handPart = boardPart.slice(hb + 1, boardPart.indexOf(']')); boardPart = boardPart.slice(0, hb); }
    const rows = boardPart.split('/');
    rows.forEach((row, ri) => {
      const y = geo.h - 1 - ri;
      let x = 0, i = 0;
      while (i < row.length) {
        const ch = row[i];
        if (ch >= '0' && ch <= '9') {
          let num = 0;
          while (i < row.length && row[i] >= '0' && row[i] <= '9') num = num * 10 + +row[i++];
          x += num; continue;
        }
        if (ch === '*') { s.b[geo.index(x++, y)] = NEUTRAL; i++; continue; }
        let token = ch; i++;
        if (ch === '+') { token += row[i]; i++; }
        if (row[i] === '~') { token += '~'; i++; }
        const white = token.toUpperCase() === token;
        const t = this.typeOf[token.toUpperCase()];
        if (!t) throw new Error('unknown piece ' + token + ' in ' + this.id);
        s.b[geo.index(x++, y)] = white ? t : -t;
      }
    });
    if (handPart && s.hand)
      for (const ch of handPart) {
        const white = ch.toUpperCase() === ch;
        s.hand[(white ? 0 : 1) * (this.T + 1) + this.typeOf[ch.toUpperCase()]]++;
      }
    s.turn = parts[1] === 'b' ? 1 : 0;
    if (s.turn) s.h ^= this.zt;
    const cr = parts[2] || '-';
    if (cr !== '-' && this.castling) {
      const kingCell = col => { for (let c = 0; c < geo.n; c++) if (s.b[c] === (col ? -1 : 1) * this.castleKT) return c; return -1; };
      for (const ch of cr) {
        const col = ch.toUpperCase() === ch ? 0 : 1, kc = kingCell(col);
        if (kc < 0) continue;
        s.kc[col] = kc;
        const rook = (col ? -1 : 1) * this.castleRT, y = geo.y[kc], up = ch.toUpperCase();
        let side, rc = -1;
        if (up === 'K') { side = 0; for (let x = geo.w - 1; x > geo.x[kc]; x--) if (s.b[geo.index(x, y)] === rook) { rc = geo.index(x, y); break; } }
        else if (up === 'Q') { side = 1; for (let x = 0; x < geo.x[kc]; x++) if (s.b[geo.index(x, y)] === rook) { rc = geo.index(x, y); break; } }
        else { const x = up.charCodeAt(0) - 65; rc = geo.index(x, y); side = x > geo.x[kc] ? 0 : 1; }
        if (rc < 0) continue;
        s.rk[col * 2 + side] = rc; s.cr |= 1 << (col * 2 + side);
      }
    }
    if (parts[3] && parts[3] !== '-') {
      const e = geo.cell(parts[3]);
      if (e >= 0) {
        s.ep = e; s.epv = geo.index(geo.x[e], geo.y[e] + (s.turn ? 1 : -1));
      }
    }
    s.half = +(parts[4] || 0);
    this.finishSetup(s);
    if (s.turn) { s.h ^= this.zt; }
    if (s.ep >= 0) s.h ^= this.zep[s.ep];
    s.h ^= this.zcr[s.cr];
    return s;
  }
}

function put(V, n, c, v) {
  const o = n.b[c];
  if (o !== 0) { const k = c * V.K + V.code(o); n.h ^= V.z1[k]; n.h2 ^= V.z2[k]; }
  if (v !== 0) { const k = c * V.K + V.code(v); n.h ^= V.z1[k]; n.h2 ^= V.z2[k]; }
  n.b[c] = v;
}

function handAdd(V, n, col, t, delta) {
  const i = col * (V.T + 1) + t, cur = n.hand[i], z = V.zh;
  const base = i * 64;
  const a = z[base + Math.min(cur, 63)], b = z[base + Math.min(cur + delta, 63)];
  n.h ^= a ^ b;
  n.h2 ^= Math.imul(a, 31) ^ Math.imul(b, 31);
  n.hand[i] = cur + delta;
}

// ---------- attacks

export function attacked(V, s, cell, by) {
  const b = s.b, rev = V.rev[by], white = by === 0;
  for (let i = 0; i < rev.length; i++) {
    const e = rev[i];
    if (e.dest && !e.dest[cell]) continue;
    const rto = e.rto;
    if (e.k === LEAP) {
      const a = rto[cell];
      if (a < 0) continue;
      const p = b[a];
      if (p === 0 || p === NEUTRAL || (p > 0) !== white || !e.mask[p > 0 ? p : -p]) continue;
      if (e.from && !e.from[a]) continue;
      if (e.b1 && b[e.b1[a]] !== 0) continue;
      if (e.b2 && b[e.b2[a]] !== 0) continue;
      return true;
    }
    if (e.k === RIDE) {
      let a = rto[cell];
      while (a >= 0 && a !== cell) {
        if (e.dest && !e.dest[a]) break;
        const p = b[a];
        if (p !== 0) {
          if (p !== NEUTRAL && (p > 0) === white && e.mask[p > 0 ? p : -p] && (!e.from || e.from[a])) return true;
          break;
        }
        a = rto[a];
      }
      continue;
    }
    if (e.k === CANNON) {
      let a = rto[cell], screens = 0;
      while (a >= 0 && a !== cell) {
        if (e.dest && !e.dest[a]) break;
        const p = b[a];
        if (p !== 0) {
          if (screens === 0) {
            if (e.noSame && Math.abs(p) === e.noSame) break;
            screens = 1;
          } else {
            if (p !== NEUTRAL && (p > 0) === white && e.mask[p > 0 ? p : -p] && (!e.from || e.from[a])) {
              // A cannon may not take another cannon in the games that say so.
              if (!(e.noSame && Math.abs(b[cell]) === e.noSame)) return true;
            }
            break;
          }
        }
        a = rto[a];
      }
      continue;
    }
    // Grasshopper: the neighbour must be a screen, then the first piece behind it is the hopper.
    let a = rto[cell];
    if (a < 0 || b[a] === 0) continue;
    a = rto[a];
    while (a >= 0 && a !== cell) {
      const p = b[a];
      if (p !== 0) {
        if (p !== NEUTRAL && (p > 0) === white && e.mask[p > 0 ? p : -p]) return true;
        break;
      }
      a = rto[a];
    }
  }
  return false;
}

const adjacent = (V, c1, c2) => {
  const g = V.geo;
  return Math.abs(g.x[c1] - g.x[c2]) <= 1 && Math.abs(g.y[c1] - g.y[c2]) <= 1 && g.z[c1] === g.z[c2];
};

export function inCheck(V, s, col) {
  const k = col ? s.k1 : s.k0;
  if (k < 0) return false;
  if (V.r.kingCapture) return attacked(V, s, k, 1 - col);
  if (V.r.atomic) {
    const o = col ? s.k0 : s.k1;
    if (o >= 0 && adjacent(V, k, o)) return false;
  }
  return attacked(V, s, k, 1 - col);
}

// ---------- pseudo-legal generation

function addMove(V, out, f, t, type, col, fl, isCap) {
  const pz = V.promoZone[col][type];
  if (pz && (pz[t] || (V.promoFromToo && pz[f])) && !(V.r.rifle && isCap)) {
    const opts = V.promoTo[col][type];
    for (let i = 0; i < opts.length; i++) out.push(mk(f, t, opts[i], fl));
    if (V.promoOptional[type]) {
      const must = V.mustPromote[col][type];
      if (!must || !must[t]) out.push(mk(f, t, 0, fl));
    }
    return;
  }
  out.push(mk(f, t, 0, fl));
}

export function pseudo(V, s) {
  const out = [], b = s.b, n = V.geo.n, us = s.turn, white = us === 0, r = V.r;

  if (s.phase === 1) {
    for (let c = 0; c < n; c++) if (b[c] === 0) out.push(mk(DROP, c, 0, F_DUCK));
    return out;
  }

  let placing = false;
  if (s.hand) {
    const base = us * (V.T + 1);
    for (let t = 1; t <= V.T; t++) {
      if (s.hand[base + t] <= 0) continue;
      if (r.placement) placing = true;
      const mask = V.dropMask[us][t];
      let filesWithPawn = null;
      if (t === V.nifuT) {
        filesWithPawn = new Uint8Array(V.geo.w);
        for (let c = 0; c < n; c++) if (b[c] === (white ? t : -t)) filesWithPawn[V.geo.x[c]] = 1;
      }
      for (let c = 0; c < n; c++) {
        if (b[c] !== 0 || (mask && !mask[c])) continue;
        if (filesWithPawn && filesWithPawn[V.geo.x[c]]) continue;
        out.push(mk(DROP, c, t));
      }
    }
  }
  if (placing) return out;

  for (let c = 0; c < n; c++) {
    const p = b[c];
    if (p === 0 || p === NEUTRAL || (p > 0) !== white) continue;
    const type = p > 0 ? p : -p, atoms = V.atoms[us][type];
    for (let i = 0; i < atoms.length; i++) {
      const a = atoms[i];
      if (a.from && !a.from[c]) continue;
      const to = a.to, dest = a.dest;
      if (a.k === LEAP) {
        const d = to[c];
        if (d < 0 || (dest && !dest[d])) continue;
        if (a.b1 && b[a.b1[c]] !== 0) continue;
        if (a.b2 && b[a.b2[c]] !== 0) continue;
        const q = b[d];
        if (q === 0) {
          if (a.mov) addMove(V, out, c, d, type, us, a.dbl ? F_DBL : 0, false);
          else if (a.cap && d === s.ep && V.isPawn[type]) addMove(V, out, c, d, type, us, F_EP, true);
        } else if (a.cap && q !== NEUTRAL && (q > 0) !== white) addMove(V, out, c, d, type, us, 0, true);
      } else if (a.k === RIDE) {
        let d = to[c];
        while (d >= 0 && d !== c && (!dest || dest[d])) {
          const q = b[d];
          if (q === 0) { if (a.mov) addMove(V, out, c, d, type, us, 0, false); }
          else {
            if (a.cap && q !== NEUTRAL && (q > 0) !== white) addMove(V, out, c, d, type, us, 0, true);
            break;
          }
          d = to[d];
        }
      } else if (a.k === CANNON) {
        let d = to[c], screen = false;
        while (d >= 0 && d !== c && (!dest || dest[d])) {
          const q = b[d];
          if (!screen) {
            if (q === 0) { if (a.mov && !a.jump) addMove(V, out, c, d, type, us, 0, false); }
            else {
              if (a.noSame && Math.abs(q) === a.noSame) break;
              screen = true;
            }
          } else if (q === 0) {
            if (a.jump) addMove(V, out, c, d, type, us, 0, false);
          } else {
            if (q !== NEUTRAL && (q > 0) !== white && !(a.noSame && Math.abs(q) === a.noSame)) addMove(V, out, c, d, type, us, 0, true);
            break;
          }
          d = to[d];
        }
      } else {
        let d = to[c];
        if (d < 0 || b[d] === 0) continue;
        while (d >= 0 && d !== c && b[d] !== 0) { d = to[d]; break; }
        if (d < 0 || d === c) continue;
        const q = b[d];
        if (q === 0) addMove(V, out, c, d, type, us, 0, false);
        else if (q !== NEUTRAL && (q > 0) !== white) addMove(V, out, c, d, type, us, 0, true);
      }
    }
  }

  if (V.castling && s.cr) genCastle(V, s, out);
  if (V.d.canPass) out.push(mk(PASS, 0));

  if (r.forcedCapture) {
    const caps = out.filter(m => mFl(m) === F_EP || b[mT(m)] !== 0);
    if (caps.length) return caps;
  }
  return out;
}

function genCastle(V, s, out) {
  const us = s.turn, bits = (s.cr >> (us * 2)) & 3;
  if (!bits) return;
  const g = V.geo, b = s.b, kc = s.kc[us], r = V.r, y = g.y[kc];
  const noCheck = r.kingCapture || !V.isRoyal[V.castleKT];
  if (!noCheck && inCheck(V, s, us)) return;
  const to = V.castleTo, them = 1 - us;
  for (let side = 0; side < 2; side++) {
    if (!(bits & (1 << side))) continue;
    const rc = s.rk[us * 2 + side];
    const kx = side ? to.qk : to.kk, rx = side ? to.qr : to.kr;
    const x0 = g.x[kc], x1 = g.x[rc];
    const lo = Math.min(x0, x1, kx, rx), hi = Math.max(x0, x1, kx, rx);
    let ok = true;
    for (let x = lo; x <= hi && ok; x++) {
      const c = g.index(x, y);
      if (c !== kc && c !== rc && b[c] !== 0) ok = false;
    }
    if (!ok) continue;
    if (!noCheck) {
      const step = kx >= x0 ? 1 : -1;
      const enemyK = us ? s.k0 : s.k1;
      for (let x = x0; ok; x += step) {
        const c = g.index(x, y);
        if (!(r.atomic && enemyK >= 0 && adjacent(V, c, enemyK)) && attacked(V, s, c, them)) ok = false;
        if (x === kx) break;
      }
      if (!ok) continue;
    }
    out.push(mk(kc, g.index(kx, y), 0, side ? F_OOO : F_OO));
  }
}

// ---------- applying moves

function endTurn(V, n) {
  n.turn ^= 1; n.h ^= V.zt;
  if (V.multi) {
    n.h ^= V.zmisc[n.left & 255];
    n.tno++;
    n.left = V.d.movesFor(n.turn, n.tno);
    n.h ^= V.zmisc[(n.left + 128) & 255];
  }
}

function pieceCount(V, s, col) {
  let count = 0;
  const b = s.b;
  for (let c = 0; c < V.geo.n; c++) { const p = b[c]; if (p !== 0 && p !== NEUTRAL && (p > 0) === (col === 0)) count++; }
  return count;
}

function insufficient(V, s) {
  const b = s.b;
  let minors = 0;
  for (let c = 0; c < V.geo.n; c++) {
    const p = b[c];
    if (p === 0 || p === NEUTRAL) continue;
    const t = V.types[Math.abs(p)];
    if (t.royal) continue;
    if (t.minor) { minors++; if (minors > 1) return false; } else return false;
  }
  return true;
}

export function apply(V, s, m) {
  const n = copy(s), r = V.r;
  const f = m & 255, t = (m >>> 8) & 255, pr = (m >>> 16) & 255, fl = (m >>> 24) & 15;
  const us = s.turn, them = 1 - us, sgn = us ? -1 : 1;
  if (n.ep >= 0) { n.h ^= V.zep[n.ep]; n.ep = -1; n.epv = -1; }
  n.ply = s.ply + 1;
  n.half = s.half + 1;
  n.pp = 0;
  let captured = 0, moverT = 0;

  if (f === PASS) {
    n.pp = 1;
    if (s.pp && V.d.canPass) { n.end = 3; n.why = 'passes'; }
  } else if (fl === F_DUCK) {
    if (n.duck >= 0) put(V, n, n.duck, 0);
    put(V, n, t, NEUTRAL); n.duck = t; n.phase = 0;
    n.half = s.half; // the duck does not count toward the fifty-move rule
    n.h ^= V.zmisc[7];
    endTurn(V, n);
    return n;
  } else if (f === DROP) {
    put(V, n, t, sgn * pr);
    handAdd(V, n, us, pr, -1);
    if (V.isRoyal[pr]) { if (us) n.k1 = t; else n.k0 = t; }
    moverT = pr;
  } else if (fl === F_OO || fl === F_OOO) {
    const side = fl === F_OOO ? 1 : 0, rc = s.rk[us * 2 + side], g = V.geo;
    const rt = g.index(side ? V.castleTo.qr : V.castleTo.kr, g.y[f]);
    const kp = s.b[f], rp = s.b[rc];
    moverT = Math.abs(kp);
    put(V, n, f, 0); put(V, n, rc, 0);
    put(V, n, t, kp); put(V, n, rt, rp);
    if (V.isRoyal[moverT]) { if (us) n.k1 = t; else n.k0 = t; }
    const oldCr = n.cr;
    n.cr &= ~(3 << (us * 2));
    n.h ^= V.zcr[oldCr] ^ V.zcr[n.cr];
  } else {
    const p = s.b[f];
    moverT = p > 0 ? p : -p;
    const vc = fl === F_EP ? s.epv : t;
    const q = s.b[vc];
    captured = q === 0 ? 0 : q > 0 ? q : -q;
    if (V.isPawn[moverT] || captured) n.half = 0;
    put(V, n, f, 0);
    if (fl === F_EP) put(V, n, vc, 0);
    let at = t, placeT = pr || moverT;
    if (captured) {
      if (r.rifle) { put(V, n, t, 0); at = f; placeT = moverT; }
      else if (r.cannibal && !V.isRoyal[moverT] && !pr) placeT = V.demote[captured] && !V.isRoyal[captured] ? captured : moverT;
      if (r.kamikaze || r.atomic) at = -1;
      if (at === -1 && t !== vc) { /* en passant: the arrival square was empty */ }
      if (at === -1) put(V, n, t, 0);
    }
    if (at >= 0) put(V, n, at, sgn * placeT);
    if (V.isRoyal[moverT]) { if (us) n.k1 = at; else n.k0 = at; }
    if (captured && V.isRoyal[captured]) { if (them) n.k1 = -1; else n.k0 = -1; }

    if (captured && r.atomic) {
      const around = V.around;
      for (let i = 0; i < around.length; i++) {
        const c = around[i][t];
        if (c < 0) continue;
        const v = n.b[c];
        if (v === 0 || v === NEUTRAL) continue;
        const vt = v > 0 ? v : -v;
        if (V.isPawn[vt]) continue;
        put(V, n, c, 0);
        if (V.isRoyal[vt]) { if (v > 0) n.k0 = -1; else n.k1 = -1; }
      }
    }
    if (captured && r.handCapture) handAdd(V, n, us, V.demote[captured], 1);
    if (captured && r.circe) {
      const home = V.d.rebirth(V, q, vc, them);
      if (home >= 0 && n.b[home] === 0) put(V, n, home, q);
    }
    if (fl === F_DBL) {
      const g = V.geo;
      n.ep = g.index((g.x[f] + g.x[t]) >> 1, (g.y[f] + g.y[t]) >> 1, (g.z[f] + g.z[t]) >> 1);
      n.epv = t;
      n.h ^= V.zep[n.ep];
    }
    if (n.cr) {
      const oldCr = n.cr;
      if (moverT === V.castleKT) n.cr &= ~(3 << (us * 2));
      for (let i = 0; i < 4; i++) {
        if (!(n.cr & (1 << i))) continue;
        const rc = s.rk[i];
        if (rc === f || rc === t) n.cr &= ~(1 << i);
        else if (r.atomic && captured && n.b[rc] !== (i < 2 ? V.castleRT : -V.castleRT)) n.cr &= ~(1 << i);
      }
      if (r.atomic && captured) for (let col = 0; col < 2; col++) if ((n.cr >> (col * 2)) & 3) {
        if (n.b[s.kc[col]] !== (col ? -V.castleKT : V.castleKT)) n.cr &= ~(3 << (col * 2));
      }
      if (n.cr !== oldCr) n.h ^= V.zcr[oldCr] ^ V.zcr[n.cr];
    }
  }

  // ---------- rule endings that follow straight from this move
  if (!n.end) {
    const themK = them ? n.k1 : n.k0, ourK = us ? n.k1 : n.k0;
    if (captured && V.isRoyal[captured] && r.kingCapture) { n.end = us + 1; n.why = 'king'; }
    else if (r.atomic && V.royalFor[them] && themK < 0 && ourK >= 0) { n.end = us + 1; n.why = 'explosion'; }
    else if (r.hill && ourK >= 0 && V.hillMask[ourK]) { n.end = us + 1; n.why = 'hill'; }
    else if (r.promoteWins && moverT && V.isPawn[moverT] && V.geo.rank(t, us) === V.geo.h - 1) { n.end = us + 1; n.why = 'promoted'; }
    else if (r.center && f === V.centerCell && f < DROP - 1) { n.end = us + 1; n.why = 'center'; }
    else if (r.race) {
      const top = V.geo.h - 1, wk = n.k0 >= 0 && V.geo.y[n.k0] === top, bk = n.k1 >= 0 && V.geo.y[n.k1] === top;
      if (us === 1) {
        if (wk && bk) { n.end = 3; n.why = 'race-tie'; }
        else if (wk) { n.end = 1; n.why = 'race'; }
        else if (bk) { n.end = 2; n.why = 'race'; }
      } else if (bk) { n.end = 2; n.why = 'race'; }
      else if (wk && !(V.geo.y[n.k1] === top - 1 && blackCanFinish(V, n))) { n.end = 1; n.why = 'race'; }
    } else if (captured) {
      if (r.extinction) {
        if (!typeLeft(V, n, them, V.demote[captured]) ) { n.end = us + 1; n.why = 'extinct'; }
      } else if (r.captureAllWins) {
        if (pieceCount(V, n, them) === 0) { n.end = us + 1; n.why = 'wiped'; }
      } else if (r.material && insufficient(V, n)) { n.end = 3; n.why = 'material'; }
    }
    if (!n.end && r.extinction && pr && !typeLeft(V, n, us, moverT)) { n.end = them + 1; n.why = 'extinct'; }
    if (!n.end && r.bareKing) bareKingRule(V, n, us);
    if (!n.end && V.fifty && n.half >= V.fifty) { n.end = 3; n.why = 'fifty'; }
  }

  let gives = false;
  if ((r.checks || V.multi) && !n.end) gives = inCheck(V, n, them);
  if (r.checks && gives) {
    if (us) { n.h ^= V.zmisc[20 + n.c1]; n.c1++; } else { n.h ^= V.zmisc[40 + n.c0]; n.c0++; }
    if ((us ? n.c1 : n.c0) >= r.checks) { n.end = us + 1; n.why = 'checks'; }
  }

  if (r.duck && !n.end && fl !== F_DUCK) { n.phase = 1; n.h ^= V.zmisc[7]; return n; }
  if (V.multi) {
    n.h ^= V.zmisc[n.left & 255];
    n.left--;
    n.h ^= V.zmisc[n.left & 255];
    if (n.left > 0 && !gives && !n.end) return n;
  }
  endTurn(V, n);
  return n;
}

function typeLeft(V, s, col, t) {
  const want = col ? -t : t;
  for (let c = 0; c < V.geo.n; c++) {
    const p = s.b[c];
    if (p === want) return true;
    if (p !== 0 && p !== NEUTRAL && (p > 0) === (col === 0) && V.demote[Math.abs(p)] === t) return true;
  }
  return false;
}

function blackCanFinish(V, n) {
  // White has reached the goal; black still gets one move if the black king can reach it too.
  const k = n.k1, top = V.geo.h - 1, g = V.geo;
  for (const dx of [-1, 0, 1]) {
    const c = g.index(g.x[k] + dx, top);
    if (c < 0) continue;
    const v = n.b[c];
    if (v < 0) continue;
    const probe = copy(n);
    probe.turn = 1; probe.end = 0;
    put(V, probe, k, 0); put(V, probe, c, -V.typeOf.K); probe.k1 = c;
    if (!attacked(V, probe, c, 0) && !attacked(V, probe, n.k0, 1)) return true;
  }
  return false;
}

function bareKingRule(V, n, us) {
  const them = 1 - us;
  const ours = pieceCount(V, n, us), theirs = pieceCount(V, n, them);
  if (ours === 1 && theirs === 1) { n.end = 3; n.why = 'bare-both'; return; }
  if (ours === 1) { n.end = them + 1; n.why = 'bare'; return; }
  if (theirs === 1) {
    if (ours === 2) {
      // They may still bare us straight back, which is a draw.
      for (let c = 0; c < V.geo.n; c++) {
        const p = n.b[c];
        if (p !== 0 && p !== NEUTRAL && (p > 0) === (us === 0) && !V.isRoyal[Math.abs(p)]) {
          if (attacked(V, n, c, them)) return;
          break;
        }
      }
    }
    n.end = us + 1; n.why = 'bare';
  }
}

// ---------- legality

function facing(V, s) {
  const g = V.geo;
  if (s.k0 < 0 || s.k1 < 0 || g.x[s.k0] !== g.x[s.k1]) return false;
  const x = g.x[s.k0];
  for (let y = g.y[s.k0] + 1; y < g.y[s.k1]; y++) if (s.b[g.index(x, y)] !== 0) return false;
  return true;
}

export function isLegal(V, s, m, n) {
  const r = V.r, us = s.turn, them = 1 - us;
  if (r.kingCapture) return true;
  if (V.royalFor[us]) {
    const kUs = us ? n.k1 : n.k0;
    if (kUs < 0) { if (!r.placement) return false; }
    else if (r.atomic) {
      const kThem = us ? n.k0 : n.k1;
      if (kThem < 0) return true;
      if (!adjacent(V, kUs, kThem) && attacked(V, n, kUs, them)) return false;
    } else if (attacked(V, n, kUs, them)) return false;
  }
  if (r.flying && facing(V, n)) return false;
  if (r.race) {
    const kThem = us ? n.k0 : n.k1;
    if (kThem >= 0 && attacked(V, n, kThem, us)) return false;
  }
  if (r.checkless) {
    const kThem = us ? n.k0 : n.k1;
    if (kThem >= 0 && attacked(V, n, kThem, us) && hasLegal(V, n)) return false;
  }
  if (V.noDropMateT && mF(m) === DROP && mP(m) === V.noDropMateT) {
    const kThem = us ? n.k0 : n.k1;
    if (kThem >= 0 && attacked(V, n, kThem, us) && !hasLegal(V, n)) return false;
  }
  return true;
}

// Rules like "no check unless it is mate" look one reply ahead. The depth cap keeps that from recursing.
let lookahead = 0;
function hasLegal(V, s) {
  if (s.end) return false;
  if (lookahead >= 2) return true;
  lookahead++;
  try {
    const ps = pseudo(V, s);
    for (let i = 0; i < ps.length; i++) if (isLegal(V, s, ps[i], apply(V, s, ps[i]))) return true;
    return false;
  } finally { lookahead--; }
}

export function legalMoves(V, s) {
  if (s.end) return [];
  const ps = pseudo(V, s), out = [];
  for (let i = 0; i < ps.length; i++) if (isLegal(V, s, ps[i], apply(V, s, ps[i]))) out.push(ps[i]);
  if (!out.length && V.multi && s.left < V.d.movesFor(s.turn, s.tno)) out.push(mk(PASS, 0));
  return out;
}

export function noMovesResult(V, s) {
  if (inCheck(V, s, s.turn) && !V.r.kingCapture) return { winner: 1 - s.turn, why: 'checkmate' };
  const st = V.r.stalemate || 'draw';
  if (st === 'draw') return { winner: -1, why: 'stalemate' };
  return { winner: st === 'win' ? s.turn : 1 - s.turn, why: st === 'win' ? 'no-moves-win' : 'stalemate-loss' };
}

// ---------- a whole game: positions, repetition, the result

export class Game {
  constructor(V, seed = 0) {
    this.V = V; this.seed = seed;
    this.states = [V.start(seed)];
    this.moves = [];
    this.seen = new Map();
    this.result = null;
    this.mark(this.states[0]);
    this._legal = null;
    this.settle();
  }
  get pos() { return this.states[this.states.length - 1]; }
  mark(s) {
    const key = s.h + ':' + s.h2;
    const c = (this.seen.get(key) || 0) + 1;
    this.seen.set(key, c);
    return c;
  }
  legal() { return this._legal || (this._legal = legalMoves(this.V, this.pos)); }
  settle() {
    const s = this.pos;
    if (s.end) {
      // A checkmate on the fiftieth move still counts as checkmate.
      if (s.why === 'fifty' && inCheck(this.V, s, s.turn)) {
        const again = copy(s); again.end = 0;
        if (!legalMoves(this.V, again).length) { this.result = { winner: 1 - s.turn, why: 'checkmate' }; return; }
      }
      this.result = { winner: s.end === 3 ? -1 : s.end - 1, why: s.why };
      return;
    }
    if (!this.legal().length) this.result = noMovesResult(this.V, s);
  }
  play(m) {
    if (this.result || !this.legal().includes(m)) return false;
    const n = apply(this.V, this.pos, m);
    this.states.push(n); this.moves.push(m); this._legal = null;
    const count = this.mark(n);
    this.settle();
    if (!this.result && count >= this.V.repeats && !n.phase) this.result = { winner: -1, why: 'repetition' };
    return true;
  }
}

// ---------- notation

export function moveText(V, s, m) {
  const g = V.geo, f = mF(m), t = mT(m), p = mP(m), fl = mFl(m);
  if (f === PASS) return 'pass';
  if (fl === F_DUCK) return '@' + g.name(t);
  if (fl === F_OO) return 'O-O';
  if (fl === F_OOO) return 'O-O-O';
  let text;
  if (f === DROP) text = V.types[p].letter + '@' + g.name(t);
  else {
    const type = Math.abs(s.b[f]), cap = s.b[t] !== 0 || fl === F_EP;
    const pawn = V.isPawn[type], letter = pawn && !V.d.showPawnLetter ? '' : V.types[type].letter.replace('~', '');
    let dis = '';
    if (pawn && !V.d.showPawnLetter) { if (cap) dis = g.name(f).replace(/\d+$/, ''); }
    else {
      const rivals = legalMoves(V, s).filter(x => mT(x) === t && mF(x) !== f && mF(x) < PASS && Math.abs(s.b[mF(x)]) === type);
      if (rivals.length) {
        const sameFile = rivals.some(x => g.file(mF(x)) === g.file(f) && g.z[mF(x)] === g.z[f]);
        dis = sameFile ? g.name(f) : g.name(f).replace(/\d+$/, '');
      }
    }
    text = letter + dis + (cap ? 'x' : '') + g.name(t);
    if (p) text += V.promoOptional[type] ? '+' : '=' + V.types[p].letter.replace('~', '');
  }
  const n = apply(V, s, m);
  if (n.end && n.end < 3) return text + (n.why === 'checks' ? '#' : '#');
  const col = s.turn;
  if (!V.r.kingCapture && !V.r.forcedCapture && (col ? n.k0 : n.k1) >= 0 && inCheck(V, n, 1 - col)) {
    return text + (n.turn !== col && legalMoves(V, n).length === 0 ? '#' : '+');
  }
  return text;
}

// ---------- fog of war

// The cells a colour can see: its own pieces and everywhere its pieces could move or capture.
export function visibleCells(V, s, col) {
  const g = V.geo, b = s.b, seen = new Uint8Array(g.n), white = col === 0;
  for (let c = 0; c < g.n; c++) {
    const p = b[c];
    if (p === 0 || p === NEUTRAL || (p > 0) !== white) continue;
    seen[c] = 1;
    for (const a of V.atoms[col][Math.abs(p)]) {
      if (a.from && !a.from[c]) continue;
      if (a.k === LEAP) {
        const d = a.to[c];
        if (d < 0 || (a.b1 && b[a.b1[c]] !== 0)) continue;
        if (a.mov && b[d] !== 0 && !a.cap) continue; // a blocked pawn does not see through what blocks it
        seen[d] = 1;
      } else {
        let d = a.to[c];
        while (d >= 0 && d !== c) {
          seen[d] = 1;
          if (b[d] !== 0) break;
          d = a.to[d];
        }
      }
    }
  }
  return seen;
}

export function perft(V, s, depth) {
  if (depth === 0) return 1;
  const ms = legalMoves(V, s);
  if (depth === 1) return ms.length;
  let total = 0;
  for (let i = 0; i < ms.length; i++) total += perft(V, apply(V, s, ms[i]), depth - 1);
  return total;
}

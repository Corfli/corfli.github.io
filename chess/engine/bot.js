// A generic alpha-beta player that works on any variant the engine can describe.
import { apply, pseudo, isLegal, legalMoves, inCheck, noMovesResult, attacked, mF, mT, mP, mFl, DROP, PASS, F_EP, F_DUCK, NEUTRAL, visibleCells } from './core.js';

const INF = 1000000, MATE = 900000;
const TT_BITS = 18, TT_SIZE = 1 << TT_BITS, TT_MASK = TT_SIZE - 1;

export const LEVELS = [
  { name: 'Beginner', depth: 1, ms: 200, noise: 320 },
  { name: 'Casual', depth: 2, ms: 300, noise: 150 },
  { name: 'Club', depth: 3, ms: 500, noise: 50 },
  { name: 'Strong', depth: 6, ms: 700, noise: 14 },
  { name: 'Expert', depth: 10, ms: 1500, noise: 4 },
  { name: 'Hardest', depth: 24, ms: 3500, noise: 0 },
];

class Timeout extends Error {}

export class Bot {
  constructor(V) {
    this.V = V;
    this.key = new Int32Array(TT_SIZE); this.val = new Int32Array(TT_SIZE);
    this.move = new Int32Array(TT_SIZE); this.meta = new Int8Array(TT_SIZE); // depth, then bound
    this.bound = new Int8Array(TT_SIZE);
    this.history = new Int32Array(V.geo.n * V.geo.n);
    this.killers = new Int32Array(256);
    this.nodes = 0; this.deadline = 0; this.path = new Int32Array(1024); this.pathLen = 0;
  }

  evaluate(s) {
    const V = this.V, r = V.r, b = s.b, val = V.val, n = V.geo.n, pst = V.pst;
    let score = 0;
    for (let c = 0; c < n; c++) {
      const p = b[c];
      if (p === 0 || p === NEUTRAL) continue;
      if (p > 0) score += val[p] + pst[0][p][c];
      else score -= val[-p] + pst[1][-p][c];
    }
    if (V.d.negate) score = -score;
    if (s.hand) {
      const T = V.T;
      for (let t = 1; t <= T; t++) {
        const dv = val[t] + 30;
        score += (s.hand[t] - s.hand[T + 1 + t]) * dv;
      }
    }
    if (r.checks) score += (s.c0 - s.c1) * 320;
    if (r.hill || r.race || r.center !== undefined) score += this.goalScore(s);
    if (r.promoteWins) score += this.pawnRace(s);
    if (r.atomic) score = Math.round(score * 1.2);
    return (s.turn === 0 ? score : -score) + 8;
  }

  goalScore(s) {
    const V = this.V, g = V.geo, r = V.r;
    let score = 0;
    const toHill = k => { if (k < 0) return 0; const dx = Math.max(3 - g.x[k], g.x[k] - 4, 0), dy = Math.max(3 - g.y[k], g.y[k] - 4, 0); return (3 - Math.max(dx, dy)) * 70; };
    if (r.hill) score += toHill(s.k0) - toHill(s.k1);
    if (r.race) {
      const ra = k => (k < 0 ? 0 : g.y[k] * g.y[k] * 22);
      score += ra(s.k0) - ra(s.k1);
    }
    return score;
  }

  pawnRace(s) {
    const V = this.V, g = V.geo, b = s.b;
    let w = 0, bl = 0;
    for (let c = 0; c < g.n; c++) {
      const p = b[c];
      if (p === 0 || p === NEUTRAL || !V.isPawn[Math.abs(p)]) continue;
      if (p > 0) w = Math.max(w, g.y[c]); else bl = Math.max(bl, g.h - 1 - g.y[c]);
    }
    return (w * w - bl * bl) * 12;
  }

  order(s, ms, ttMove, ply) {
    const V = this.V, b = s.b, scores = new Int32Array(ms.length);
    const k1 = this.killers[ply * 2], k2 = this.killers[ply * 2 + 1];
    const stm = s.turn ? -1 : 1, duck = s.phase === 1;
    for (let i = 0; i < ms.length; i++) {
      const m = ms[i], f = m & 255, t = (m >>> 8) & 255, pr = (m >>> 16) & 255;
      let sc = 0;
      if (m === ttMove) sc = 2000000;
      else if (duck) sc = this.duckScore(s, t);
      else {
        const q = b[t];
        if (q !== 0 && q !== NEUTRAL) {
          const a = f < PASS ? Math.abs(b[f]) : 1;
          sc = 1000000 + V.val[Math.abs(q)] * 16 - V.val[a];
        } else if (((m >>> 24) & 15) === F_EP) sc = 1000000;
        else if (pr) sc = 900000 + V.val[pr];
        else if (m === k1) sc = 800000;
        else if (m === k2) sc = 799000;
        else if (f < PASS) sc = this.history[f * V.geo.n + t];
        else sc = 700;
      }
      scores[i] = sc;
    }
    // Insertion sort: lists are short and mostly ordered.
    for (let i = 1; i < ms.length; i++) {
      const m = ms[i], sc = scores[i];
      let j = i - 1;
      while (j >= 0 && scores[j] < sc) { ms[j + 1] = ms[j]; scores[j + 1] = scores[j]; j--; }
      ms[j + 1] = m; scores[j + 1] = sc;
    }
    return stm;
  }

  // The duck goes where it hurts: close to the enemy king, or shielding your own.
  duckScore(s, c) {
    const g = this.V.geo, enemy = s.turn ? s.k0 : s.k1, own = s.turn ? s.k1 : s.k0;
    let sc = 0;
    const dist = (a, b) => Math.max(Math.abs(g.x[a] - g.x[b]), Math.abs(g.y[a] - g.y[b]));
    if (own >= 0 && dist(c, own) <= 2) sc += 60;
    if (enemy >= 0) sc += 20 - dist(c, enemy) * 2;
    return sc;
  }

  store(s, depth, val, bound, move) {
    const i = s.h & TT_MASK;
    if (this.key[i] === s.h2 && this.meta[i] > depth) return;
    this.key[i] = s.h2; this.val[i] = val; this.meta[i] = depth; this.bound[i] = bound; this.move[i] = move;
  }

  terminalScore(s, ply) {
    if (s.end === 3) return 0;
    const winner = s.end - 1;
    return winner === s.turn ? MATE - ply : -MATE + ply;
  }

  negamax(s, depth, alpha, beta, ply) {
    if ((++this.nodes & 1023) === 0 && performance.now() > this.deadline) throw new Timeout();
    const V = this.V;
    if (s.end) return this.terminalScore(s, ply);
    if (ply > 0) {
      const h = s.h;
      for (let i = this.pathLen - 2, seen = 0; i >= 0 && seen < s.half + 2; i--, seen++) if (this.path[i] === h) return 0;
    }
    const checked = inCheck(V, s, s.turn) && !V.r.kingCapture;
    if (checked && ply < 40) depth++;
    if (depth <= 0) return this.quiesce(s, alpha, beta, ply, 0);

    const i = s.h & TT_MASK;
    let ttMove = 0;
    if (this.key[i] === s.h2) {
      ttMove = this.move[i];
      if (this.meta[i] >= depth && ply > 0) {
        const v = this.val[i], bd = this.bound[i];
        if (bd === 0 || (bd === 1 && v >= beta) || (bd === 2 && v <= alpha)) return v;
      }
    }

    // A quick null move, skipped wherever passing a turn does not mean what it means in chess.
    if (depth >= 3 && !checked && ply > 0 && !V.multi && !V.r.duck && !s.hand && !V.r.forcedCapture && !V.r.atomic && !V.r.race && V.d.nullOk !== false && s.phase === 0) {
      const eval0 = this.evaluate(s);
      if (eval0 >= beta) {
        const nul = Object.assign(Object.create(Object.getPrototypeOf(s)), s);
        nul.turn ^= 1; nul.h ^= V.zt; nul.ep = -1;
        this.path[this.pathLen++] = nul.h;
        const v = -this.negamax(nul, depth - 3, -beta, -beta + 1, ply + 1);
        this.pathLen--;
        if (v >= beta) return beta;
      }
    }

    const ms = pseudo(V, s);
    if (s.phase === 1) this.trimDuck(s, ms);
    this.order(s, ms, ttMove, ply);
    let best = -INF, bestMove = 0, legal = 0, bound = 2;
    for (let j = 0; j < ms.length; j++) {
      const m = ms[j], n = apply(V, s, m);
      if (!isLegal(V, s, m, n)) continue;
      legal++;
      this.path[this.pathLen++] = n.h;
      let v;
      const same = n.turn === s.turn;
      const nextDepth = depth - 1;
      if (legal > 1 && depth >= 2 && !same) {
        v = -this.negamax(n, nextDepth, -alpha - 1, -alpha, ply + 1);
        if (v > alpha && v < beta) v = -this.negamax(n, nextDepth, -beta, -alpha, ply + 1);
      } else v = same ? this.negamax(n, nextDepth, alpha, beta, ply + 1) : -this.negamax(n, nextDepth, -beta, -alpha, ply + 1);
      this.pathLen--;
      if (v > best) { best = v; bestMove = m; }
      if (v > alpha) { alpha = v; bound = 0; }
      if (alpha >= beta) {
        bound = 1;
        const quiet = s.b[(m >>> 8) & 255] === 0 && !((m >>> 16) & 255);
        if (quiet && ply < 128) {
          if (this.killers[ply * 2] !== m) { this.killers[ply * 2 + 1] = this.killers[ply * 2]; this.killers[ply * 2] = m; }
          const f = m & 255;
          if (f < PASS) this.history[f * V.geo.n + ((m >>> 8) & 255)] += depth * depth;
        }
        break;
      }
    }
    if (!legal) {
      if (V.multi && s.left < V.d.movesFor(s.turn, s.tno)) {
        const n = apply(V, s, PASS);
        return -this.negamax(n, depth - 1, -beta, -alpha, ply + 1);
      }
      const res = noMovesResult(V, s);
      return res.winner === -1 ? 0 : res.winner === s.turn ? MATE - ply : -MATE + ply;
    }
    this.store(s, depth, best, bound, bestMove);
    return best;
  }

  quiesce(s, alpha, beta, ply, qd) {
    if ((++this.nodes & 1023) === 0 && performance.now() > this.deadline) throw new Timeout();
    const V = this.V;
    if (s.end) return this.terminalScore(s, ply);
    const stand = this.evaluate(s);
    if (qd >= 6 || s.phase === 1 || V.multi) return stand;
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    const ms = pseudo(V, s).filter(m => { const t = (m >>> 8) & 255; return (s.b[t] !== 0 && s.b[t] !== NEUTRAL) || ((m >>> 24) & 15) === F_EP; });
    this.order(s, ms, 0, Math.min(ply, 120));
    let best = stand;
    for (let j = 0; j < ms.length; j++) {
      const m = ms[j], n = apply(V, s, m);
      if (!isLegal(V, s, m, n)) continue;
      const same = n.turn === s.turn;
      const v = same ? this.quiesce(n, alpha, beta, ply + 1, qd + 1) : -this.quiesce(n, -beta, -alpha, ply + 1, qd + 1);
      if (v > best) best = v;
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
    return best;
  }

  trimDuck(s, ms) {
    ms.sort((a, b) => this.duckScore(s, (b >>> 8) & 255) - this.duckScore(s, (a >>> 8) & 255));
    if (ms.length > 14) ms.length = 14;
  }

  // Search a position and pick a move. `history` is the list of past hashes, used to avoid repeating.
  think(s, level, history = [], restrict = null) {
    const V = this.V, lv = LEVELS[Math.max(0, Math.min(level, LEVELS.length - 1))];
    let root = legalMoves(V, s);
    if (restrict) root = root.filter(restrict);
    if (!root.length) return { move: 0, score: 0, depth: 0 };
    if (root.length === 1) return { move: root[0], score: 0, depth: 0 };
    this.nodes = 0;
    this.killers.fill(0);
    this.deadline = performance.now() + lv.ms;
    this.pathLen = 0;
    for (const h of history.slice(-200)) this.path[this.pathLen++] = h;
    const scored = root.map(m => ({ m, v: 0 }));
    // Moves within this margin of the best get an exact score, so the noise compares like with like.
    // Everything below it only gets an upper bound, which is why it must never enter the pool.
    const margin = lv.noise ? lv.noise + 1 : 0;
    let done = 0, bestMove = root[0], bestVal = 0, finished = null;
    try {
      for (let d = 1; d <= lv.depth; d++) {
        let best = -INF, bestM = scored[0].m;
        for (const e of scored) {
          const n = apply(V, s, e.m);
          this.path[this.pathLen++] = n.h;
          const floor = best === -INF ? -INF : best - margin;
          let v;
          if (n.turn === s.turn) v = this.negamax(n, d - 1, floor, INF, 1);
          else v = -this.negamax(n, d - 1, -INF, -floor, 1);
          this.pathLen--;
          e.v = v;
          if (v > best) { best = v; bestM = e.m; }
        }
        scored.sort((a, b) => b.v - a.v);
        finished = scored.map(e => ({ m: e.m, v: e.v }));
        bestMove = bestM; bestVal = best; done = d;
        if (Math.abs(best) > MATE - 200) break;
      }
    } catch (err) {
      if (!(err instanceof Timeout)) throw err;
      this.pathLen = 0;
    }
    let pick = bestMove;
    if (lv.noise && finished) {
      const top = finished[0].v;
      // A forced mate is always taken, whatever the level.
      if (top < MATE - 400) {
        const pool = finished.filter(e => e.v >= top - margin).map(e => ({ m: e.m, v: e.v + Math.random() * lv.noise }));
        pool.sort((a, b) => b.v - a.v);
        if (pool.length) pick = pool[0].m;
      }
    }
    return { move: pick, score: bestVal, depth: done, nodes: this.nodes };
  }

  // For the coach: score every root move at one depth, with no noise. Moves within `margin` of the best
  // get an exact score; the rest only an upper bound (exact: 0). Scores are from the side to move.
  analyse(s, history = [], { ms = 650, depth: maxDepth = 12, margin = 300 } = {}) {
    const V = this.V, root = legalMoves(V, s);
    if (!root.length) return { best: 0, score: 0, depth: 0, lines: [], pv: [] };
    this.nodes = 0;
    this.killers.fill(0);
    this.deadline = performance.now() + ms;
    const past = history.slice(-200);
    const scored = root.map(m => ({ m, v: 0, exact: 1 }));
    let finished = null, done = 0;
    try {
      for (let d = 1; d <= maxDepth; d++) {
        this.pathLen = 0;
        for (const h of past) this.path[this.pathLen++] = h;
        let best = -INF;
        for (const e of scored) {
          const n = apply(V, s, e.m);
          this.path[this.pathLen++] = n.h;
          const floor = best === -INF ? -INF : best - margin;
          const v = n.turn === s.turn ? this.negamax(n, d - 1, floor, INF, 1) : -this.negamax(n, d - 1, -INF, -floor, 1);
          this.pathLen--;
          e.v = v; e.exact = v > floor ? 1 : 0;
          if (v > best) best = v;
        }
        scored.sort((a, b) => b.v - a.v);
        finished = scored.map(e => [e.m, e.v, e.exact]);
        done = d;
        if (root.length === 1 || Math.abs(best) > MATE - 200) break;
      }
    } catch (err) {
      if (!(err instanceof Timeout)) throw err;
    }
    this.pathLen = 0;
    if (!finished) return { best: root[0], score: 0, depth: 0, lines: root.map(m => [m, 0, 0]), pv: [root[0]] };
    return { best: finished[0][0], score: finished[0][1], depth: done, lines: finished, pv: this.pvFrom(s, finished[0][0]), nodes: this.nodes };
  }

  // The expected line, read back out of the transposition table.
  pvFrom(s, first, max = 8) {
    const V = this.V, pv = [first], seen = new Set([s.h]);
    let cur = apply(V, s, first);
    while (pv.length < max && !cur.end && !seen.has(cur.h)) {
      seen.add(cur.h);
      const i = cur.h & TT_MASK;
      if (this.key[i] !== cur.h2 || !this.move[i]) break;
      const m = this.move[i];
      if (!legalMoves(V, cur).includes(m)) break;
      pv.push(m);
      cur = apply(V, cur, m);
    }
    return pv;
  }
}

// A fog-of-war bot only gets to look at what it can see.
export function fogThink(bot, s, level, history) {
  const V = bot.V, col = s.turn;
  const seen = visibleCells(V, s, col);
  const view = Object.assign(Object.create(Object.getPrototypeOf(s)), s);
  view.b = s.b.slice();
  let enemyKing = -1;
  for (let c = 0; c < V.geo.n; c++) {
    if (!seen[c] && view.b[c] !== 0 && (view.b[c] > 0) !== (col === 0)) view.b[c] = 0;
  }
  for (let c = 0; c < V.geo.n; c++) if (view.b[c] && (view.b[c] > 0) !== (col === 0) && V.isRoyal[Math.abs(view.b[c])]) enemyKing = c;
  if (col) view.k0 = enemyKing; else view.k1 = enemyKing;
  const real = new Set(legalMoves(V, s));
  const res = bot.think(view, level, history, m => real.has(m));
  return res.move ? res : { move: [...real][0], score: 0, depth: 0 };
}

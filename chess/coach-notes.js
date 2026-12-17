// What a move did, and why another one was better, worked out from the position and the coach engine's lines.
// Everything here returns facts such as { k: 'takes', p: 'knight', sq: 'e5' }; i18n.js turns them into words.
import { apply, legalMoves, pseudo, attacked, inCheck, moveText, mF, mT, mP, mFl, PASS, F_OO, F_OOO, F_EP, NEUTRAL } from './engine/core.js';

export const MATE = 900000;
export const isMate = v => Math.abs(v) > MATE - 1000;
export const mateIn = v => Math.ceil((MATE - Math.abs(v)) / 2);
// Scores are capped so that throwing away part of a huge lead does not read as a blunder.
export const cp = v => Math.max(-1000, Math.min(1000, v));

export const LABELS = ['best', 'good', 'inaccuracy', 'mistake', 'blunder'];
export const labelFor = loss => (loss <= 10 ? 'best' : loss < 50 ? 'good' : loss < 100 ? 'inaccuracy' : loss < 250 ? 'mistake' : 'blunder');
export const isSlip = label => label === 'inaccuracy' || label === 'mistake' || label === 'blunder';

const key = (V, t) => V.types[t].name.toLowerCase();
const worth = (V, t) => (V.isRoyal[t] ? 100000 : V.val[t]);
const mine = (p, col) => p !== 0 && p !== NEUTRAL && (p > 0) === (col === 0);
const isCastle = m => mFl(m) === F_OO || mFl(m) === F_OOO;

// The same position with `turn` to move: "what if it were their move".
function flip(s, turn) {
  const n = Object.assign(Object.create(Object.getPrototypeOf(s)), s);
  n.turn = turn; n.ep = -1; n.epv = -1; n.cr = 0; n.end = 0; n.phase = 0;
  return n;
}

// Enemy pieces that the piece on `from` attacks.
function targetsOf(V, s, from, col) {
  const n = flip(s, col), out = [], seen = new Set();
  for (const m of pseudo(V, n)) {
    if (mF(m) !== from || isCastle(m)) continue;
    const c = mT(m);
    if (!mine(n.b[c], 1 - col) || seen.has(c)) continue;
    seen.add(c);
    out.push({ c, t: Math.abs(n.b[c]) });
  }
  return out;
}

// Pieces of `col` the other side could win if it were their move: undefended, or attacked by something cheaper.
export function loose(V, s, col) {
  const them = 1 - col, n = s.turn === them ? s : flip(s, them), cheapest = new Map();
  for (const m of legalMoves(V, n)) {
    const f = mF(m), c = mT(m);
    if (f >= PASS || isCastle(m)) continue;
    const p = n.b[c];
    if (!mine(p, col) || V.isRoyal[Math.abs(p)]) continue;
    const by = Math.abs(n.b[f]);
    if (!cheapest.has(c) || worth(V, by) < worth(V, cheapest.get(c))) cheapest.set(c, by);
  }
  const out = [];
  for (const [c, by] of cheapest) {
    const t = Math.abs(n.b[c]), defended = attacked(V, n, c, col);
    const gain = defended ? worth(V, t) - worth(V, by) : worth(V, t);
    if (gain >= 90) out.push({ c, t, by, gain, defended });
  }
  return out.sort((a, b) => b.gain - a.gain);
}

const pawnsOnFile = (V, s, x, col) => {
  let n = 0;
  for (let y = 0; y < V.geo.h; y++) {
    const p = s.b[V.geo.index(x, y)];
    if (p && p !== NEUTRAL && V.isPawn[Math.abs(p)] && (col === undefined || (p > 0) === (col === 0))) n++;
  }
  return n;
};
const heavyOnFile = (V, s, x, col) => {
  for (let y = 0; y < V.geo.h; y++) {
    const p = s.b[V.geo.index(x, y)];
    if (mine(p, col) && (key(V, Math.abs(p)) === 'rook' || key(V, Math.abs(p)) === 'queen')) return true;
  }
  return false;
};
const bishops = (V, s, col) => { let n = 0; for (const p of s.b) if (mine(p, col) && key(V, Math.abs(p)) === 'bishop') n++; return n; };

function playOut(V, s, line, plies) {
  let cur = s;
  for (const m of line.slice(0, plies)) { if (!legalMoves(V, cur).includes(m)) break; cur = apply(V, cur, m); }
  return cur;
}

export const sanLine = (V, s, line, plies = 4) => {
  const out = [];
  let cur = s;
  for (const m of line.slice(0, plies)) {
    if (!legalMoves(V, cur).includes(m)) break;
    out.push(moveText(V, cur, m));
    cur = apply(V, cur, m);
  }
  return out;
};

// What a move does, best things first. `after` is the engine's look at the position after it: { pv, score }
// from the opponent's side, or null. good and bad are lists of facts.
export function moveFacts(V, s, m, after) {
  const col = s.turn, them = 1 - col, g = V.geo, good = [], bad = [];
  const f = mF(m), to = mT(m), fl = mFl(m);
  if (f >= PASS) return { good, bad };
  const n = apply(V, s, m), moverT = Math.abs(s.b[f]), mover = key(V, moverT);
  const check = inCheck(V, n, them);
  if (check && !legalMoves(V, n).length) { good.push({ k: 'mate' }); return { good, bad }; }
  const reply = after?.pv?.[0];
  const capCell = fl === F_EP ? s.epv : to;
  const captured = !isCastle(m) && mine(s.b[capCell], them) ? Math.abs(s.b[capCell]) : 0;

  if (captured) {
    const back = reply !== undefined && mT(reply) === to && mF(reply) < PASS;
    if (back) good.push({ k: 'trades', p: mover, q: key(V, captured) });
    else if (!attacked(V, s, capCell, them)) good.push({ k: 'takesFree', p: key(V, captured), sq: g.name(capCell) });
    else good.push({ k: 'takes', p: key(V, captured), sq: g.name(capCell) });
  }
  if (mP(m)) good.push({ k: 'promotes', p: key(V, mP(m)) });
  if (isCastle(m)) good.push({ k: 'castles' });

  // The moved piece's new targets: a fork if two of them are worth going after.
  const tgt = targetsOf(V, n, to, col);
  const before = isCastle(m) ? [] : targetsOf(V, s, f, col).map(x => x.c);
  const worthIt = tgt.filter(x => V.isRoyal[x.t] || worth(V, x.t) > worth(V, moverT) || !attacked(V, n, x.c, them))
    .sort((a, b) => worth(V, b.t) - worth(V, a.t));
  const directCheck = tgt.some(x => V.isRoyal[x.t]);
  // A fork needs two real targets: a pawn is not worth calling one.
  const forked = worthIt.filter(x => V.isRoyal[x.t] || worth(V, x.t) >= 300);
  if (forked.length >= 2) good.push({ k: 'fork', a: key(V, forked[0].t), b: key(V, forked[1].t) });
  else {
    if (check) good.push({ k: directCheck ? 'check' : 'discovered' });
    const fresh = worthIt.find(x => !V.isRoyal[x.t] && !before.includes(x.c) && x.c !== capCell);
    if (fresh) good.push({ k: 'attacks', p: key(V, fresh.t), sq: g.name(fresh.c), free: !attacked(V, n, fresh.c, them) && worth(V, fresh.t) <= worth(V, moverT) });
  }
  if (forked.length >= 2 && check && !directCheck) good.push({ k: 'discovered' });

  // Pieces that were in danger before the move, and after it.
  const was = loose(V, s, col), now = loose(V, n, col);
  const top = was[0];
  if (top && !captured) {
    if (top.c === f && !now.some(x => x.c === to)) good.push({ k: 'escapes', p: key(V, top.t) });
    else if (top.c !== f && !now.some(x => x.c === top.c)) good.push({ k: 'protects', p: key(V, top.t), sq: g.name(top.c) });
  }
  if (after && isMate(after.score) && after.score > 0) bad.push({ k: 'allowsMate', n: mateIn(after.score) });
  else {
    // Only claim a piece is lost when the engine's reply really takes it.
    const lost = reply !== undefined && now.find(x => x.c === mT(reply));
    if (lost) {
      const already = was.some(x => x.c === lost.c) || (lost.c === to && was.some(x => x.c === f));
      bad.push({ k: already ? 'still' : lost.defended ? 'loses' : 'hangs', p: key(V, lost.t), sq: g.name(lost.c) });
    }
  }

  // Files, and the habits of the opening.
  if (V.isPawn[moverT] && g.x[f] !== undefined) {
    const x = g.x[f];
    if (pawnsOnFile(V, s, x, col) > 0 && pawnsOnFile(V, n, x, col) === 0) {
      const open = pawnsOnFile(V, n, x) === 0, rook = heavyOnFile(V, n, x, col);
      if (open || rook) good.push({ k: 'opens', file: String.fromCharCode(97 + x), rook });
    }
  }
  if (s.ply < 24) {
    if ((mover === 'knight' || mover === 'bishop') && g.rank(f, col) === 0) good.push({ k: 'develops', p: mover });
    if (V.isPawn[moverT] && ['d4', 'e4', 'd5', 'e5'].includes(g.name(to)) && !captured) good.push({ k: 'centre' });
    if (mover === 'queen' && !captured && s.ply < 12) bad.push({ k: 'earlyQueen' });
  }
  const rights = c => (c >> (col * 2)) & 3;
  if (!isCastle(m) && rights(s.cr) && !rights(n.cr) && V.isRoyal[moverT]) bad.push({ k: 'noCastle' });

  if (!good.length) good.push({ k: 'quiet', p: mover, sq: g.name(to) });
  return { good, bad };
}

// The one thing that best explains the engine's move in a position, or null.
export function bestFact(V, s, A) {
  if (isMate(A.score) && A.score > 0) return { k: 'mateIn', n: mateIn(A.score) };
  const bf = moveFacts(V, s, A.best, { pv: A.pv.slice(1), score: -A.score }), facts = bf.good;
  const pick = k => facts.find(x => x.k === k);
  const take = pick('takesFree') || pick('takes');
  const wins = take && !bf.bad.length ? { k: 'wins', p: take.p, sq: take.sq } : null;
  return pick('fork') || wins || pick('escapes') || pick('protects') || pick('attacks') || pick('trades') || take
    || pick('castles') || pick('check') || pick('discovered') || pick('develops') || pick('opens') || pick('centre') || pick('promotes') || null;
}

// Why the engine's move beat the one played. Returns { best, problem }: one fact about the better move,
// and one about what went wrong with the played move (or null).
export function betterFacts(V, s, m, A, B) {
  const col = s.turn;
  const problem = moveFacts(V, s, m, B).bad.find(x => x.k !== 'earlyQueen') || null;
  let best = bestFact(V, s, A);
  const weak = !best || ['castles', 'check', 'discovered', 'develops', 'opens', 'centre', 'promotes'].includes(best.k);
  // The bishop pair: the played line gives a bishop up and the better one keeps both.
  if (weak && bishops(V, s, col) === 2 && bishops(V, playOut(V, s, [m, ...(B?.pv || [])], 4), col) < 2 && bishops(V, playOut(V, s, A.pv, 4), col) === 2) best = { k: 'keepsPair' };
  if (!best && !problem) {
    const line = sanLine(V, s, A.pv, 4);
    if (line.length > 1) best = { k: 'line', line: line.join(' ') };
  }
  return { best, problem };
}

// A hint: which piece, and roughly what it should do, without naming the square.
export function hintFacts(V, s, A) {
  const b = A.best, f = mF(b), t = mT(b), col = s.turn, g = V.geo;
  if (f >= PASS) return null;
  const n = apply(V, s, b);
  let clue;
  if (inCheck(V, n, 1 - col) && !legalMoves(V, n).length) clue = { k: 'mateClue' };
  else if (isCastle(b)) clue = { k: 'castleClue' };
  else if (mine(s.b[t], 1 - col) || mFl(b) === F_EP) clue = { k: 'captureClue' };
  else if (inCheck(V, n, 1 - col)) clue = { k: 'checkClue' };
  else {
    const x = g.x[t];
    clue = { k: 'region', side: x <= 2 ? 'queenside' : x >= 5 ? 'kingside' : 'centre', deep: g.rank(t, col) >= g.h / 2 };
  }
  return { p: key(V, Math.abs(s.b[f])), sq: g.name(f), from: f, clue };
}

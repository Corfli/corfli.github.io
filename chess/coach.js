// Coach mode: a normal game against the computer or yourself, with a rating and a plain explanation after each of
// your moves. It plays exactly like the bot or same-screen modes underneath; everything here is added on top.
// The analysis runs in its own copy of the engine worker, so the bot's thinking and the board are never held up.
import { GameScreen } from './game.js';
import { legalMoves, moveText, mF, mT } from './engine/core.js';
import { colorNames } from './engine/variants.js';
import { labelFor, isSlip, cp, moveFacts, betterFacts, bestFact, hintFacts } from './coach-notes.js';
import { t, coachWords, sayIt, sayYours } from './i18n.js';

export const COACH_GAMES = ['standard'];
const DEEP = { ms: 650, depth: 12, margin: 300 };
const CACHE = new Map(); // position → analysis, kept for the life of the page so repeated openings come back at once
const keyOf = s => s.h + ':' + s.h2;
const GREEN = '#12c26b', RED = '#ff3b1f';
const SUFFIX = { inaccuracy: '?!', mistake: '?', blunder: '??' };
const h = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text !== undefined) el.textContent = text; return el; };

export class CoachScreen extends GameScreen {
  constructor(root, cfg) {
    super(root, { ...cfg, mode: cfg.self ? 'local' : 'bot' });
    this.co = { recs: { ...(cfg.recs || {}) }, synced: 0, waiting: new Map(), pending: new Map(), reqId: 0, hint: { ply: -1, step: 0 }, hintUsed: {} };
    this.coEl = h('div', 'coach');
    this.extra.classList.add('coach-panel');
    this.extra.append(this.coEl);
    this.coSync();
    this.render();
  }

  destroy() { super.destroy(); this.cw?.terminate(); }

  // ---------- the analysis worker

  analyse(ply) {
    const s = this.g.states[ply], k = keyOf(s);
    if (CACHE.has(k)) return Promise.resolve(CACHE.get(k));
    if (this.co.waiting.has(k)) return this.co.waiting.get(k);
    if (!this.cw) {
      this.cw = new Worker(new URL('./engine/worker.js', import.meta.url), { type: 'module' });
      this.cw.onmessage = e => { const fn = this.co.pending.get(e.data.id); this.co.pending.delete(e.data.id); fn?.(e.data); };
    }
    const p = new Promise(res => {
      const id = ++this.co.reqId;
      this.co.pending.set(id, r => {
        this.co.waiting.delete(k);
        if (r.depth) { CACHE.set(k, r); if (CACHE.size > 3000) CACHE.delete(CACHE.keys().next().value); }
        res(r);
      });
      this.cw.postMessage({ id, kind: 'analyse', variant: this.variant, seed: this.seed, moves: this.g.moves.slice(0, ply), ...DEEP });
    });
    this.co.waiting.set(k, p);
    return p;
  }

  // ---------- keeping up with the game

  isUserMove(i) { return this.mode === 'local' || this.g.states[i].turn === this.you; }
  userTurn() { return this.mode === 'local' || this.g.pos.turn === this.you; }

  afterChange(jump) {
    super.afterChange(jump);
    if (this.co) this.coSync();
  }

  coSync() {
    const n = this.g.moves.length;
    for (let i = this.co.synced; i < n; i++) if (this.isUserMove(i) && (!this.co.recs[i] || this.co.recs[i].pending)) this.rate(i);
    this.co.synced = n;
    // Start on the position now, so a hint or the next rating is ready sooner.
    if (!this.result() && this.userTurn()) this.analyse(n);
    if (this.co.hint.ply !== n) this.co.hint = { ply: n, step: 0 };
    this.renderCoach();
  }

  async rate(i) {
    const rec = { ply: i, m: this.g.moves[i], san: this.texts[i]?.text || '', pending: true };
    this.co.recs[i] = rec;
    const s = this.g.states[i], next = this.g.states[i + 1];
    const A = await this.analyse(i);
    const B = next.end || !legalMoves(this.V, next).length ? null : await this.analyse(i + 1);
    if (this.destroyed || this.co.recs[i] !== rec) return;
    Object.assign(rec, this.judge(s, rec.m, A, B), { pending: false, hint: this.co.hintUsed[i] || 0 });
    this.renderMoves();
    this.renderCoach();
    this.cfg.onChange?.(this);
  }

  judge(s, m, A, B) {
    const V = this.V, W = coachWords(), extra = { side: t(colorNames(this.variant)[1 - s.turn]) };
    if (!A.depth) return { label: null };
    if (A.lines.length <= 1) return { label: 'best', loss: 0, what: W.onlyMove };
    const line = A.lines.find(l => l[0] === m), fromB = B && B.depth ? -B.score : null;
    let played = line ? line[1] : fromB ?? 0;
    // A move outside the margin only has an upper bound; the look from the other side fills in the rest.
    if (line && !line[2] && fromB !== null) played = Math.min(fromB, line[1]);
    const loss = m === A.best ? 0 : Math.max(0, cp(A.score) - cp(played));
    let label = labelFor(loss), still = false;
    if ((label === 'mistake' || label === 'blunder') && cp(played) >= 500) { label = 'inaccuracy'; still = true; }
    const after = B ? { pv: B.pv, score: B.score } : null;
    const mf = moveFacts(V, s, m, after);
    const what = [sayIt(mf.good, extra), sayIt(mf.bad.slice(0, 1), extra)].filter(Boolean).join(' ');
    const out = { label, loss: Math.round(loss), what, best: A.best };
    if (isSlip(label)) {
      const bf = betterFacts(V, s, m, A, after);
      out.better = W.better(moveText(V, s, A.best));
      out.whyBest = bf.best ? sayIt([bf.best], extra) : '';
      out.whyProblem = sayYours(bf.problem, extra);
      // On the card the problem is already in "what it did"; the summary has no such line, so it keeps it.
      out.repeat = !!bf.problem && mf.bad[0]?.k === bf.problem.k && mf.bad[0]?.sq === bf.problem.sq;
      if (still) out.whyBest = [out.whyBest, W.stillWinning].filter(Boolean).join(' ');
    }
    return out;
  }

  // ---------- hints

  async hintPress() {
    const ply = this.g.moves.length, st = this.co.hint;
    if (st.ply !== ply || st.busy || st.step >= 2) return;
    st.busy = true;
    if (!st.f) { st.text = t('Thinking…'); this.renderCoach(); }
    const A = await this.analyse(ply);
    st.busy = false;
    if (this.destroyed || this.co.hint !== st || this.g.moves.length !== ply) return;
    const s = this.g.pos, f = hintFacts(this.V, s, A);
    if (!f) { st.text = ''; this.renderCoach(); return; }
    st.step++; st.f = f; st.best = A.best;
    this.co.hintUsed[ply] = st.step;
    const them = t(colorNames(this.variant)[1 - s.turn]);
    if (st.step === 1) st.text = coachWords().hint(f, them);
    else st.text = [moveText(this.V, s, A.best) + '.', sayIt([bestFact(this.V, s, A)], { side: them })].filter(Boolean).join(' ');
    this.render();
  }

  // ---------- drawing

  model() {
    const m = super.model();
    if (!this.co) return m;
    const rec = this.latest ? null : this.co.recs[this.at];
    if (rec && !rec.pending && isSlip(rec.label)) {
      m.arrows = [{ f: mF(rec.m), t: mT(rec.m), weight: 0.3, color: RED }, { f: mF(rec.best), t: mT(rec.best), weight: 0.85, color: GREEN }];
    } else if (this.latest && this.co.hint.ply === this.g.moves.length && this.co.hint.f) {
      const st = this.co.hint;
      if (st.step >= 2) m.arrows = [{ f: mF(st.best), t: mT(st.best), weight: 0.85, color: GREEN }];
      else m.hint = [st.f.from];
    }
    return m;
  }

  render() { super.render(); this.renderCoach(); }

  renderMoves() {
    super.renderMoves();
    if (!this.co) return;
    const W = coachWords();
    this.movesBox.querySelectorAll('.mv').forEach((b, i) => {
      const r = this.co.recs[i];
      if (!r || r.pending || !r.label) return;
      b.classList.add('q-' + r.label);
      if (SUFFIX[r.label]) b.append(h('span', 'q-s', SUFFIX[r.label]));
      b.title = W.label[r.label];
    });
  }

  moveNo(ply) { const n = Math.floor(ply / 2) + 1; return this.g.states[ply].turn ? `${n}…` : `${n}.`; }

  head(rec) {
    const W = coachWords(), row = h('span', 'co-head');
    const mv = h('span', 'co-mv', `${this.moveNo(rec.ply)} ${rec.san}`);
    mv.dir = 'ltr';
    row.append(mv);
    if (rec.pending) { row.append(h('span', 'co-wait', t('Checking…'))); return row; }
    if (!rec.label) { row.append(h('span', 'co-wait', t('Could not check this move.'))); return row; }
    const loss = h('span', 'co-loss', rec.loss ? `−${rec.loss}` : '0');
    loss.title = t('Centipawns lost. 100 is about one pawn.');
    loss.dir = 'ltr';
    row.append(h('span', 'co-tag t-' + rec.label, W.label[rec.label]), loss);
    return row;
  }

  renderCoach() {
    if (!this.co) return;
    if (this.result()) { this.renderSummary(); return; }
    const viewing = this.latest ? null : this.co.recs[this.at];
    const rec = viewing || this.lastRec();
    const kids = [];
    if (!rec) kids.push(h('p', 'co-note', this.mode === 'local' ? t('Play both sides. Each move gets a rating, from best to blunder.') : t('Make a move. Each one gets a rating, from best to blunder.')));
    else {
      const card = h('div', 'co-card');
      card.append(this.head(rec));
      if (!rec.pending && rec.what) card.append(h('p', 'co-what', rec.what));
      if (!rec.pending && isSlip(rec.label)) {
        card.append(h('p', 'co-why', [rec.better, rec.whyBest, rec.repeat ? '' : rec.whyProblem].filter(Boolean).join(' ')));
        const see = h('button', 'link co-see', viewing ? t('Back to the game') : t('Show it on the board'));
        see.type = 'button';
        see.onclick = () => this.go(viewing ? this.g.moves.length : rec.ply);
        card.append(see);
      }
      kids.push(card);
    }
    if (!viewing) kids.push(this.hintRow());
    this.coEl.replaceChildren(...kids);
  }

  lastRec() {
    let last = null;
    for (const r of Object.values(this.co.recs)) if (!last || r.ply > last.ply) last = r;
    return last;
  }

  hintRow() {
    const st = this.co.hint, row = h('div', 'co-hint');
    const b = h('button', 'tool co-hint-b', st.step === 1 ? t('Show the move') : t('Hint'));
    b.type = 'button';
    b.disabled = !(this.latest && this.canMove()) || st.step >= 2;
    b.onclick = () => this.hintPress();
    row.append(b);
    if (st.text && st.ply === this.g.moves.length) row.append(h('p', 'co-hint-t', st.text));
    return row;
  }

  renderSummary() {
    const W = coachWords(), recs = Object.values(this.co.recs);
    const done = recs.filter(r => !r.pending && r.label), waiting = recs.length - done.length;
    const counts = {};
    for (const r of done) counts[r.label] = (counts[r.label] || 0) + 1;
    const avg = done.length ? Math.round(done.reduce((a, r) => a + r.loss, 0) / done.length) : 0;
    const worst = done.filter(r => isSlip(r.label)).sort((a, b) => b.loss - a.loss).slice(0, 3);
    const box = h('div', 'co-sum');
    box.append(h('p', 'co-sum-h', t('How you played')));
    if (done.length) {
      box.append(h('p', 'co-counts', W.counts(counts)));
      const a = h('p', 'co-note', t('Average loss per move: {n}.', { n: avg }));
      a.title = t('Centipawns lost. 100 is about one pawn.');
      box.append(a);
    }
    if (waiting) box.append(h('p', 'co-note', t('Checking {n} more moves', { n: waiting })));
    else if (!done.length) box.append(h('p', 'co-note', t('There were no moves of yours to look at.')));
    if (worst.length) {
      box.append(h('p', 'co-sum-h', t('Your biggest mistakes')));
      const list = h('ol', 'co-list');
      for (const r of worst) {
        const li = h('li'), b = h('button', 'co-item' + (this.at === r.ply ? ' on' : ''));
        b.type = 'button';
        b.append(this.head(r), h('span', 'co-item-why', [r.better, r.whyBest, r.whyProblem].filter(Boolean).join(' ')));
        b.onclick = () => this.go(r.ply);
        li.append(b);
        list.append(li);
      }
      box.append(list, h('p', 'co-note', t('Pick one to see the position. Your move is the red arrow and the better one is green. The arrow keys step on from there.')));
    } else if (done.length && !waiting) box.append(h('p', 'co-note', t('No mistakes worth showing. Well played.')));
    this.coEl.replaceChildren(box);
  }

  // What gets saved so a refresh keeps the coach's notes.
  savedRecs() {
    const out = {};
    for (const [k, r] of Object.entries(this.co?.recs || {})) if (!r.pending) out[k] = r;
    return out;
  }
}

// One controller for every way of playing: against the computer, on one screen, online, watching, and the crowd game.
import { Game, apply, inCheck, legalMoves, moveText, visibleCells, mF, mT, mP, mFl, DROP, PASS, F_OO, F_OOO, F_DUCK, NEUTRAL } from './engine/core.js';
import { getVariant, byId, colorNames } from './engine/variants.js';
import { LEVELS } from './engine/bot.js';
import { Board2D, spriteUrl } from './board2d.js';
import { Board3D } from './board3d.js';
import { THEMES, artFor, PIECE_SETS, pieceSet, setPieceSet, usesPieceSets } from './art.js';
import { net, prefs, joinUrl } from './net.js';
import { sound } from './sound.js';
import { openGuide } from './guide.js';
import { t, pieceName } from './i18n.js';

const WHY = {
  checkmate: 'by checkmate', stalemate: 'Stalemate', 'stalemate-loss': 'with no moves left to the loser', 'no-moves-win': 'with no moves left', king: 'by capturing the king',
  explosion: 'by explosion', hill: 'by reaching the hill', checks: 'with the third check', race: 'in the race', 'race-tie': 'Both kings arrived', extinct: 'by extinction',
  wiped: 'by capturing everything', bare: 'by baring the king', 'bare-both': 'Both kings bare', promoted: 'by reaching the far side', center: 'by leaving the centre', material: 'Not enough pieces to mate',
  fifty: 'Fifty moves without progress', repetition: 'The position repeated', passes: 'Both sides passed', resign: 'by resignation', timeout: 'on time', abandon: 'because the opponent left', agreed: 'By agreement', aborted: 'Game aborted',
};

export function resultText(variant, r) {
  if (!r) return '';
  if (r.why === 'aborted') return t('Game aborted');
  const how = WHY[r.why] ? t(WHY[r.why]) : '';
  if (r.winner === -1) return `${t('Draw.')} ${how}`.trim();
  return t('{side} wins {how}', { side: t(colorNames(variant)[r.winner]), how }).trim();
}

const fmtClock = ms => {
  if (ms === null || ms === undefined) return '';
  const s = Math.max(0, ms) / 1000;
  if (s < 20) return s.toFixed(1).padStart(4, '0');
  const m = Math.floor(s / 60), r = Math.ceil(s - m * 60);
  if (r === 60) return `${m + 1}:00`;
  return `${m}:${String(r).padStart(2, '0')}`;
};

const h = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text !== undefined) el.textContent = text; return el; };

export class GameScreen {
  constructor(root, cfg) {
    this.root = root; this.cfg = cfg; this.mode = cfg.mode;
    window.__screen = this; // handy in the console, and what the browser tests drive
    this.variant = cfg.variant; this.V = getVariant(cfg.variant); this.d = byId(cfg.variant);
    this.seed = cfg.seed || 0;
    this.g = new Game(this.V, this.seed);
    this.texts = []; this.at = 0;
    this.you = cfg.you ?? null;
    this.sel = -1; this.dropType = 0; this.promo = null;
    this.flip = this.you === 1;
    this.theme = prefs.get('theme', 'blue');
    this.view3d = this.d.board === 'cube' ? prefs.get('cube3d', '1') === '1' : prefs.get('view3d', '0') === '1';
    this.clock = null; this.ticking = false; this.clockAt = 0;
    this.seats = cfg.seats || [null, null];
    this.offs = [];
    this.buildDom();
    this.mountBoard();
    if (cfg.moves) for (const m of cfg.moves) this.push(m, true);
    this.at = this.g.moves.length;
    this.afterChange(true);
    this.timer = setInterval(() => this.tick(), 200);
    this.keys = e => this.onKey(e);
    window.addEventListener('keydown', this.keys);
    if (this.mode === 'bot' || this.d.handBrain) this.maybeBot();
  }

  destroy() {
    this.destroyed = true;
    clearInterval(this.timer);
    window.removeEventListener('keydown', this.keys);
    this.worker?.terminate();
    this.board?.destroy();
    for (const off of this.offs) off();
  }

  // ---------- layout

  buildDom() {
    const r = this.root;
    r.className = 'play fam-' + this.d.family;
    this.stage = h('div', 'stage');
    this.stageInner = h('div', 'stage-in');
    this.stage.append(this.stageInner);
    this.topRow = this.playerRow(); this.botRow = this.playerRow();
    this.status = h('div', 'status');
    this.statusLine = h('p', 'status-line'); this.statusActs = h('div', 'status-acts');
    this.status.append(this.statusLine, this.statusActs);
    this.extra = h('div', 'extra');
    this.movesBox = h('div', 'moves'); this.movesBox.setAttribute('aria-label', t('Moves'));
    this.controls = this.buildControls();
    this.rulesBox = h('button', 'how-btn', t('How to play'));
    this.rulesBox.type = 'button';
    this.rulesBox.onclick = () => openGuide(this.variant, { backLabel: t('Back to the game') });
    r.append(this.stage, this.topRow.el, this.status, this.extra, this.movesBox, this.controls, this.rulesBox, this.botRow.el);
  }

  playerRow() {
    const el = h('div', 'player');
    const who = h('div', 'who'), name = h('span', 'name'), sub = h('span', 'sub');
    who.append(name, sub);
    const hand = h('div', 'hand'), clock = h('div', 'clock');
    el.append(who, hand, clock);
    return { el, name, sub, hand, clock };
  }

  buildControls() {
    const c = h('div', 'ctl');
    const btn = (label, title, fn, cls = '') => { const b = h('button', 'tool ' + cls, label); b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); b.onclick = fn; c.append(b); return b; };
    const nav = [btn('‹‹', t('First position'), () => this.go(0)), btn('‹', t('Previous move'), () => this.go(this.at - 1)), btn('›', t('Next move'), () => this.go(this.at + 1)), btn('››', t('Latest position'), () => this.go(this.g.moves.length))];
    for (const b of nav) b.dir = 'ltr';
    btn(t('Flip'), t('Flip the board'), () => { this.flip = !this.flip; this.board.setFlip(this.flip); this.renderPlayers(); });
    this.toggle3d = btn(this.view3d ? '2D' : '3D', t('Switch between flat and 3D'), () => this.switchView());
    const sel = h('select', 'tool theme'); sel.setAttribute('aria-label', t('Board colours'));
    for (const [k, th] of Object.entries(THEMES)) { const o = h('option', null, t(th.name)); o.value = k; sel.append(o); }
    sel.value = this.theme;
    sel.onchange = () => { this.theme = sel.value; prefs.set('theme', sel.value); this.board.setTheme(sel.value); };
    c.append(sel);
    // Other looks for the standard pieces. The 3D board keeps its own models.
    if (usesPieceSets(this.V)) {
      const ps = h('select', 'tool pieces'); ps.setAttribute('aria-label', t('Pieces'));
      for (const [k, name] of Object.entries(PIECE_SETS)) { const o = h('option', null, t(name)); o.value = k; ps.append(o); }
      ps.value = pieceSet();
      ps.onchange = async () => { const k = ps.value; await setPieceSet(k); if (ps.value !== k) return; ps.value = pieceSet(); prefs.set('pieces', k); this.board.refreshPieces?.(); this.renderPlayers(); };
      c.append(ps);
    }
    this.soundBtn = btn(sound.on ? t('Sound on') : t('Sound off'), t('Toggle sound'), () => { sound.toggle(); this.soundBtn.textContent = sound.on ? t('Sound on') : t('Sound off'); });
    return c;
  }

  mountBoard() {
    this.board?.destroy();
    const common = { flip: this.flip, theme: this.theme, onCell: (c, how) => this.cellInput(c, how) };
    if (this.view3d) {
      const b = new Board3D(this.stageInner, this.V, common);
      if (b.failed) { b.destroy?.(); this.view3d = false; this.toggle3d.textContent = '3D'; this.toggle3d.disabled = true; this.mountBoard(); return; }
      this.board = b;
    } else {
      this.board = new Board2D(this.stageInner, this.V, { ...common, onDrop: (f, t) => this.dropInput(f, t), canDrag: c => this.canDrag(c) });
      this.stage.style.setProperty('--ar', this.board.lay.W / this.board.lay.H);
    }
    if (this.promo) this.showPromo();
    this.stage.classList.toggle('is-3d', this.view3d);
  }

  switchView() {
    this.view3d = !this.view3d;
    prefs.set(this.d.board === 'cube' ? 'cube3d' : 'view3d', this.view3d ? '1' : '0');
    this.toggle3d.textContent = this.view3d ? '2D' : '3D';
    this.mountBoard();
    this.render();
  }

  // ---------- state

  get viewing() { return this.g.states[this.at]; }
  get latest() { return this.at === this.g.moves.length; }

  push(m, quiet = false) {
    const prev = this.g.pos;
    const text = moveText(this.V, prev, m);
    if (!this.g.play(m)) return false;
    this.texts.push({ text, side: prev.turn, duck: mFl(m) === F_DUCK });
    if (!quiet) {
      const cap = (mF(m) < PASS && (prev.b[mT(m)] !== 0 && mFl(m) !== F_DUCK));
      sound.play(this.g.result ? 'end' : text.endsWith('+') ? 'check' : cap ? 'capture' : 'move');
    }
    return true;
  }

  canMove() {
    if (!this.latest) return false;
    if (this.fog) return this.fog.turn === this.you && !this.result();
    if (this.result()) return false;
    const turn = this.g.pos.turn;
    if (this.mode === 'local') return true;
    if (this.mode === 'crowd') return this.crowd && !this.crowd.thinking && !this.crowd.result && turn === this.crowd.side && this.crowd.mine === null;
    if (this.mode === 'bot') return turn === this.you && !this.thinking;
    if (this.mode === 'online') return turn === this.you && !this.waitingForSeat;
    return false;
  }

  result() { return this.serverResult || this.g.result; }

  legalNow() {
    if (this.fog) return this.fog.legal;
    let ms = this.g.legal();
    if (this.brainType) {
      const pos = this.g.pos, t = this.brainType;
      ms = ms.filter(m => mF(m) < PASS && Math.abs(pos.b[mF(m)]) === t);
    }
    return ms;
  }

  boardNow() { return this.fog ? this.fog.b : this.displayBoard(this.viewing); }

  displayBoard(s) {
    if (!this.d.hidden || this.result() || this.mode === 'watch') return s.b;
    const col = this.mode === 'local' ? this.g.pos.turn : this.you;
    const seen = visibleCells(this.V, s, col);
    this.fogMask = seen;
    return Array.from(s.b, (v, c) => (seen[c] ? v : 0));
  }

  targetsFor(f) {
    if (f < 0) return [];
    const out = new Set();
    for (const m of this.legalNow()) {
      if (mF(m) !== f) continue;
      out.add(mT(m));
      const fl = mFl(m);
      if ((fl === F_OO || fl === F_OOO) && !this.fog) out.add(this.g.pos.rk[this.g.pos.turn * 2 + (fl === F_OOO ? 1 : 0)]);
    }
    return [...out];
  }

  model() {
    const s = this.viewing, V = this.V, b = this.boardNow(), showFog = this.d.hidden && !this.result() && this.mode !== 'watch';
    let last = null;
    if (!this.fog && this.at > 0) {
      const m = this.g.moves[this.at - 1], f = mF(m), t = mT(m);
      if (f < PASS) last = [f, t];
      else if (f === DROP) last = [t];
      if (this.at > 1 && mFl(m) === F_DUCK) { const prev = this.g.moves[this.at - 2]; if (mF(prev) < PASS) last = [mF(prev), mT(prev)]; }
    }
    let check = -1;
    if (!this.fog && !V.r.kingCapture && inCheck(V, s, s.turn)) check = s.turn ? s.k1 : s.k0;
    let targets = null;
    if (this.latest && this.canMove()) {
      if (s.phase === 1 && !this.fog) targets = this.legalNow().map(mT);
      else if (this.dropType) targets = this.legalNow().filter(m => mF(m) === DROP && mP(m) === this.dropType && mFl(m) !== F_DUCK).map(mT);
      else targets = this.targetsFor(this.sel);
    }
    return {
      b, last, check, sel: this.sel, targets,
      fog: showFog ? (this.fog ? this.fog.seen : this.fogMask) : null,
      arrows: this.mode === 'crowd' ? this.voteArrows() : null,
    };
  }

  voteArrows() {
    const c = this.crowd;
    if (!c || !this.latest) return null;
    const entries = Object.entries(c.tally || {}), most = Math.max(1, ...entries.map(e => e[1]));
    const arrows = [];
    for (const [ms, n] of entries) {
      const m = +ms;
      if (mF(m) >= PASS) continue;
      arrows.push({ f: mF(m), t: mT(m), weight: n / most, color: +ms === c.mine ? '#12c26b' : '#ff3b1f' });
    }
    return arrows;
  }

  render() { this.board.render(this.model()); this.renderPlayers(); this.renderStatus(); this.renderMoves(); }

  afterChange(jump) {
    if (jump) this.at = this.g.moves.length;
    this.sel = -1; this.dropType = 0;
    this.render();
    this.cfg.onChange?.(this);
  }

  // ---------- input

  canDrag(c) {
    if (!this.canMove() || this.dropType || this.viewing.phase === 1) return false;
    return this.targetsFor(c).length > 0;
  }

  dropInput(f, t) { this.sel = f; this.tryMove(f, t); this.render(); }

  cellInput(c) {
    if (!this.latest) { this.go(this.g.moves.length); return; }
    if (!this.canMove()) return;
    const s = this.g.pos;
    if (s.phase === 1 && !this.fog) {
      const m = this.legalNow().find(x => mT(x) === c);
      if (m !== undefined) this.commit(m);
      return;
    }
    if (this.dropType) {
      const m = this.legalNow().find(x => mF(x) === DROP && mP(x) === this.dropType && mT(x) === c);
      if (m !== undefined) { this.commit(m); return; }
      this.dropType = 0;
    }
    if (this.sel >= 0) {
      if (c === this.sel) { this.sel = -1; this.render(); return; }
      if (this.tryMove(this.sel, c)) return;
    }
    this.sel = this.targetsFor(c).length ? c : -1;
    this.render();
  }

  tryMove(f, t) {
    const pos = this.g.pos, ms = this.legalNow().filter(m => {
      if (mF(m) !== f) return false;
      if (mT(m) === t) return true;
      const fl = mFl(m);
      return (fl === F_OO || fl === F_OOO) && !this.fog && pos.rk[pos.turn * 2 + (fl === F_OOO ? 1 : 0)] === t;
    });
    if (!ms.length) return false;
    if (ms.length > 1) { this.promo = { moves: ms, cell: t }; this.showPromo(); return true; }
    this.commit(ms[0]);
    return true;
  }

  showPromo() {
    this.closePromo();
    const box = h('div', 'promo'), col = this.fog ? this.fog.turn : this.g.pos.turn, turnSign = col ? -1 : 1;
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', t('Choose a promotion'));
    box.append(h('p', 'promo-t', t('Promote to')));
    const row = h('div', 'promo-row');
    for (const m of this.promo.moves) {
      const p = mP(m), f = mF(m);
      const type = p || Math.abs((this.fog ? this.fog.b : this.g.pos.b)[f]);
      const b = h('button', 'promo-b');
      b.type = 'button';
      const name = pieceName(this.V.types[type].name, this.variant) + (p ? '' : ' ' + t('(stay as it is)'));
      b.title = name; b.setAttribute('aria-label', name);
      const img = document.createElement('img');
      img.src = spriteUrl(artFor(this.V, turnSign * type), col); img.alt = '';
      b.append(img);
      b.onclick = () => { const mv = m; this.closePromo(); this.promo = null; this.commit(mv); };
      row.append(b);
    }
    const cancel = h('button', 'link', t('Cancel')); cancel.type = 'button';
    cancel.onclick = () => { this.closePromo(); this.promo = null; this.sel = -1; this.render(); };
    box.append(row, cancel);
    this.promoEl = box;
    this.stage.append(box);
    row.querySelector('button')?.focus();
  }
  closePromo() { this.promoEl?.remove(); this.promoEl = null; }

  commit(m) {
    this.sel = -1; this.dropType = 0;
    if (this.mode === 'crowd') { net.send({ t: 'crowdVote', m }); this.crowd.mine = m; this.crowd.tally[m] = (this.crowd.tally[m] || 0) + 1; sound.play('move'); this.render(); return; }
    if (this.mode === 'online' && this.fog) { this.fog.legal = []; net.send({ t: 'move', id: this.cfg.id, m }); sound.play('move'); this.render(); return; }
    const turnBefore = this.g.pos.turn;
    if (!this.push(m)) return;
    if (this.mode === 'online') net.send({ t: 'move', id: this.cfg.id, m });
    if (this.mode === 'local' && this.localClock) this.localClockStep(turnBefore);
    this.brainType = 0; this.brainName = '';
    this.afterChange(true);
    this.maybeBot();
  }

  onKey(e) {
    if (e.target.matches('input,select,textarea')) return;
    if (e.key === 'ArrowLeft') this.go(this.at - 1);
    else if (e.key === 'ArrowRight') this.go(this.at + 1);
    else if (e.key === 'ArrowUp') this.go(0);
    else if (e.key === 'ArrowDown') this.go(this.g.moves.length);
    else if (e.key === 'f') { this.flip = !this.flip; this.board.setFlip(this.flip); this.renderPlayers(); }
    else return;
    e.preventDefault();
  }

  go(i) {
    const n = Math.max(0, Math.min(i, this.g.moves.length));
    if (n === this.at) return;
    this.at = n; this.sel = -1; this.dropType = 0;
    this.render();
    this.movesBox.querySelector('.cur')?.scrollIntoView({ block: 'nearest' });
  }

  // ---------- the computer

  bot() {
    if (!this.worker) {
      this.worker = new Worker(new URL('./engine/worker.js', import.meta.url), { type: 'module' });
      this.pending = new Map();
      this.worker.onmessage = e => { const fn = this.pending.get(e.data.id); this.pending.delete(e.data.id); fn?.(e.data); };
      this.reqId = 0;
    }
    return this.worker;
  }

  ask(level) {
    return new Promise(res => {
      const id = ++this.reqId || (this.reqId = 1);
      this.bot();
      this.pending.set(id, res);
      this.worker.postMessage({ id, variant: this.variant, seed: this.seed, moves: this.g.moves, level });
    });
  }

  async maybeBot() {
    if (this.result()) return;
    const turn = this.g.pos.turn;
    const humanTurn = this.mode === 'local' || (this.mode === 'bot' && turn === this.you);
    if (this.d.handBrain) {
      if (humanTurn && (this.mode === 'bot' || this.mode === 'local')) {
        if (this.brainType) return;
        this.thinking = this.mode === 'bot' ? false : false;
        this.brainName = t('thinking…'); this.render();
        const asked = this.g.moves.length, r = await this.ask(this.cfg.brainLevel ?? 3);
        if (asked !== this.g.moves.length) return;
        const f = mF(r.move);
        this.brainType = f < PASS ? Math.abs(this.g.pos.b[f]) : 0;
        this.brainName = this.brainType ? pieceName(this.V.types[this.brainType].name, this.variant) : '';
        this.render();
        return;
      }
    }
    if (this.mode !== 'bot' || turn === this.you) return;
    this.thinking = true; this.render();
    const asked = this.g.moves.length, t0 = performance.now();
    const r = await this.ask(this.cfg.level);
    if (asked !== this.g.moves.length || !r.move && r.move !== 0) { this.thinking = false; return; }
    const wait = 420 - (performance.now() - t0);
    if (wait > 0) await new Promise(res => setTimeout(res, wait));
    this.thinking = false;
    if (this.destroyed || asked !== this.g.moves.length) return;
    this.push(r.move);
    this.afterChange(true);
    this.maybeBot();
  }

  // ---------- clocks

  tick() {
    if (!this.clock) return;
    const live = this.liveClock();
    const [top, bot] = this.flip ? [0, 1] : [1, 0];
    this.setClock(this.topRow, live[top], top);
    this.setClock(this.botRow, live[bot], bot);
    if (this.mode === 'local' && this.localClock && !this.result() && live[this.g.pos.turn] <= 0) {
      this.serverResult = { winner: 1 - this.g.pos.turn, why: 'timeout' };
      this.ticking = false;
      sound.play('end');
      this.afterChange(false);
    }
  }

  liveClock() {
    const c = this.clock.slice();
    if (this.ticking && !this.result()) {
      const turn = this.fog ? this.fog.turn : this.g.pos.turn;
      c[turn] = Math.max(0, c[turn] - (Date.now() - this.clockAt));
    }
    return c;
  }

  setClock(row, ms, col) {
    row.clock.textContent = fmtClock(ms);
    const turn = this.fog ? this.fog.turn : this.g.pos.turn;
    row.clock.classList.toggle('on', this.ticking && !this.result() && turn === col);
    row.clock.classList.toggle('low', ms < 20000);
  }

  setClocks(clock, ticking) {
    this.clock = clock; this.ticking = ticking; this.clockAt = Date.now();
    this.topRow.clock.hidden = this.botRow.clock.hidden = !clock;
    if (clock) this.tick();
  }

  startLocalClock(base, inc) {
    this.localClock = { inc };
    this.setClocks([base, base], false);
    this.localPlies = 0;
  }
  localClockStep(col) {
    const live = this.liveClock();
    if (this.g.pos.turn !== col) {
      live[col] += this.ticking ? this.localClock.inc : 0;
      this.localPlies++;
      this.setClocks(live, this.localPlies >= 2);
    }
  }

  // ---------- side panel

  renderPlayers() {
    const [topCol, botCol] = this.flip ? [0, 1] : [1, 0];
    this.fillPlayer(this.topRow, topCol);
    this.fillPlayer(this.botRow, botCol);
    this.tick();
  }

  seatLabel(col) {
    const names = colorNames(this.variant);
    const sideName = t(names[col]);
    if (this.mode === 'bot') return col === this.you ? { name: this.cfg.myName || t('You'), sub: sideName } : { name: t('{level} bot', { level: t(LEVELS[this.cfg.level].name) }), sub: sideName };
    if (this.mode === 'crowd' && this.crowd) return col === this.crowd.side ? { name: t('The crowd'), sub: t('{side}, {n} here now', { side: sideName, n: this.crowd.watching }) } : { name: t('The computer'), sub: sideName };
    const seat = this.seats[col];
    if (seat) return { name: seat.name, sub: `${sideName}${seat.rating ? ', ' + seat.rating : ''}${seat.online === false ? ', ' + t('disconnected') : ''}` };
    if (this.mode === 'local') return { name: sideName, sub: '' };
    return { name: t('Waiting…'), sub: sideName };
  }

  fillPlayer(row, col) {
    const { name, sub } = this.seatLabel(col);
    row.name.textContent = name;
    row.sub.textContent = sub + (this.ratingDelta ? ` (${this.ratingDelta[col] >= 0 ? '+' : ''}${this.ratingDelta[col]})` : '');
    const s = this.viewing, turn = this.fog ? this.fog.turn : s.turn;
    row.el.classList.toggle('to-move', !this.result() && this.latest && turn === col);
    this.fillHand(row, col, s);
    if (this.V.r.checks) { row.sub.textContent = sub + ' · ' + t('{a}/{b} checks', { a: col ? s.c1 : s.c0, b: this.V.r.checks }); }
  }

  fillHand(row, col, s) {
    const tr = t;
    if (!s.hand) { row.hand.replaceChildren(); return; }
    const T = this.V.T, sign = col ? -1 : 1, frag = document.createDocumentFragment();
    const mine = this.canMove() && (this.mode === 'local' ? s.turn === col : this.you === col);
    for (let t = 1; t <= T; t++) {
      const n = s.hand[col * (T + 1) + t];
      if (n <= 0) continue;
      const b = h('button', 'hand-b' + (this.dropType === t && mine ? ' on' : ''));
      b.type = 'button';
      const name = pieceName(this.V.types[t].name, this.variant);
      b.title = tr('{piece}, {n} in hand', { piece: name, n }); b.setAttribute('aria-label', b.title);
      b.disabled = !mine;
      const img = document.createElement('img');
      img.src = spriteUrl(artFor(this.V, sign * t), col); img.alt = '';
      b.append(img);
      if (n > 1) b.append(h('span', 'hand-n', String(n)));
      b.onclick = () => { this.dropType = this.dropType === t ? 0 : t; this.sel = -1; this.render(); };
      frag.append(b);
    }
    row.hand.replaceChildren(frag);
  }

  renderStatus() {
    const names = colorNames(this.variant), r = this.result();
    let line = '', acts = [];
    const turn = this.fog ? this.fog.turn : this.g.pos.turn;
    if (r) {
      line = resultText(this.variant, r);
      this.status.classList.add('over');
    } else {
      this.status.classList.remove('over');
      const who = t(names[turn]), left = this.g.pos.left > 1 ? ' ' + t('{n} moves left this turn.', { n: this.g.pos.left }) : '';
      if (this.hiddenWatch) line = t('The fog hides this game until it ends.');
      else if (this.waitingForSeat) line = this.cfg.code ? t('Send the link to a friend. The game starts when they open it.') : t('Waiting for your opponent.');
      else if (this.mode === 'crowd') line = this.crowdLine();
      else if (this.g.pos.phase === 1 && !this.fog) line = this.canMove() ? t('Now move the duck.') : t('{side} moves the duck.', { side: who });
      else if (this.brainName && this.canMove()) line = t('The brain says: {piece}.', { piece: this.brainName });
      else if (this.thinking) line = t('The bot is thinking.');
      else if (this.mode === 'online' || this.mode === 'bot') {
        line = turn === this.you ? t('Your move.') + left : t('{side} to move.', { side: who });
      } else line = t('{side} to move.', { side: who }) + left;
    }
    if (this.noticeText && !r) line = this.noticeText;
    this.statusLine.textContent = line;

    const add = (label, fn, cls = 'btn') => { const b = h('button', cls, label); b.type = 'button'; b.onclick = fn; acts.push(b); };
    if (!r && this.latest && this.canMove()) {
      const pass = this.legalNow().find(m => mF(m) === PASS);
      if (pass !== undefined) add(t('Pass'), () => this.commit(pass));
    }
    if (this.mode === 'online' && !this.waitingForSeat) {
      if (!r && this.you !== null) {
        add(t('Resign'), () => { if (confirm(t('Resign this game?'))) net.send({ t: 'resign', id: this.cfg.id }); }, 'btn ghost');
        add(this.drawBy === 1 - this.you ? t('Accept draw') : this.drawBy === this.you ? t('Draw offered') : t('Offer draw'), () => net.send({ t: 'draw', id: this.cfg.id }), 'btn ghost');
      } else if (r && this.you !== null) {
        const asked = this.rematch && this.rematch[this.you], other = this.rematch && this.rematch[1 - this.you];
        add(asked ? t('Rematch asked') : other ? t('Accept rematch') : t('Rematch'), () => net.send({ t: 'rematch', id: this.cfg.id }));
      }
    }
    if (this.mode === 'online' && this.waitingForSeat && this.cfg.code) {
      add(t('Copy the link'), () => { navigator.clipboard?.writeText(location.origin + joinUrl(this.cfg.code)); this.noticeText = t('Copied. Your code is {code}.', { code: this.cfg.code }); this.renderStatus(); });
      add(t('Cancel'), () => { net.send({ t: 'resign', id: this.cfg.id }); this.cfg.leave?.(); }, 'btn ghost');
    }
    if ((this.mode === 'bot' || this.mode === 'local') && r) add(t('Play again'), () => this.cfg.again?.());
    if (this.mode === 'bot' && !r) add(t('Resign'), () => { this.serverResult = { winner: 1 - this.you, why: 'resign' }; sound.play('end'); this.afterChange(false); }, 'btn ghost');
    if (r && this.variant === 'standard') add(t('Copy PGN'), () => { navigator.clipboard?.writeText(this.pgn()); this.noticeText = ''; }, 'btn ghost');
    this.statusActs.replaceChildren(...acts);
  }

  crowdLine() {
    const c = this.crowd;
    if (!c) return t('Connecting…');
    if (c.result) return resultText(this.variant, c.result);
    if (c.thinking) return t('The computer is answering.');
    if (this.g.pos.turn !== c.side) return t('The computer is to move.');
    if (c.mine !== null) return c.deadline ? t('Vote in. Waiting for the others.') : t('Vote in.');
    return c.deadline ? t('Vote: drag a piece, or click it and its square.') : t('Nobody has voted yet. Your vote starts the 30 second count.');
  }

  renderMoves() {
    // One row per pair of turns, one cell per turn. A turn may hold several moves.
    const rows = [];
    let cur = null, row = null;
    this.texts.forEach((m, i) => {
      if (!cur || cur.side !== m.side) {
        cur = { side: m.side, moves: [] };
        if (!row || row.length === 2 || (m.side === 0 && row.length)) { row = []; rows.push(row); if (m.side === 1 && !row.length && rows.length === 1) row.push(null); }
        row.push(cur);
      }
      if (m.duck && cur.moves.length) cur.moves[cur.moves.length - 1].text += m.text, cur.moves[cur.moves.length - 1].to = i + 1;
      else cur.moves.push({ text: m.text, i: i + 1, to: i + 1 });
    });
    const frag = document.createDocumentFragment();
    rows.forEach((r, n) => {
      frag.append(h('span', 'mv-n', String(n + 1)));
      for (let k = 0; k < 2; k++) {
        const cell = h('span', 'mv-c');
        const entry = r[k];
        if (entry) for (const mv of entry.moves) {
          const b = h('button', 'mv' + (this.at >= mv.i && this.at <= mv.to ? ' cur' : ''), mv.text);
          b.type = 'button';
          b.onclick = () => this.go(mv.to);
          cell.append(b);
        }
        frag.append(cell);
      }
    });
    if (!rows.length) frag.append(h('p', 'mv-empty', this.d.hidden && this.mode === 'online' && !this.result() ? t('Moves stay hidden until the game ends.') : t('No moves yet.')));
    this.movesBox.replaceChildren(frag);
    if (this.latest) this.movesBox.scrollTop = this.movesBox.scrollHeight;
  }

  pgn() {
    const r = this.result(), res = !r ? '*' : r.winner === -1 ? '1/2-1/2' : r.winner === 0 ? '1-0' : '0-1';
    let out = `[Site "${location.host}"]\n[Result "${res}"]\n\n`;
    this.texts.forEach((m, i) => { out += (i % 2 === 0 ? `${i / 2 + 1}. ` : '') + m.text + ' '; });
    return out + res;
  }

  // ---------- online messages

  applyServer(msg) {
    this.seats = msg.seats; this.you = msg.you;
    this.waitingForSeat = !msg.seats[0] || !msg.seats[1];
    this.cfg.code = msg.code;
    this.hiddenWatch = msg.hiddenWatch;
    this.serverResult = msg.result; this.drawBy = msg.drawBy; this.rematch = msg.rematch;
    if (msg.fog) this.fog = msg.fog;
    else { this.fog = null; }
    if (!msg.fog && msg.moves.length !== this.g.moves.length) {
      if (msg.moves.length < this.g.moves.length) { this.g = new Game(this.V, this.seed); this.texts = []; }
      for (let i = this.g.moves.length; i < msg.moves.length; i++) this.push(msg.moves[i], true);
    }
    const wantFlip = this.you === 1;
    if (wantFlip !== this.flip) { this.flip = wantFlip; this.board.setFlip(wantFlip); }
    this.setClocks(msg.clock, msg.ticking);
    this.afterChange(true);
  }
  serverMove(msg) {
    if (msg.n <= this.g.moves.length) { this.setClocks(msg.clock, msg.ticking); this.renderStatus(); return; }
    this.push(msg.m);
    this.setClocks(msg.clock, msg.ticking);
    this.drawBy = null;
    this.afterChange(this.at >= this.g.moves.length - 1);
  }
  serverFog(msg) {
    const had = this.fog?.ply;
    this.fog = msg.fog;
    this.setClocks(msg.clock, msg.ticking);
    if (had !== msg.fog.ply) sound.play('move');
    this.afterChange(true);
  }
  serverEnd(msg) {
    this.serverResult = msg.result;
    this.ratingDelta = msg.delta;
    if (msg.moves) {
      this.fog = null;
      this.g = new Game(this.V, this.seed); this.texts = [];
      for (const m of msg.moves) this.push(m, true);
    }
    this.setClocks(msg.clock, false);
    sound.play('end');
    this.afterChange(true);
  }

  // ---------- crowd messages

  applyCrowd(c) {
    if (this.seed !== c.seed || this.crowd?.no !== c.no) {
      this.crowd = c;
      this.flip = c.side === 1;
      this.g = new Game(this.V, c.seed); this.seed = c.seed; this.texts = [];
      this.board.setFlip(this.flip);
    }
    this.crowd = c;
    const n = this.g.moves.length;
    for (let i = n; i < c.moves.length; i++) this.push(c.moves[i], i < c.moves.length - 1);
    this.afterChange(this.at >= n);
  }
}

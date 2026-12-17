// The flat board. Pieces are absolutely placed elements that glide with CSS transforms.
import { layout2D, boardInner, pieceSVG, artFor, pieceSet } from './art.js';
import { NEUTRAL } from './engine/core.js';

const sprites = new Map();
export function spriteUrl(art, col) {
  const key = art + '|' + col + '|' + pieceSet();
  let u = sprites.get(key);
  if (!u) { u = URL.createObjectURL(new Blob([pieceSVG(art, col)], { type: 'image/svg+xml' })); sprites.set(key, u); }
  return u;
}

export class Board2D {
  constructor(host, V, { flip = false, theme = 'blue', onCell = () => {}, onDrop = () => {}, canDrag = () => false } = {}) {
    this.host = host; this.V = V; this.flip = flip; this.theme = theme;
    this.onCell = onCell; this.onDrop = onDrop; this.canDrag = canDrag;
    this.el = document.createElement('div');
    this.el.className = 'board2d' + (V.d.board === 'cube' ? ' is-cube' : '') + (V.d.board === 'hex' ? ' is-hex' : '');
    this.bg = document.createElement('div'); this.bg.className = 'b-bg';
    this.marks = document.createElement('div'); this.marks.className = 'b-marks';
    this.pieces = document.createElement('div'); this.pieces.className = 'b-pieces';
    this.arrows = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); this.arrows.setAttribute('class', 'b-arrows');
    this.el.append(this.bg, this.marks, this.pieces, this.arrows);
    host.append(this.el);
    this.els = new Map();
    this.last = null;
    this.drawBoard();
    this.el.addEventListener('pointerdown', e => this.down(e));
    this.el.addEventListener('contextmenu', e => e.preventDefault());
  }

  destroy() { this.el.remove(); }

  // Draw every piece again, after the piece set changes.
  refreshPieces() {
    for (const el of this.els.values()) el.remove();
    this.els.clear();
    if (this.last) this.render(this.last);
  }

  drawBoard() {
    const { svg, lay } = boardInner(this.V, this.theme, { flip: this.flip, labels: true });
    this.lay = lay;
    this.bg.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lay.W} ${lay.H}">${svg}</svg>`;
    this.el.style.aspectRatio = `${lay.W} / ${lay.H}`;
    this.arrows.setAttribute('viewBox', `0 0 ${lay.W} ${lay.H}`);
    this.pctW = 100 / lay.W; this.pctH = 100 / lay.H;
  }

  setTheme(theme) { this.theme = theme; this.drawBoard(); this.drawMarks(); }
  setFlip(flip) {
    if (flip === this.flip) return;
    this.flip = flip;
    this.drawBoard();
    for (const el of this.els.values()) el.remove();
    this.els.clear();
    if (this.last) this.render(this.last);
  }

  place(el, c) {
    const p = this.lay.pos[c], cellW = p.w, cellH = p.h;
    el.style.width = cellW * this.pctW + '%';
    el.style.height = cellH * this.pctH + '%';
    el.style.transform = `translate(${(p.x / cellW) * 100}%, ${(p.y / cellH) * 100}%)`;
  }

  makePiece(v) {
    const el = document.createElement('div');
    if (v === NEUTRAL && !this.V.r.duck) { el.className = 'pc is-hole'; el.dataset.v = v; return el; }
    const art = artFor(this.V, v), col = v === NEUTRAL ? 0 : v > 0 ? 0 : 1;
    el.className = 'pc';
    el.dataset.v = v;
    el.style.backgroundImage = `url(${spriteUrl(art, col)})`;
    return el;
  }

  // Keep elements that did not change, and slide the ones that moved, so captures and castling look right.
  render(model) {
    this.last = model;
    const { b } = model, n = this.V.geo.n, next = new Map(), pool = new Map();
    for (const [c, el] of this.els) {
      if (b[c] === +el.dataset.v) { next.set(c, el); continue; }
      const v = +el.dataset.v;
      if (!pool.has(v)) pool.set(v, []);
      pool.get(v).push([c, el]);
    }
    for (let c = 0; c < n; c++) {
      const v = b[c];
      if (!v || next.has(c)) continue;
      const list = pool.get(v);
      if (list && list.length) {
        // Prefer the arrival from the last move's origin.
        let i = 0;
        if (model.last) { const j = list.findIndex(x => x[0] === model.last[0]); if (j >= 0) i = j; }
        const [, el] = list.splice(i, 1)[0];
        this.place(el, c);
        next.set(c, el);
      } else {
        const el = this.makePiece(v);
        el.classList.add('no-anim');
        this.place(el, c);
        this.pieces.append(el);
        requestAnimationFrame(() => el.classList.remove('no-anim'));
        next.set(c, el);
      }
    }
    for (const list of pool.values()) for (const [, el] of list) el.remove();
    this.els = next;
    this.drawMarks();
  }

  drawMarks() {
    const m = this.last;
    if (!m) return;
    const frag = document.createDocumentFragment();
    const add = (c, cls) => {
      const el = document.createElement('div');
      el.className = 'mk ' + cls + (this.lay.pos[c].hex ? ' hx' : '');
      this.place(el, c);
      frag.append(el);
    };
    if (m.fog) for (let c = 0; c < this.V.geo.n; c++) if (!m.fog[c]) add(c, 'mk-fog');
    if (m.last) for (const c of m.last) if (c >= 0) add(c, 'mk-last');
    if (m.check !== undefined && m.check >= 0) add(m.check, 'mk-check');
    if (m.sel !== undefined && m.sel >= 0) add(m.sel, 'mk-sel');
    if (m.hint) for (const c of m.hint) add(c, 'mk-hint');
    if (m.targets) for (const c of m.targets) add(c, m.b[c] ? 'mk-cap' : 'mk-dot');
    this.marks.replaceChildren(frag);
    // Arrows carry the crowd's votes, and the coach's better moves.
    let arrows = '';
    if (m.arrows) for (const a of m.arrows) {
      const p = this.center(a.f), q = this.center(a.t), w = 8 + a.weight * 18, dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
      const ex = q.x - ux * 22, ey = q.y - uy * 22, head = w * 1.9;
      arrows += `<path d="M${p.x + ux * 20} ${p.y + uy * 20}L${ex - ux * head * 0.6} ${ey - uy * head * 0.6}" stroke="${a.color}" stroke-width="${w}" stroke-linecap="round" opacity=".82"/>`;
      arrows += `<path d="M${ex} ${ey}L${ex - ux * head - uy * head * 0.62} ${ey - uy * head + ux * head * 0.62}L${ex - ux * head + uy * head * 0.62} ${ey - uy * head - ux * head * 0.62}Z" fill="${a.color}" opacity=".82"/>`;
    }
    this.arrows.innerHTML = arrows;
  }

  center(c) { const p = this.lay.pos[c]; return { x: p.x + p.w / 2, y: p.y + p.h / 2 }; }

  cellAt(e) {
    const r = this.el.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * this.lay.W, y = ((e.clientY - r.top) / r.height) * this.lay.H;
    let best = -1, bd = 1e9;
    const pos = this.lay.pos;
    for (let c = 0; c < pos.length; c++) {
      const p = pos[c], dx = x - (p.x + p.w / 2), dy = y - (p.y + p.h / 2), d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = c; }
    }
    return bd <= 62 * 62 * 1.3 ? best : -1;
  }

  down(e) {
    if (e.button !== 0) return;
    const c = this.cellAt(e);
    if (c < 0) return;
    const el = this.els.get(c);
    const startX = e.clientX, startY = e.clientY;
    let dragging = false, fromHere = el && this.canDrag(c);
    const clickedBefore = this.onCell(c, 'down');
    if (!fromHere) return;
    e.preventDefault();
    const rect = this.el.getBoundingClientRect();
    const w = (this.lay.pos[c].w / this.lay.W) * rect.width, h = (this.lay.pos[c].h / this.lay.H) * rect.height;
    const move = ev => {
      const dx = ev.clientX - startX, dy = ev.clientY - startY;
      if (!dragging && dx * dx + dy * dy > 36) { dragging = true; el.classList.add('is-drag'); }
      if (dragging) {
        const x = ev.clientX - rect.left - w / 2, y = ev.clientY - rect.top - h / 2;
        el.style.transform = `translate(${x}px, ${y}px) scale(1.12)`;
      }
    };
    const up = ev => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (!dragging) return;
      el.classList.remove('is-drag');
      el.classList.add('no-anim');
      const to = ev.type === 'pointercancel' ? -1 : this.cellAt(ev);
      // If the move is refused the piece just goes home; if it plays, render() places it.
      this.place(el, c);
      if (to >= 0 && to !== c) this.onDrop(c, to);
      requestAnimationFrame(() => el.classList.remove('no-anim'));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    void clickedBefore;
  }
}

// The how-to-play guide: one full-screen sheet per game, available from the lobby and during a game.
// Every piece diagram is worked out from the engine's own move data, so it cannot disagree with the rules.
import { byId, getVariant } from './engine/variants.js';
import { boardInner, pieceInner, artFor } from './art.js';
import { GOALS, TIPS, pieceNote } from './guide-data.js';
import { ROOT } from './net.js';
import { t, lang, gameName, guideText, noteText, pieceName } from './i18n.js';

const h = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text !== undefined) el.textContent = text; return el; };
const GREEN = '#12a35a', RED = '#e8290f';
const LEAP = 0, RIDE = 1, CANNON = 2, GRASS = 3;

// ---------- working out what a piece can do from a cell, on an empty board

function pathOf(atom, c) {
  const out = [];
  let d = atom.to[c];
  while (d >= 0 && d !== c && (!atom.dest || atom.dest[d])) { out.push(d); d = atom.to[d]; }
  return out;
}

function reach(V, t, c) {
  const mov = new Set(), cap = new Set();
  let jumpers = false;
  for (const a of V.atoms[0][t]) {
    if (a.from && !a.from[c]) continue;
    if (a.k === LEAP) {
      const d = a.to[c];
      if (d < 0 || (a.dest && !a.dest[d])) continue;
      if (a.mov) mov.add(d);
      if (a.cap) cap.add(d);
    } else if (a.k === RIDE) {
      for (const d of pathOf(a, c)) { if (a.mov) mov.add(d); if (a.cap) cap.add(d); }
    } else {
      jumpers = true;
      if (a.k === CANNON && !a.jump) for (const d of pathOf(a, c)) mov.add(d);
    }
  }
  return { mov, cap, jumpers };
}

// The most telling cell for a piece: the one with the most to show, nearest the middle.
function bestCell(V, t) {
  const g = V.geo, mx = (Math.max(...g.x) + Math.min(...g.x)) / 2, my = (Math.max(...g.y) + Math.min(...g.y)) / 2, mz = (Math.max(...g.z) + Math.min(...g.z)) / 2;
  let best = 0, score = -Infinity;
  for (let c = 0; c < g.n; c++) {
    let n = 0;
    for (const a of V.atoms[0][t]) {
      if (a.from && !a.from[c]) continue;
      n += a.k === LEAP ? (a.to[c] >= 0 && (!a.dest || a.dest[a.to[c]]) ? 1 : 0) : pathOf(a, c).length;
    }
    if (!n) continue;
    const s = n * 100 - Math.hypot(g.x[c] - mx, g.y[c] - my, g.z[c] - mz);
    if (s > score) { score = s; best = c; }
  }
  return best;
}

// Hopping pieces need something on the board to show what they do.
function hopDemo(V, t, c, mov, cap) {
  const extras = [];
  const atoms = V.atoms[0][t].filter(a => !a.from || a.from[c]);
  const grass = atoms.filter(a => a.k === GRASS);
  if (grass.length) {
    grass.forEach((a, i) => {
      if (i % 2) return; // every other line, so the picture stays readable
      const p = pathOf(a, c), at = i % 3;
      if (p.length > at + 1) { extras.push(p[at]); mov.add(p[at + 1]); cap.add(p[at + 1]); }
    });
    return extras;
  }
  const cannons = atoms.filter(a => a.k === CANNON);
  const demo = cannons.map(a => ({ a, p: pathOf(a, c) })).sort((x, y) => y.p.length - x.p.length)[0];
  if (!demo || demo.p.length < 4) return extras;
  const { p, a } = demo;
  for (const d of p) mov.delete(d);
  mov.add(p[0]);
  if (a.jump) { mov.delete(p[0]); mov.add(p[2]); }
  extras.push(p[1], p[3]);
  cap.add(p[3]);
  return extras;
}

function lowestEnemy(V) {
  let best = 1, val = Infinity;
  for (let t = 1; t <= V.T; t++) if (!V.isRoyal[t] && V.types[t].val < val && !V.types[t].letter.startsWith('+')) { val = V.types[t].val; best = t; }
  return best;
}

function pieceDiagram(V, t, used) {
  const c = bestCell(V, t), { mov, cap, jumpers } = reach(V, t, c);
  const extras = jumpers ? hopDemo(V, t, c, mov, cap) : [];
  const { svg, lay } = boardInner(V, 'diagram');
  const place = (cell, art, col) => {
    const p = lay.pos[cell];
    return p.hex ? `<g transform="translate(${p.x + 6} ${p.y - 1.5}) scale(.88)">${pieceInner(art, col)}</g>` : `<g transform="translate(${p.x} ${p.y})">${pieceInner(art, col)}</g>`;
  };
  const middle = cell => { const p = lay.pos[cell]; return [p.x + p.w / 2, p.y + p.h / 2]; };
  const cannonTargets = new Set(extras);
  let marks = '';
  const all = new Set([...mov, ...cap]);
  for (const cell of all) {
    if (extras.includes(cell) && !cap.has(cell)) continue;
    const [x, y] = middle(cell), m = mov.has(cell), k = cap.has(cell);
    if (m && k) { marks += `<circle cx="${x}" cy="${y}" r="19" fill="${GREEN}"/>`; used.both = true; }
    else if (m) { marks += `<circle cx="${x}" cy="${y}" r="16" fill="none" stroke="${GREEN}" stroke-width="9"/>`; used.move = true; }
    else { marks += `<circle cx="${x}" cy="${y}" r="38" fill="none" stroke="${RED}" stroke-width="10"/>`; used.cap = true; }
  }
  const home = lay.pos[c];
  const lines = V.d.board === 'xiangqi' || V.d.board === 'minixq' || V.d.board === 'janggi';
  let under = '';
  if (home.hex) {
    const cx = home.x + 50, cy = home.y + home.h / 2, r = 50, hh = home.h / 2;
    under = `<polygon points="${[[cx - r, cy], [cx - r / 2, cy - hh], [cx + r / 2, cy - hh], [cx + r, cy], [cx + r / 2, cy + hh], [cx - r / 2, cy + hh]].map(q => q.join()).join(' ')}" fill="#ffc400"/>`;
  } else if (!lines) under = `<rect x="${home.x}" y="${home.y}" width="100" height="100" fill="#ffc400"/>`;
  let pieces = place(c, artFor(V, t), 0);
  if (extras.length) {
    const enemy = artFor(V, lowestEnemy(V));
    for (const cell of cannonTargets) pieces += place(cell, enemy, 1);
    used.jump = true;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" color="currentColor" viewBox="0 0 ${lay.W} ${lay.H}" role="img">${svg}${under}${pieces}${marks}</svg>`;
}

const SWATCH = {
  both: `<circle cx="20" cy="20" r="9" fill="${GREEN}"/>`,
  move: `<circle cx="20" cy="20" r="8" fill="none" stroke="${GREEN}" stroke-width="4.5"/>`,
  cap: `<circle cx="20" cy="20" r="14" fill="none" stroke="${RED}" stroke-width="4.5"/>`,
};
const LEGEND = { both: 'Moves or captures here', move: 'Moves here, cannot capture', cap: 'Captures here only' };
const COACHED = ['standard'];

// ---------- how to work the controls, for this game

function controls(d) {
  const lines = [];
  lines.push(d.board === 'cube'
    ? 'Click a piece, then click where it should go. Green marks show its moves.'
    : 'Drag a piece, or click it and then click a square. Green marks show its moves.');
  if (d.hand) lines.push('To drop a piece, click it in your hand beside the board, then click an empty square.');
  if (d.rules?.duck) lines.push('After your move, click any empty square to place the duck.');
  if (d.canPass) lines.push('A Pass button appears beside the board on your turn.');
  if (d.movesFor) lines.push('The line beside the board tells you how many moves you have left this turn.');
  if (d.hidden) lines.push('Dark squares are in the fog. You see them again as soon as a piece of yours can reach them.');
  if (d.board === 'cube') lines.push('The game opens in 3D. Drag to turn the cube and scroll to zoom, or press 2D to see the five levels side by side.');
  else lines.push('Press 3D beside the board to play in three dimensions. Drag to turn it, scroll to zoom, and click to move.');
  lines.push('The arrow keys step through the moves, and F flips the board.');
  if (COACHED.includes(d.id)) lines.push('Play with a coach to get a rating after each of your moves, from best through good, inaccuracy and mistake to blunder. When you slip, a green arrow shows the better move and a line or two says why. Hint names the piece to move, and a second press shows the move. At the end you get your three biggest mistakes to step through.');
  return lines.map(x => t(x));
}

// ---------- the sheet

let dlg = null, lastId = null, lastOpts = {}, pushed = false, swallowPop = false;

function ensure() {
  if (dlg) return;
  dlg = document.createElement('dialog');
  dlg.className = 'guide';
  dlg.addEventListener('close', () => {
    document.documentElement.classList.remove('guide-open');
    if (pushed) { pushed = false; swallowPop = true; history.back(); }
  });
  document.body.append(dlg);
}

function render(id, opts) {
  const d = byId(id), V = getVariant(id);
  lastId = id; lastOpts = opts;
  dlg.className = 'guide fam-' + d.family;
  const own = guideText(id);
  dlg.setAttribute('aria-label', t('How to play {game}', { game: gameName(d) }));

  const bar = h('header', 'guide-bar');
  bar.append(h('p', 'guide-tag', t('How to play')));
  if (opts.play) {
    const play = h('button', 'btn', t('Play the computer')); play.type = 'button';
    play.onclick = () => { pushed = false; dlg.close(); opts.play(id); };
    bar.append(play);
  }
  const close = h('button', 'btn ghost guide-close', opts.backLabel || t('Close')); close.type = 'button';
  close.onclick = () => dlg.close();
  bar.append(close);

  const hero = h('section', 'guide-hero'), words = h('div', 'guide-words');
  const name = h('h2', 'guide-name', gameName(d));
  name.tabIndex = -1;
  words.append(name, h('p', 'guide-goal', own?.goal || GOALS[id]));
  const scene = document.createElement('img');
  scene.src = `${ROOT}/thumbs/${id}.svg`; scene.alt = t('{game}: a diagram of the board', { game: gameName(d) }); scene.className = 'guide-scene';
  hero.append(words, scene);

  const rules = h('section', 'guide-rules'), left = h('div'), right = h('div', 'guide-side');
  left.append(h('h3', 'guide-h', t('The rules')));
  const ul = h('ul', 'guide-list');
  for (const line of own?.how || d.how) ul.append(h('li', null, line));
  left.append(ul);
  if (lang !== 'en' && !own) left.append(h('p', 'guide-note', t('The rules of this game are only in English for now.')));
  if (id !== 'standard' && d.family !== 'east' && id !== 'jesonmor') {
    const basics = h('button', 'link guide-basics', t('New to chess? Read the basic rules first')); basics.type = 'button';
    basics.onclick = () => { render('standard', opts); dlg.scrollTop = 0; dlg.querySelector('.guide-close')?.focus({ preventScroll: true }); };
    left.append(basics);
  }
  const tip = h('aside', 'guide-tip');
  tip.append(h('h3', 'guide-tip-h', t('A good first idea')), h('p', null, own?.tip || TIPS[id]));
  right.append(tip);
  rules.append(left, right);

  // Royal piece first, then strongest to weakest, with promoted forms in their own group.
  const types = [];
  for (let t = 1; t <= V.T; t++) if (!V.types[t].letter.endsWith('~')) types.push(t);
  const base = types.filter(t => !V.types[t].letter.startsWith('+')).sort((a, b) => (V.isRoyal[a] ? 1e6 : V.types[a].val) < (V.isRoyal[b] ? 1e6 : V.types[b].val) ? 1 : -1);
  const promoted = types.filter(t => V.types[t].letter.startsWith('+')).sort((a, b) => V.types[b].val - V.types[a].val);
  const used = {};
  const tr = t;
  const card = t => {
    const c = h('figure', 'pc-card' + (d.board === 'cube' ? ' wide' : '')), box = h('div', 'pc-board');
    box.innerHTML = pieceDiagram(V, t, used);
    const pn = V.types[t].name;
    box.firstChild.setAttribute('aria-label', tr('How the {piece} moves', { piece: pieceName(pn, id) }));
    const cap = h('figcaption');
    cap.append(h('span', 'pc-name', pieceName(pn, id)), h('span', 'pc-note', own?.notes?.[pn] || noteText(pieceNote(id, pn))));
    c.append(box, cap);
    return c;
  };
  const pieces = h('section', 'guide-pieces');
  pieces.append(h('h3', 'guide-h', t('The pieces')));
  const grid = h('div', 'pc-grid');
  grid.append(...base.map(card));
  const legend = h('div', 'pc-legend');
  pieces.append(legend, grid);
  if (promoted.length) {
    pieces.append(h('h3', 'guide-h guide-h2', t('After promotion')));
    const g2 = h('div', 'pc-grid');
    g2.append(...promoted.map(card));
    pieces.append(g2);
  }
  for (const k of ['both', 'move', 'cap']) {
    if (!used[k]) continue;
    const item = h('span', 'pc-key');
    item.innerHTML = `<svg viewBox="0 0 40 40" width="26" height="26" aria-hidden="true">${SWATCH[k]}</svg>`;
    item.append(t(LEGEND[k]));
    legend.append(item);
  }
  if (used.jump) legend.append(h('span', 'pc-key pc-key-plain', t('Black pieces show what it jumps and captures')));

  const ctl = h('section', 'guide-ctl');
  ctl.append(h('h3', 'guide-h', t('On this site')));
  const cl = h('ul', 'guide-list');
  for (const line of controls(d)) cl.append(h('li', null, line));
  ctl.append(cl);

  dlg.replaceChildren(bar, hero, rules, pieces, ctl);
}

export function openGuide(id, opts = {}) {
  ensure();
  render(id, opts);
  if (!dlg.open) dlg.showModal();
  document.documentElement.classList.add('guide-open');
  // A closed dialog has no layout to scroll, so this has to come after it opens.
  dlg.scrollTop = 0;
  dlg.querySelector('.guide-close')?.focus({ preventScroll: true });
  // The back button closes the guide, which matters most on a phone in the middle of a game.
  if (location.hash !== '#how') { history.pushState(history.state, '', location.pathname + location.search + '#how'); pushed = true; }
}

addEventListener('popstate', e => {
  if (swallowPop) { swallowPop = false; e.stopImmediatePropagation(); return; }
  if (dlg?.open && location.hash !== '#how') { pushed = false; e.stopImmediatePropagation(); dlg.close(); return; }
  if (!dlg?.open && location.hash === '#how' && lastId) { e.stopImmediatePropagation(); pushed = true; render(lastId, lastOpts); dlg.showModal(); document.documentElement.classList.add('guide-open'); dlg.scrollTop = 0; }
}, true);

// For the tests: every piece in every game must have words and a picture.
export const guideCheck = id => {
  const V = getVariant(id), missing = [];
  if (!GOALS[id]) missing.push('goal');
  if (!TIPS[id]) missing.push('tip');
  for (let t = 1; t <= V.T; t++) if (!V.types[t].letter.endsWith('~') && !pieceNote(id, V.types[t].name)) missing.push(V.types[t].name);
  return missing;
};

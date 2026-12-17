// The site: routing, the home page, the setup page for each game, and the crowd screen.
import { CATALOG, FAMILIES, byId, getVariant, colorNames } from './engine/variants.js';
import { Game, moveText, mF, mT, PASS } from './engine/core.js';
import { LEVELS } from './engine/bot.js';
import { GameScreen, resultText } from './game.js';
import { CoachScreen, COACH_GAMES } from './coach.js';
import { Board2D } from './board2d.js';
import { setPieceSet, boardWords } from './art.js';
import { net, prefs, ROOT, gameUrl } from './net.js';
import { sound } from './sound.js';
import { openGuide, guideCheck } from './guide.js';
import { t, gameName, gameBlurb, LANGS, lang, setLang, loadLang } from './i18n.js';

const app = document.getElementById('app');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const h = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text !== undefined) el.textContent = text; return el; };
const TCS = [['1+0', 'Bullet 1'], ['3+0', 'Blitz 3'], ['3+2', 'Blitz 3+2'], ['5+0', 'Blitz 5'], ['10+0', 'Rapid 10'], ['15+10', 'Rapid 15+10']];
const tcLabel = tc => (tc === 'none' ? t('No clock') : t((TCS.find(x => x[0] === tc) || [tc, tc])[1]));
const nameOf = id => gameName(byId(id));
const side = (id, col) => t(colorNames(id)[col]);
const COUNT_WORD = 'Fifty-two'; // 51 games in the catalogue, plus the crowd game
console.assert(CATALOG.length === 51, 'the headline counts 51 games plus the crowd game');

// ---------- routing

let current = null; // { screen, cleanup, id }
function clearScreen() {
  current?.screen?.destroy();
  current?.cleanup?.();
  current = null;
  app.replaceChildren();
  app.className = '';
}

export function go(path, replace = false) {
  history[replace ? 'replaceState' : 'pushState'](null, '', path);
  route();
}

const parts = () => location.pathname.slice(ROOT.length).split('/').filter(Boolean);
function route() {
  const url = new URL(location.href), [a, b = url.searchParams.get('id')] = parts();
  const lobbyRoute = !a || (a === 'play' && byId(b));
  // Picking another game only changes the panel, so the list keeps its place.
  if (lobbyRoute && current?.lobby) { current.lobby.select(a ? b : null); return; }
  clearScreen();
  window.scrollTo(0, 0);
  if (lobbyRoute) return lobby(a ? b : null);
  if (a === 'about') return about();
  if (a === 'crowd') return crowdPage();
  if (a === 'bot' && byId(b)) return botGame(b, url.searchParams);
  if (a === 'local' && byId(b)) return localGame(b, url.searchParams);
  if (a === 'coach' && COACH_GAMES.includes(b)) return coachGame(b, url.searchParams);
  if (a === 'game') return watchGame(b);
  if (a === 'join') return joinGame(b);
  return notFound();
}

document.addEventListener('click', e => {
  const a = e.target.closest?.('a');
  if (!a || a.target || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  const u = new URL(a.href, location.href);
  if (u.origin !== location.origin) return;
  e.preventDefault();
  if (u.pathname === location.pathname && u.hash) { document.querySelector(u.hash)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); return; }
  go(u.pathname + u.search + u.hash);
  if (u.hash) requestAnimationFrame(() => document.querySelector(u.hash)?.scrollIntoView());
});
window.addEventListener('popstate', route);

function title(text) { document.title = text ? `${text} · chess` : t('Fifty-two kinds of chess'); }

// ---------- seeking stays alive across pages, so you can play a bot while you wait

const seek = { active: null, since: 0, el: null };
function renderSeek() {
  seek.el?.remove(); seek.el = null;
  if (!seek.active) return;
  const bar = h('div', 'seekbar');
  bar.setAttribute('role', 'status');
  const name = seek.active.variant === '*' ? t('any game') : nameOf(seek.active.variant);
  const what = h('span', 'seek-t', t('Looking for an opponent: {game}, {tc}', { game: name, tc: tcLabel(seek.active.tc) })), clock = h('span', 'seek-c', '0:00');
  const cancel = h('button', 'link', t('Cancel')); cancel.type = 'button';
  cancel.onclick = () => { net.send({ t: 'unseek' }); seek.active = null; renderSeek(); };
  const bot = h('a', 'link', t('Play a bot while you wait'));
  bot.href = `${ROOT}/bot/${seek.active.variant === '*' ? 'standard' : (byId(seek.active.variant).botOnly ? 'standard' : seek.active.variant)}?level=1`;
  bar.append(what, clock, bot, cancel);
  document.body.append(bar);
  seek.el = bar;
  seek.clock = clock;
}
setInterval(() => {
  if (!seek.active || !seek.clock) return;
  const s = Math.floor((Date.now() - seek.since) / 1000);
  seek.clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}, 1000);
function startSeek(variant, tc) {
  seek.active = { variant, tc }; seek.since = Date.now();
  net.send({ t: 'seek', variant, tc });
  renderSeek();
}

// ---------- online games

net.on('nogame', msg => {
  if (msg.id && current?.id === msg.id && current.screen?.statusLine) {
    current.screen.noticeText = t('This game is no longer on the server.');
    current.screen.renderStatus();
  }
});
net.on('game', msg => {
  if (seek.active) { seek.active = null; renderSeek(); }
  if (current?.screen && current.id === msg.id) { current.screen.applyServer(msg); return; }
  history.pushState(null, '', gameUrl(msg.id));
  clearScreen();
  openOnline(msg);
  sound.play('move');
});
net.on('move', msg => { if (current?.id === msg.id) current.screen.serverMove(msg); });
net.on('fog', msg => { if (current?.id === msg.id) current.screen.serverFog(msg); });
net.on('end', msg => { if (current?.id === msg.id) current.screen.serverEnd(msg); });
net.on('offer', msg => { if (current?.id === msg.id) { current.screen.drawBy = msg.by; current.screen.renderStatus(); } });
net.on('rematch', msg => { if (current?.id === msg.id) { current.screen.rematch = msg.rematch; current.screen.renderStatus(); } });
net.on('presence', msg => {
  if (current?.id !== msg.id) return;
  const seat = current.screen.seats[msg.seat];
  if (seat) seat.online = msg.online;
  current.screen.renderPlayers();
});
net.on('welcome', msg => {
  // Back from a dropped connection, or a game still running from another tab.
  if (current?.id) net.send({ t: 'watch', id: current.id });
  else if (msg.active?.length && !['game', 'join'].includes(parts()[0])) showResume(msg.active[0]);
  if (seek.active) { net.send({ t: 'seek', ...seek.active }); }
});

function showResume(id) {
  seek.el?.remove();
  const bar = h('div', 'seekbar');
  bar.append(h('span', 'seek-t', t('You have a game in progress.')));
  const a = h('a', 'link', t('Back to it')); a.href = gameUrl(id);
  a.addEventListener('click', () => bar.remove());
  const x = h('button', 'link', t('Dismiss')); x.type = 'button'; x.onclick = () => bar.remove();
  bar.append(a, x);
  document.body.append(bar);
}

function shell(label, family, backTo = ROOT + '/') {
  const wrap = h('div', 'shell');
  const bar = h('header', 'bar fam-' + family);
  const mark = h('a', 'mark', 'chess'); mark.href = ROOT + '/';
  const tab = h('div', 'bar-tab');
  tab.append(h('h1', 'bar-title', label));
  const back = h('a', 'bar-link', t('All games')); back.href = backTo;
  bar.append(mark, tab, back);
  const body = h('div');
  wrap.append(bar, body);
  app.append(wrap);
  return body;
}

function openOnline(msg) {
  const d = byId(msg.variant);
  title(gameName(d));
  const body = shell(`${gameName(d)}, ${tcLabel(msg.tc)}`, d.family, `${ROOT}/play/${d.id}`);
  const screen = new GameScreen(body, { mode: 'online', variant: msg.variant, seed: msg.seed, id: msg.id, you: msg.you, seats: msg.seats, code: msg.code, leave: () => go(`${ROOT}/play/${d.id}`) });
  current = { screen, id: msg.id, cleanup: () => { if (msg.you === null) net.send({ t: 'unwatch', id: msg.id }); } };
  screen.applyServer(msg);
}

function watchGame(id) {
  title(t('Game'));
  const box = h('div', 'wait', t('Loading the game…'));
  app.append(box);
  current = { id, cleanup: null, screen: { destroy() {}, applyServer: m => { clearScreen(); openOnline(m); } } };
  net.send({ t: 'watch', id });
  const off = net.on('nogame', () => { box.textContent = t('That game is gone.') + ' '; const a = h('a', 'link', t('Back to all games')); a.href = ROOT + '/'; box.append(a); });
  current.cleanup = off;
}

function joinGame(code) {
  title(t('Join'));
  const box = h('div', 'wait', t('Joining…'));
  app.append(box);
  net.send({ t: 'join', code });
  current = { cleanup: net.on('nogame', () => { box.textContent = t('That invite has expired or already started.') + ' '; const a = h('a', 'link', t('Back to all games')); a.href = ROOT + '/'; box.append(a); }) };
}

function notFound() {
  title(t('Not found'));
  const box = h('div', 'wait', t('There is nothing at this address.') + ' ');
  const a = h('a', 'link', t('All games')); a.href = ROOT + '/';
  box.append(a);
  app.append(box);
}

// ---------- local games

function saved(key) { try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; } }
function save(key, val) { try { sessionStorage.setItem(key, JSON.stringify(val)); } catch { /* the game just won't survive a refresh */ } }

function botGame(id, params) {
  const d = byId(id), level = Math.max(0, Math.min(+(params.get('level') ?? 2), LEVELS.length - 1)), sidePref = params.get('side') ?? 'r';
  title(gameName(d));
  const key = `chess.bot.${id}`;
  const start = fresh => {
    if (current?.screen) current.screen.destroy();
    app.replaceChildren();
    const old = fresh ? null : saved(key);
    const keep = old && old.level === level && !old.over ? old : null;
    const you = keep ? keep.you : sidePref === 'r' ? (Math.random() < 0.5 ? 0 : 1) : +sidePref;
    const seed = keep ? keep.seed : (d.seeded ? (Math.random() * 2 ** 31) | 0 : 0);
    const body = shell(t('{game}, {level} bot', { game: gameName(d), level: t(LEVELS[level].name).toLowerCase() }), d.family, `${ROOT}/play/${id}`);
    current = {
      screen: new GameScreen(body, {
        mode: 'bot', variant: id, seed, you, level, moves: keep ? keep.moves : [], myName: net.me?.name,
        again: () => start(true),
        onChange: g => save(key, { level, you, seed, moves: g.g.moves, over: !!g.result() }),
      }),
    };
  };
  start(false);
}

function localGame(id, params) {
  const d = byId(id), tc = params.get('tc') || 'none';
  title(gameName(d));
  const start = () => {
    if (current?.screen) current.screen.destroy();
    app.replaceChildren();
    const seed = d.seeded ? (Math.random() * 2 ** 31) | 0 : 0;
    const body = shell(t('{game}, same screen', { game: gameName(d) }), d.family, `${ROOT}/play/${id}`);
    const screen = new GameScreen(body, { mode: 'local', variant: id, seed, you: 0, again: start });
    if (tc !== 'none') { const [m, i] = tc.split('+').map(Number); screen.startLocalClock(m * 60000, i * 1000); }
    current = { screen };
  };
  start();
}

// A coached game: against the computer at a chosen strength, or both sides yourself.
function coachGame(id, params) {
  const d = byId(id), self = params.get('vs') === 'self';
  const level = Math.max(0, Math.min(+(params.get('level') ?? 1), LEVELS.length - 1)), sidePref = params.get('side') ?? 'r';
  title(gameName(d));
  const key = `chess.coach.${id}`;
  const start = fresh => {
    if (current?.screen) current.screen.destroy();
    app.replaceChildren();
    const old = fresh ? null : saved(key);
    const keep = old && old.self === self && (self || old.level === level) && !old.over ? old : null;
    const you = self ? 0 : keep ? keep.you : sidePref === 'r' ? (Math.random() < 0.5 ? 0 : 1) : +sidePref;
    const label = self ? t('both sides') : t('{level} bot', { level: t(LEVELS[level].name).toLowerCase() });
    const body = shell(t('{game}, coach, {who}', { game: gameName(d), who: label }), d.family, `${ROOT}/play/${id}`);
    current = {
      screen: new CoachScreen(body, {
        self, variant: id, seed: 0, you, level, moves: keep ? keep.moves : [], recs: keep ? keep.recs : null, myName: net.me?.name,
        again: () => start(true),
        onChange: g => save(key, { self, level, you, moves: g.g.moves, over: !!g.result(), recs: g.savedRecs?.() || {} }),
      }),
    };
  };
  start(false);
}

// ---------- small controls

function chips(label, options, value, onPick) {
  const box = h('div', 'chips');
  box.setAttribute('role', 'radiogroup'); box.setAttribute('aria-label', label);
  const btns = options.map(([v, text]) => {
    const b = h('button', 'chip', text); b.type = 'button'; b.setAttribute('role', 'radio');
    b.onclick = () => pick(v);
    box.append(b);
    return [v, b];
  });
  const pick = v => { for (const [x, b] of btns) { b.classList.toggle('on', x === v); b.setAttribute('aria-checked', x === v ? 'true' : 'false'); } onPick(v); };
  pick(value);
  return box;
}

// ---------- the crowd

function crowdPage() {
  title(t('The crowd game'));
  let bodyEl = null, screen = null, variant = null, extra = null, tally = null, count = null, nextBox = null, recordEl = null;
  const build = msg => {
    if (screen) screen.destroy();
    app.replaceChildren();
    variant = msg.variant;
    const d = byId(variant);
    bodyEl = shell(t('The crowd game: {game}', { game: gameName(d) }), 'crowd');
    screen = new GameScreen(bodyEl, { mode: 'crowd', variant, seed: msg.seed, you: msg.side, moves: [] });
    if (current) current.screen = screen;
    extra = screen.extra;
    extra.classList.add('crowd-panel');
    count = h('p', 'cr-count'); tally = h('div', 'cr-tally'); nextBox = h('div', 'cr-next'); recordEl = h('p', 'cr-rec');
    extra.append(count, tally, nextBox, recordEl);
  };
  const update = msg => {
    if (!screen || msg.variant !== variant) build(msg);
    screen.applyCrowd(msg);
    const V = getVariant(variant), pos = screen.g.pos, entries = Object.entries(msg.tally || {}).sort((a, b) => b[1] - a[1]);
    const rows = entries.map(([ms, n]) => {
      const m = +ms, row = h('div', 'cr-row' + (m === msg.mine ? ' mine' : ''));
      const mvEl = h('span', 'cr-mv', moveText(V, pos, m)); mvEl.dir = 'ltr';
      row.append(mvEl, h('span', 'cr-n', t('{n} votes', { n })));
      return row;
    });
    tally.replaceChildren(...rows);
    recordEl.textContent = t('Game {no}. The crowd has won {w}, drawn {d} and lost {l}.', { no: msg.no, ...msg.record });
    if (msg.next) {
      nextBox.replaceChildren(h('p', 'cr-h', t('Vote for the next game')));
      for (const v of msg.next.options) {
        const b = h('button', 'chip' + (msg.mineNext === v ? ' on' : ''), `${nameOf(v)} (${msg.next.tally[v] || 0})`);
        b.type = 'button';
        b.onclick = () => net.send({ t: 'crowdNext', v });
        nextBox.append(b);
      }
    } else nextBox.replaceChildren();
    current.msg = msg;
  };
  const tick = setInterval(() => {
    const m = current?.msg;
    if (!m || !count) return;
    const dl = m.next ? m.next.deadline : m.deadline;
    if (dl) count.textContent = t(m.next ? '{n} seconds until the next game' : '{n} seconds until the votes close', { n: Math.max(0, Math.ceil((dl - Date.now()) / 1000)) });
    else count.textContent = m.thinking ? t('The computer is answering.') : m.voters === 0 ? t('The count starts with the first vote.') : '';
  }, 250);
  const off = net.on('crowd', update);
  net.send({ t: 'crowdSub', on: true });
  app.append(h('div', 'wait', t('Finding the crowd…')));
  current = { screen: { destroy: () => screen?.destroy() }, cleanup: () => { off(); clearInterval(tick); net.send({ t: 'crowdSub', on: false }); } };
}

// ---------- the lobby: every game on one page, and everything needed to start one beside it

const SEARCH_ALSO = {
  standard: 'normal classic', chess960: 'fischer random shuffle', antichess: 'losers giveaway suicide', fog: 'dark hidden', koth: 'hill',
  xiangqi: 'xiangqi china cchess', minixiangqi: 'chinese small', janggi: 'korean', shogi: 'japanese', minishogi: 'japanese small', judkins: 'japanese small',
  makruk: 'thai thailand', shatranj: 'persian arab medieval old', courier: 'medieval german old', raumschach: 'three dimensional cube stacked 3d', hex: 'hexagon glinski', jesonmor: 'mongolian knights',
  handbrain: 'team', gardner: 'small mini', losalamos: 'small mini', silverman: 'small mini', racingkings: 'race', crazyhouse: 'drop bughouse',
};
const inFam = f => CATALOG.filter(d => d.family === f);
// The first screen shows standard chess and a few favourites; everything else is one press away.
const FEATURED = ['chess960', 'crazyhouse', 'atomic', 'koth', 'fog', 'xiangqi', 'shogi'];
const findText = d => esc(`${d.name} ${d.blurb} ${gameName(d)} ${gameBlurb(d)} ${SEARCH_ALSO[d.id] || ''}`.toLowerCase());
const tileHtml = d => `<a class="tile" href="${ROOT}/play/${d.id}" data-id="${d.id}" data-find="${findText(d)}"><img src="${ROOT}/thumbs/${d.id}.svg" alt="" loading="lazy" decoding="async" width="${d.geo.w * 30}" height="${d.geo.h * 30}"><span class="tile-name">${esc(gameName(d))}</span><span class="tile-wait" data-wait="${d.id}"></span></a>`;
const mainTileHtml = d => `<a class="tile tile-main" href="${ROOT}/play/${d.id}" data-id="${d.id}" data-find="${findText(d)}"><img src="${ROOT}/thumbs/${d.id}.svg" alt="" decoding="async" width="240" height="240"><span class="tile-words"><span class="tile-name">${esc(gameName(d))}</span><span class="tile-blurb">${esc(t('The standard game, with the rules played in every club and tournament.'))}</span><span class="tile-wait" data-wait="${d.id}"></span></span></a>`;
const langPicker = () => `<label class="lang"><span class="sr">${esc(t('Language'))}</span><select id="lang">${LANGS.map(([k, name]) => `<option value="${k}"${k === lang ? ' selected' : ''}>${esc(name)}</option>`).join('')}</select></label>`;

function lobby(selected) {
  const st = { id: selected || prefs.get('game', 'standard'), fam: 'all', q: '', tc: prefs.get('tc', '5+0'), level: +prefs.get('level', 1), side: 'r', lobby: null };
  if (!byId(st.id)) st.id = 'standard';
  if (!TCS.some(x => x[0] === st.tc)) st.tc = '5+0';
  let all = (() => { try { return sessionStorage.getItem('chess.all'); } catch { return null; } })() === '1' || (!!selected && selected !== 'standard' && !FEATURED.includes(selected));
  const total = CATALOG.length + 1;
  app.innerHTML = `
<div class="lobby">
  <div class="lob-main">
    <header class="lob-top">
      <a class="mark" href="${ROOT}/">chess</a>
      <h1 class="lob-h">${esc(t('Fifty-two kinds of chess'))}</h1>
      <p class="lob-on" id="online"></p>
      ${langPicker()}
    </header>
    <div class="lob-quick">
      <button class="btn big online-only" type="button" id="quick-find">${esc(t('Find an opponent'))}</button>
      <a class="btn big ghost" href="${ROOT}/bot/standard?level=1">${esc(t('Play the computer'))}</a>
    </div>
    <section class="grp grp-top" data-fam="top" aria-labelledby="h-top">
      <h2 class="grp-h" id="h-top">${esc(t('Start here'))}</h2>
      <div class="tiles">
        ${mainTileHtml(byId('standard'))}
        ${FEATURED.map(id => tileHtml(byId(id))).join('')}
        <a class="crowd-tile online-only" href="${ROOT}/crowd" data-find="the crowd game vote everyone together ${esc(t('The crowd game').toLowerCase())}">
          <div class="crowd-mini" id="crowd-board"></div>
          <div class="crowd-words"><span class="crowd-name">${esc(t('The crowd game'))}</span><span class="crowd-live" id="crowd-live">${esc(t('Connecting…'))}</span><span class="crowd-go">${esc(t('Go and vote'))}</span></div>
        </a>
      </div>
      <div class="live" id="live-box" hidden><h3 class="live-h">${esc(t('Playing right now'))}</h3><div class="live-list" id="live"></div></div>
      <button class="btn more" type="button" id="more" aria-expanded="false">${esc(t('Show all {n} games', { n: total }))}</button>
    </section>
    <div class="lob-all" id="all">
      <div class="lob-tools">
        <input class="lob-search" id="search" type="search" placeholder="${esc(t('Search all {n} games', { n: total }))}" aria-label="${esc(t('Search the games'))}" autocomplete="off">
        <div class="tabs" role="group" aria-label="${esc(t('Show one family of games'))}">
          <button class="tab on" type="button" data-fam="all" aria-pressed="true">${esc(t('All'))}</button>
          ${FAMILIES.map(f => `<button class="tab" type="button" data-fam="${f.id}" aria-pressed="false">${esc(t(f.name))}</button>`).join('')}
        </div>
      </div>
      <p class="none" id="none" hidden></p>
      ${FAMILIES.map(f => `
      <section class="grp grp-${f.id}" data-fam="${f.id}" aria-labelledby="h-${f.id}">
        <h2 class="grp-h" id="h-${f.id}">${esc(t(f.name))}</h2>
        <div class="tiles">${inFam(f.id).map(tileHtml).join('')}</div>
      </section>`).join('')}
    </div>
    <footer class="lob-foot"><a href="${ROOT}/about">${esc(t('Where these games come from'))}</a></footer>
  </div>
  <aside class="panel" id="panel" aria-label="${esc(t('Play this game'))}"></aside>
</div>`;
  const root = app.querySelector('.lobby'), panel = app.querySelector('#panel');
  const tiles = [...app.querySelectorAll('.tile')];
  const allBox = app.querySelector('#all'), more = app.querySelector('#more');
  let waitEl = null, lastLobby = null;
  const showAll = on => {
    all = on;
    try { sessionStorage.setItem('chess.all', on ? '1' : '0'); } catch { /* fine */ }
    allBox.hidden = !on;
    more.textContent = on ? t('Show fewer games') : t('Show all {n} games', { n: total });
    more.setAttribute('aria-expanded', on ? 'true' : 'false');
  };
  showAll(all);
  more.onclick = () => { showAll(!all); if (all) allBox.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); };
  app.querySelector('#lang').onchange = e => setLang(e.target.value);

  const fillWait = () => {
    if (!waitEl || !lastLobby) return;
    const n = (lastLobby.waiting[st.id] || 0) + (lastLobby.waiting['*'] || 0);
    waitEl.textContent = n ? t('{n} people waiting for this game', { n }) : t('Nobody is waiting for this game yet. You can queue and play a bot in the meantime.');
  };

  function renderPanel() {
    const d = byId(st.id), rating = net.me?.ratings?.[d.id];
    panel.className = 'panel fam-' + d.family;
    panel.setAttribute('aria-label', t('Play {game}', { game: gameName(d) }));
    const back = h('a', 'panel-back', t('All games')); back.href = ROOT + '/';
    const head = h('div', 'panel-head'), words = h('div');
    const name = h('h2', 'panel-name', gameName(d)); name.tabIndex = -1;
    words.append(name, h('p', 'panel-blurb', gameBlurb(d)));
    const img = document.createElement('img');
    img.src = `${ROOT}/thumbs/${d.id}.svg`; img.alt = t('{game}: a diagram of the board', { game: gameName(d) }); img.className = 'panel-board';
    head.append(words, img);

    const how = h('button', 'btn how-open', t('How to play')); how.type = 'button';
    const guide = () => openGuide(st.id, { play: g => go(`${ROOT}/bot/${g}?level=${st.level}&side=${st.side}`) });
    how.onclick = guide;
    st.guide = guide;
    words.append(how);

    const block = (...kids) => { const b = h('div', 'go-block'); b.append(...kids); return b; };
    const kids = [back, head];
    if (!d.botOnly) {
      const find = h('button', 'btn big', t('Find an opponent')); find.type = 'button';
      find.onclick = () => startSeek(d.id, st.tc);
      const any = h('button', 'link any', t('Any game is fine')); any.type = 'button';
      any.onclick = () => startSeek('*', st.tc);
      const row = h('div', 'go-row go-mid'); row.append(find, any);
      waitEl = h('p', 'go-note');
      kids.push(block(chips(t('Time control'), TCS.map(([v, l]) => [v, t(l)]), st.tc, v => { st.tc = v; prefs.set('tc', v); }), row, waitEl));
      kids.at(-1).classList.add('online-only');
    } else {
      waitEl = null;
      kids.push(block(h('p', 'go-note', t('This one is played with the computer as your brain, or sharing a screen.'))));
    }
    const bot = h('button', 'btn big solid', t('Play the computer')); bot.type = 'button';
    bot.onclick = () => go(`${ROOT}/bot/${d.id}?level=${st.level}&side=${st.side}`);
    kids.push(block(
      chips(t('Strength'), LEVELS.map((l, i) => [i, t(l.name)]), st.level, v => { st.level = v; prefs.set('level', v); }),
      chips(t('Your side'), [['r', t('Either side')], [0, side(d.id, 0)], [1, side(d.id, 1)]], 'r', v => { st.side = v; }),
      bot));
    const friends = h('div', 'go-row');
    if (!d.botOnly) {
      const invite = h('button', 'btn ghost online-only', t('Make a link for a friend')); invite.type = 'button';
      invite.onclick = () => net.send({ t: 'invite', variant: d.id, tc: st.tc });
      friends.append(invite);
    }
    const local = h('button', 'btn ghost', t('Play on this screen')); local.type = 'button';
    local.onclick = () => go(`${ROOT}/local/${d.id}`);
    friends.append(local);
    kids.push(block(friends));

    if (COACH_GAMES.includes(d.id)) {
      const coach = h('button', 'btn ghost', t('Play with a coach')); coach.type = 'button';
      coach.onclick = () => go(`${ROOT}/coach/${d.id}?level=${st.level}&side=${st.side}`);
      const both = h('button', 'link', t('Coach me on both sides')); both.type = 'button';
      both.onclick = () => go(`${ROOT}/coach/${d.id}?vs=self`);
      const row = h('div', 'go-row'); row.append(coach, both);
      kids.push(block(row, h('p', 'go-note', t('Every move you make gets a rating. When you slip, the coach shows a better move and says why, and Hint helps on your turn. The coach uses the strength and side picked above.'))));
    }
    const nameRow = h('label', 'name-row online-only');
    nameRow.append(h('span', null, t('Playing as')));
    const input = h('input', 'name-in');
    input.maxLength = 20; input.value = net.me?.name || ''; input.placeholder = t('Your name');
    input.addEventListener('change', () => net.send({ t: 'rename', name: input.value }));
    st.nameInput = input;
    nameRow.append(input);
    kids.push(nameRow, h('p', 'go-note online-only', rating ? t('Your rating in this game is {n}.', { n: rating }) : t('Games you are matched into are rated, starting from 1500.')));
    panel.replaceChildren(...kids);
    panel.scrollTop = 0;
    fillWait();
  }

  const select = id => {
    const narrow = matchMedia('(max-width: 860px)').matches;
    if (id) { st.id = id; prefs.set('game', id); }
    root.classList.toggle('has-sel', !!id);
    title(id ? nameOf(id) : '');
    for (const x of tiles) { if (x.dataset.id === st.id) x.setAttribute('aria-current', 'true'); else x.removeAttribute('aria-current'); }
    renderPanel();
    if (id && narrow) panel.querySelector('.panel-name')?.focus({ preventScroll: true });
  };

  // Search and family filters work on the full list.
  const search = app.querySelector('#search'), none = app.querySelector('#none');
  const applyFilter = () => {
    const q = st.q.trim().toLowerCase();
    let shown = 0;
    for (const g of allBox.querySelectorAll('.grp')) {
      let any = false;
      for (const x of g.querySelectorAll('.tile')) {
        const hit = !q || x.dataset.find.includes(q);
        x.hidden = !hit;
        any = any || hit;
      }
      const on = any && (st.fam === 'all' || st.fam === g.dataset.fam);
      g.hidden = !on;
      if (on) shown++;
    }
    none.hidden = shown > 0;
    none.textContent = t('No game matches "{q}".', { q: st.q.trim() });
  };
  search.addEventListener('input', () => { st.q = search.value; applyFilter(); });
  search.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const first = [...allBox.querySelectorAll('.tile')].find(x => !x.hidden && !x.closest('.grp').hidden);
    if (first) go(`${ROOT}/play/${first.dataset.id}`);
  });
  app.querySelectorAll('.tab').forEach(tab => {
    tab.onclick = () => {
      st.fam = tab.dataset.fam;
      app.querySelectorAll('.tab').forEach(x => { const on = x === tab; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      applyFilter();
    };
  });
  const onKey = e => {
    if (e.key === '/' && !e.target.matches('input,select,textarea')) { e.preventDefault(); showAll(true); search.focus(); }
  };
  addEventListener('keydown', onKey);
  app.querySelector('#quick-find').onclick = () => startSeek('*', st.tc);

  // Live numbers.
  const liveEl = app.querySelector('#live'), liveBox = app.querySelector('#live-box'), onlineEl = app.querySelector('#online');
  const offLobby = net.on('lobby', msg => {
    lastLobby = msg;
    onlineEl.textContent = t('{n} people here', { n: msg.online });
    liveBox.hidden = !msg.live.length;
    liveEl.replaceChildren(...msg.live.map(g => {
      const a = h('a', 'live-row'); a.href = gameUrl(g.id);
      a.append(h('span', 'live-game', nameOf(g.variant)), h('span', 'live-names', t('{a} against {b}', { a: g.seats[0].name, b: g.seats[1].name })), h('span', 'live-tc', tcLabel(g.tc)));
      return a;
    }));
    app.querySelectorAll('[data-wait]').forEach(el => { const n = msg.waiting[el.dataset.wait] || 0; el.textContent = n ? t('{n} waiting', { n }) : ''; });
    fillWait();
  });
  net.send({ t: 'lobby', on: true });
  const offWelcome = net.on('welcome', m => { if (st.nameInput && document.activeElement !== st.nameInput) st.nameInput.value = m.name; });

  // The crowd's live board, right in the list.
  const boardHost = app.querySelector('#crowd-board'), liveLine = app.querySelector('#crowd-live');
  let mini = null, miniVariant = null;
  const offCrowd = net.on('crowd', msg => {
    if (msg.variant !== miniVariant) {
      mini?.destroy();
      miniVariant = msg.variant;
      mini = new Board2D(boardHost, getVariant(msg.variant), { flip: msg.side === 1, theme: 'diagram' });
      boardHost.style.setProperty('--ar', mini.lay.W / mini.lay.H);
    }
    const g = new Game(getVariant(msg.variant), msg.seed);
    for (const m of msg.moves) g.play(m);
    const lastM = msg.moves[msg.moves.length - 1];
    mini.render({ b: g.pos.b, last: lastM !== undefined && mF(lastM) < PASS ? [mF(lastM), mT(lastM)] : null, sel: -1, check: -1, targets: null, fog: null });
    const name = nameOf(msg.variant), sd = side(msg.variant, msg.side);
    if (msg.result) liveLine.textContent = t('{result}. Next game soon.', { result: resultText(msg.variant, msg.result) });
    else if (msg.thinking) liveLine.textContent = t('{game}. The computer is answering.', { game: name });
    else if (msg.voters) liveLine.textContent = `${name}. ${t('{n} votes in for {side}', { n: msg.voters, side: sd })}`;
    else liveLine.textContent = t('{game}. Everyone plays {side}, by vote. Waiting for a first vote.', { game: name, side: sd });
  });
  net.send({ t: 'crowdSub', on: true });

  current = {
    lobby: { select },
    cleanup: () => { removeEventListener('keydown', onKey); offLobby(); offWelcome(); offCrowd(); mini?.destroy(); net.send({ t: 'lobby', on: false }); net.send({ t: 'crowdSub', on: false }); },
  };
  select(selected);
  if (location.hash === '#how') st.guide();
}

window.__guideCheck = guideCheck; // lets the browser tests check every game has complete words

// ---------- the history, for anyone who wants to read it

function about() {
  title(t('The chess family'));
  app.className = 'home';
  const T = x => esc(t(x));
  app.innerHTML = `
<div class="mast">
  <div class="mosaic" aria-hidden="true">
    <img class="m-a" src="${ROOT}/img/libro-g.jpg" alt="">
    <div class="m-b tile-red"><img src="${ROOT}/thumbs/hex.svg" alt=""></div>
    <img class="m-c" src="${ROOT}/img/players-g.jpg" alt="">
    <div class="m-d tile-blue"><img src="${ROOT}/thumbs/xiangqi.svg" alt=""></div>
    <img class="m-e" src="${ROOT}/img/lewis-g.jpg" alt="">
    <div class="m-f tile-navy"><img src="${ROOT}/thumbs/shogi.svg" alt=""></div>
    <img class="m-g" src="${ROOT}/img/song-g.jpg" alt="">
    <div class="m-h tile-black"><img src="${ROOT}/thumbs/capablanca.svg" alt=""></div>
    <img class="m-i" src="${ROOT}/img/board-game-japan-g.jpg" alt="">
  </div>
  <header class="mast-nav">
    <a class="mark" href="${ROOT}/">chess</a>
    <nav class="mast-tab" aria-label="${T('Pages')}"><a href="${ROOT}/">${T('All games')}</a><a class="online-only" href="${ROOT}/crowd">${T('Crowd game')}</a></nav>
    ${langPicker()}
    <a class="btn nav-find" href="${ROOT}/">${T('Play')}</a>
  </header>
  <div class="mast-text">
    <div class="mast-side">
      <p class="stand">${T('Chess has cousins, and some are older than it is. These are the versions other places kept playing.')}</p>
      <div class="mast-acts"><a class="btn big" href="${ROOT}/">${T('Pick a game')}</a></div>
    </div>
    <h1 class="mast-h"><span class="ln"><span>${T('The chess')}</span></span><span class="ln"><span>${T('family')}</span></span></h1>
  </div>
</div>
<section class="ch ch-black" id="east">
  <div class="tree">
    <div class="tree-text">
      <h2 class="ch-h">${T('The family tree')}</h2>
      <p class="ch-line">${T('Chess grew out of chaturanga in India, reached Persia as shatranj and Europe after that. Other branches became xiangqi in China, shogi in Japan, janggi in Korea and makruk in Thailand.')}</p>
    </div>
    <figure class="tree-pic"><img src="${ROOT}/img/libro.jpg" alt="Two players at a chessboard in a 13th-century Spanish manuscript" loading="lazy" width="900" height="494"><figcaption>Libro de los juegos, Castile, 1283</figcaption></figure>
  </div>
  <div class="tiles tiles-wide">${inFam('east').map(tileHtml).join('')}</div>
  <div class="prints">
    <figure><img src="${ROOT}/img/players.jpg" alt="A chess game in a Renaissance painting, players and onlookers around a table" loading="lazy" width="1000" height="833"><figcaption>The Chess Players, Liberale da Verona, about 1475</figcaption></figure>
    <figure><img src="${ROOT}/img/lewis.jpg" alt="Carved ivory medieval chess pieces, a seated king in the middle" loading="lazy" width="1000" height="688"><figcaption>The Lewis chessmen, 12th century</figcaption></figure>
    <figure><img src="${ROOT}/img/song.jpg" alt="Song dynasty xiangqi pieces laid out in a museum case" loading="lazy" width="900" height="531"><figcaption>Song dynasty Chinese chess set, Luoyang Museum</figcaption></figure>
  </div>
</section>
<footer class="foot">
  <p class="foot-name" aria-hidden="true">chess</p>
  <div class="foot-row">
    <div class="foot-big"><a href="${ROOT}/">${T('All games')}</a><a class="online-only" href="${ROOT}/crowd">${T('Vote in the crowd game')}</a><a href="${ROOT}/bot/standard?level=1">${T('Play the computer')}</a></div>
    <div class="foot-cols">
      <div><h2 class="foot-h">${T('Families')}</h2>${FAMILIES.map(f => `<a href="${ROOT}/">${T(f.name)}</a>`).join('')}</div>
      <div><h2 class="foot-h">${T('Pictures')}</h2>
        <p>Libro de los juegos, Real Biblioteca de El Escorial, <a href="https://commons.wikimedia.org/wiki/File:Two_men_playing_chess_-_Libro_de_los_juegos.jpg" rel="noopener">public domain</a>.</p>
        <p>The Chess Players, Liberale da Verona, <a href="https://commons.wikimedia.org/w/index.php?curid=57670183" rel="noopener">CC0</a>.</p>
        <p>Lewis Chessmen, <a href="https://commons.wikimedia.org/w/index.php?curid=3938217" rel="noopener">CC BY 3.0</a>, via Wikimedia Commons.</p>
        <p>Song Chinese Chess Set, Gary Todd, <a href="https://commons.wikimedia.org/wiki/File:Song_Chinese_Chess_Set_(10234108945).jpg" rel="noopener">CC0</a>.</p>
        <p>Board game in Japan, 1910s, A. Davey, <a href="https://commons.wikimedia.org/w/index.php?curid=115477005" rel="noopener">CC BY 2.0</a>.</p>
      </div>
    </div>
  </div>
  <div class="foot-end"><span>${T('Pieces drawn for this site. Chinese and Japanese characters from Noto Serif (SIL OFL).')}</span><a href="${ROOT}/">${T('Back to the games')}</a></div>
</footer>`;
  app.querySelector('#lang').onchange = e => setLang(e.target.value);
}

await loadLang();
boardWords.level = t('Level {l}');
await setPieceSet(prefs.get('pieces', 'classic'));
net.start();
route();

// One websocket with automatic reconnect. Screens listen by message type.
const KEY = 'chess.pid';
// The site can be served from a folder of a static host, with the game server somewhere else (tools/build-pages.mjs).
export const ROOT = new URL('.', import.meta.url).pathname.replace(/\/$/, '');
const REMOTE = globalThis.document?.querySelector?.('meta[name=chess-server]')?.content || '';
// A static host has one file per page, so the open-ended addresses carry their id in the query there.
export const gameUrl = id => (REMOTE ? `${ROOT}/game?id=${id}` : `${ROOT}/game/${id}`);
export const joinUrl = code => (REMOTE ? `${ROOT}/join?id=${code}` : `${ROOT}/join/${code}`);
// If another host's server cannot be reached, the page drops the online controls and keeps the rest.
const cutOff = on => { if (REMOTE) document.documentElement.classList.toggle('cut-off', on); };

function storage(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
  } catch { /* private windows may refuse storage; the session still works */ }
  return null;
}

function newPid() {
  const a = new Uint8Array(18);
  crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/[+/=]/g, 'x');
}

export const net = {
  ws: null, me: null, listeners: new Map(), queue: [], connected: false, tries: 0,
  on(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(fn);
    return () => this.listeners.get(type).delete(fn);
  },
  emit(msg) { for (const fn of this.listeners.get(msg.t) || []) fn(msg); },
  send(msg) {
    if (this.connected) this.ws.send(JSON.stringify(msg));
    else this.queue.push(msg);
  },
  start() {
    const url = REMOTE || (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
    const ws = this.ws = new WebSocket(url);
    if (REMOTE) setTimeout(() => { if (!this.connected) cutOff(true); }, 5000); // a blocked address may never answer at all
    ws.onopen = () => {
      this.connected = true; this.tries = 0; cutOff(false);
      let pid = storage(KEY);
      if (!pid) { pid = newPid(); storage(KEY, pid); }
      ws.send(JSON.stringify({ t: 'hello', pid }));
      for (const m of this.queue.splice(0)) ws.send(JSON.stringify(m));
      this.emit({ t: 'open' });
    };
    ws.onmessage = e => {
      const msg = JSON.parse(e.data);
      if (msg.t === 'welcome') { this.me = msg; storage(KEY, msg.pid); }
      if (msg.t === 'named' && this.me) this.me.name = msg.name;
      this.emit(msg);
    };
    ws.onclose = () => {
      this.connected = false;
      if (this.tries >= 1) cutOff(true);
      this.emit({ t: 'close' });
      if (!this.parked) setTimeout(() => this.start(), Math.min(8000, 400 * 2 ** this.tries++));
    };
  },
};

// A page kept in the back/forward cache must not hold its socket open, or the server thinks you are still here.
addEventListener('pagehide', () => { net.parked = true; net.ws?.close(); });
addEventListener('pageshow', e => { if (e.persisted) { net.parked = false; net.start(); } });

window.__net = net; // what the browser tests use to drop the connection

export const prefs = {
  get(key, fallback) { const v = storage('chess.' + key); return v === null ? fallback : v; },
  set(key, value) { storage('chess.' + key, String(value)); },
};

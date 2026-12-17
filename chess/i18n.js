// The site's own words in a few languages. The language comes from a saved choice, else from the browser's
// language if we have it, else from the device's time zone (someone in Israel gets Hebrew), else English.
// Nothing is looked up anywhere: the time zone is already on the device.
import { prefs } from './net.js';

export const LANGS = [['en', 'English', 'ltr'], ['he', 'עברית', 'rtl'], ['ar', 'العربية', 'rtl'], ['ru', 'Русский', 'ltr']];
const ZONES = {
  he: ['Asia/Jerusalem', 'Asia/Tel_Aviv', 'Israel'],
  ar: ['Asia/Riyadh', 'Asia/Dubai', 'Asia/Qatar', 'Asia/Bahrain', 'Asia/Kuwait', 'Asia/Muscat', 'Asia/Aden', 'Asia/Baghdad', 'Asia/Amman', 'Asia/Beirut',
    'Asia/Damascus', 'Asia/Gaza', 'Asia/Hebron', 'Africa/Cairo', 'Africa/Tripoli', 'Africa/Tunis', 'Africa/Algiers', 'Africa/Casablanca', 'Africa/Khartoum', 'Africa/Nouakchott'],
  ru: ['Europe/Moscow', 'Europe/Kaliningrad', 'Europe/Samara', 'Europe/Volgograd', 'Europe/Kirov', 'Europe/Saratov', 'Europe/Ulyanovsk', 'Europe/Astrakhan', 'Europe/Minsk',
    'Asia/Yekaterinburg', 'Asia/Omsk', 'Asia/Novosibirsk', 'Asia/Barnaul', 'Asia/Tomsk', 'Asia/Novokuznetsk', 'Asia/Krasnoyarsk', 'Asia/Irkutsk', 'Asia/Chita',
    'Asia/Yakutsk', 'Asia/Khandyga', 'Asia/Vladivostok', 'Asia/Ust-Nera', 'Asia/Magadan', 'Asia/Sakhalin', 'Asia/Srednekolymsk', 'Asia/Kamchatka', 'Asia/Anadyr'],
};

export function detectLang() {
  const ours = LANGS.map(l => l[0]);
  // A browser set to one of our languages other than English is a deliberate choice; English is often just the default.
  for (const l of navigator.languages || [navigator.language || '']) {
    const k = String(l).slice(0, 2).toLowerCase();
    if (k === 'iw') return 'he';
    if (k !== 'en' && ours.includes(k)) return k;
  }
  let zone = '';
  try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { /* very old browsers */ }
  for (const [k, list] of Object.entries(ZONES)) if (list.includes(zone)) return k;
  return 'en';
}

export let lang = 'en';
let pack = null, guide = null;

export async function loadLang() {
  const saved = prefs.get('lang', '');
  lang = LANGS.some(l => l[0] === saved) ? saved : detectLang();
  if (lang !== 'en') {
    const guides = import(`./lang/guide-${lang}.js`).then(m => m.default, () => null); // without it the rules are in English
    try { pack = (await import(`./lang/${lang}.js`)).default; guide = await guides; } catch { lang = 'en'; pack = null; }
  }
  document.documentElement.lang = lang;
  document.documentElement.dir = dir();
}
export const dir = () => (LANGS.find(l => l[0] === lang) || LANGS[0])[2];
export function setLang(k) { prefs.set('lang', k); location.reload(); }

// t('Find an opponent'), t('{n} people here', { n }). A translation may be a function of the values, for plurals.
const EN = {
  '{n} people here': ({ n }) => (n === 1 ? 'Only you here right now' : `${n} people here`),
  '{n} waiting': ({ n }) => `${n} waiting`,
  '{n} people waiting for this game': ({ n }) => `${n} ${n === 1 ? 'person is' : 'people are'} waiting for this game now.`,
  '{n} votes': ({ n }) => `${n} ${n === 1 ? 'vote' : 'votes'}`,
  '{n} votes in for {side}': ({ n, side }) => `${n} ${n === 1 ? 'vote' : 'votes'} in for ${side}.`,
  'Checking {n} more moves': ({ n }) => `Checking ${n} more ${n === 1 ? 'move' : 'moves'}…`,
  '{n} seconds until the votes close': ({ n }) => `${n} seconds until the votes close`,
  '{n} seconds until the next game': ({ n }) => `${n} seconds until the next game`,
};
export function t(s, vars) {
  let out = pack?.s?.[s] ?? EN[s] ?? s;
  if (typeof out === 'function') return out(vars || {});
  if (vars) out = out.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  return out;
}
export const gameName = d => pack?.names?.[d.id] ?? d.name;
export const gameBlurb = d => pack?.blurbs?.[d.id] ?? d.blurb;
export const guideText = id => pack?.guide?.[id] || guide?.games?.[id] || null;
export const noteText = s => guide?.notes?.[s] ?? s;
// The game matters for a few names: shogi's horse is a promoted bishop, xiangqi's is the knight.
export const pieceName = (n, id) => pack?.pieces?.[`${id}:${n}`] ?? pack?.pieces?.[n] ?? n;

// ---------- the coach's sentences

const EN_COACH = {
  label: { best: 'Best', good: 'Good', inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' },
  counts: c => {
    const parts = [];
    const word = { best: ['best', 'best'], good: ['good', 'good'], inaccuracy: ['inaccuracy', 'inaccuracies'], mistake: ['mistake', 'mistakes'], blunder: ['blunder', 'blunders'] };
    for (const k of ['best', 'good', 'inaccuracy', 'mistake', 'blunder']) if (c[k]) parts.push(`${c[k]} ${word[k][c[k] === 1 ? 0 : 1]}`);
    return parts.join(', ');
  },
  clause: {
    mate: () => 'gives checkmate',
    takes: f => `takes the ${f.p} on ${f.sq}`,
    takesFree: f => `takes the undefended ${f.p} on ${f.sq}`,
    trades: f => (f.p === f.q ? `trades ${f.p}s` : `trades your ${f.p} for the ${f.q}`),
    promotes: f => `promotes to a ${f.p}`,
    castles: () => 'castles, tucking the king away and bringing a rook toward the middle',
    fork: f => `attacks the ${f.a} and the ${f.b} at once`,
    check: () => 'gives check',
    discovered: () => 'uncovers a check from another piece',
    attacks: f => `attacks the ${f.free ? 'undefended ' : ''}${f.p} on ${f.sq}`,
    escapes: f => `moves the ${f.p} out of danger`,
    protects: f => `protects the ${f.p} on ${f.sq}`,
    opens: f => `opens the ${f.file}-file${f.rook ? ' for your rook' : ''}`,
    develops: f => `brings the ${f.p} into play`,
    centre: () => 'takes space in the centre',
    quiet: f => `moves the ${f.p} to ${f.sq}`,
    wins: f => `wins the ${f.p} on ${f.sq}`,
    keepsPair: () => 'keeps the bishop pair',
    mateIn: f => (f.n === 1 ? 'is checkmate' : `starts a forced mate in ${f.n}`),
    line: f => `keeps your pieces working better. The line runs ${f.line}`,
    hangs: f => `leaves the ${f.p} on ${f.sq} hanging`,
    loses: f => `lets ${f.side} win the ${f.p} on ${f.sq}`,
    still: f => `leaves the ${f.p} on ${f.sq} under attack`,
    allowsMate: f => (f.n === 1 ? `lets ${f.side} give mate` : `lets ${f.side} force mate in ${f.n}`),
    earlyQueen: () => 'brings the queen out early, where it can be chased',
    noCastle: () => 'gives up the right to castle',
  },
  and: (a, b) => `${a} and ${b}`,
  it: c => `It ${c}.`,
  yours: c => `Your move ${c}.`,
  better: san => `Better was ${san}.`,
  onlyMove: 'It was the only legal move.',
  stillWinning: 'You are still winning, but that was quicker.',
  hint: (f, them) => {
    const clue = {
      mateClue: 'It has a checkmate.',
      captureClue: 'It can take something.',
      checkClue: 'It can give check.',
      castleClue: 'Think about where your king is safest.',
      region: c => `It has a good square ${c.side === 'centre' ? 'in the middle' : c.side === 'kingside' ? "on the king's side" : "on the queen's side"}${c.deep ? `, in ${them}'s half` : ''}.`,
    }[f.clue.k];
    return `Look at your ${f.p} on ${f.sq}. ${typeof clue === 'function' ? clue(f.clue) : clue}`;
  },
};

export const coachWords = () => pack?.coach || EN_COACH;

// One fact as a sentence; two facts joined into one sentence.
export function sayIt(facts, extra = {}) {
  const W = coachWords(), cl = facts.filter(Boolean).slice(0, 2).map(f => W.clause[f.k]({ ...extra, ...f }));
  if (!cl.length) return '';
  return W.it(cl.length === 2 ? W.and(cl[0], cl[1]) : cl[0]);
}
export function sayYours(fact, extra = {}) {
  const W = coachWords();
  return fact ? W.yours(W.clause[fact.k]({ ...extra, ...fact })) : '';
}

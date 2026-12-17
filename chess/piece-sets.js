// Other looks for the six standard pieces, drawn for this site in the same 100×100 box as the classic set.
// Any piece a set does not draw (fairy pieces, xiangqi, shogi) keeps its usual art.

const LINE = ['#14141a', '#fbfaf5'], SW = [3.2, 2.4];

// ---------- wizards: a tower, an owl, a dragon, and robed figures

function wizards(col) {
  const robe = col ? '#3b2a6e' : '#f3ead2', trim = col ? '#c9cbe0' : '#c8961e', hat = col ? '#8a7fd0' : '#2f43f0';
  const glow = col ? '#8fe3ff' : '#ff3b1f', skin = '#f1c9a5', line = LINE[col], sw = SW[col];
  const g = body => `<g stroke="${line}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round">${body}</g>`;
  const base = (x, w) => `<rect x="${x}" y="84" width="${w}" height="10" rx="2" fill="${robe}"/><path d="M${x + 4} 89H${x + w - 4}" fill="none" stroke="${trim}" stroke-width="2.4"/>`;
  return {
    P: g(`${base(26, 48)}<path d="M50 20C44 26 34 36 34 52L27 84H73L66 52C66 36 56 26 50 20Z" fill="${robe}"/>
      <ellipse cx="50" cy="47" rx="9" ry="10" fill="#14141a"/><path d="M36 66H64" fill="none" stroke="${trim}"/>
      <path d="M63 62L79 44" fill="none" stroke="${trim}" stroke-width="3.4"/><circle cx="80" cy="43" r="3.6" fill="${glow}"/>`)
      + `<circle cx="46" cy="47" r="1.8" fill="${glow}"/><circle cx="54" cy="47" r="1.8" fill="${glow}"/>`,
    N: g(`${base(22, 58)}<path d="M30 84C30 70 36 62 42 56L24 58C16 58 12 52 14 46L22 40C26 30 34 24 44 22L48 9L55 20L63 11L65 24C75 30 81 44 79 60L77 84Z" fill="${robe}"/>
      <path d="M79 38L88 43L79 48ZM80 53L89 58L80 63ZM79 68L87 73L78 76Z" fill="${trim}"/>
      <path d="M14 50Q24 55 35 52" fill="none"/><circle cx="36" cy="36" r="4" fill="${glow}"/>`)
      + `<path d="M36 33V39" stroke="#14141a" stroke-width="1.8"/><circle cx="19" cy="47" r="1.8" fill="${line}"/>`,
    B: g(`${base(24, 52)}<path d="M29 42L31 26L41 35ZM71 42L69 26L59 35Z" fill="${robe}"/><ellipse cx="50" cy="60" rx="22" ry="25" fill="${robe}"/>
      <path d="M40 33L50 8L60 33Z" fill="${hat}"/><path d="M37 33H63" fill="none"/>
      <circle cx="41" cy="49" r="8.5" fill="${col ? '#5a4a9a' : '#fffaf0'}"/><circle cx="59" cy="49" r="8.5" fill="${col ? '#5a4a9a' : '#fffaf0'}"/>
      <path d="M46 56H54L50 63Z" fill="${trim}"/><path d="M32 64Q35 77 46 81M68 64Q65 77 54 81" fill="none"/>`)
      + `<circle cx="41" cy="49" r="3.8" fill="#14141a"/><circle cx="59" cy="49" r="3.8" fill="#14141a"/><circle cx="42.4" cy="47.6" r="1.4" fill="${glow}"/><circle cx="60.4" cy="47.6" r="1.4" fill="${glow}"/>
      <path d="M50 14L51.4 18H55.6L52.2 20.4L53.5 24.4L50 22L46.5 24.4L47.8 20.4L44.4 18H48.6Z" fill="${trim}"/>`,
    R: g(`${base(24, 52)}<rect x="32" y="40" width="36" height="44" fill="${robe}"/><path d="M32 55H68M32 70H68M44 40V55M56 55V70M44 70V84" fill="none" stroke-width="1.8"/>
      <path d="M44 67V58A6 6 0 0 1 56 58V67Z" fill="${glow}"/><path d="M27 42L50 8L73 42Z" fill="${hat}"/>
      <path d="M50 8V1" fill="none"/><path d="M50 1L61 4.5L50 8Z" fill="${trim}"/>`),
    Q: g(`${base(22, 56)}<path d="M50 42C40 42 36 50 36 58L28 84H72L64 58C64 50 60 42 50 42Z" fill="${robe}"/><path d="M36 74H64" fill="none" stroke="${trim}"/>
      <circle cx="50" cy="40" r="8.5" fill="${skin}"/><path d="M41 37Q37 50 40 57M59 37Q63 50 60 57" fill="none" stroke="${trim}" stroke-width="3.4"/>
      <ellipse cx="50" cy="32" rx="20" ry="4.5" fill="${hat}"/><path d="M40 31L57 3L61 31Z" fill="${hat}"/><circle cx="70" cy="64" r="6.5" fill="${glow}"/>`)
      + `<path d="M53 15L54.3 18.7H58.2L55 21L56.2 24.7L53 22.4L49.8 24.7L51 21L47.8 18.7H51.7Z" fill="${trim}"/>`,
    K: g(`${base(20, 60)}<path d="M50 44C38 44 34 52 34 60L26 84H74L66 60C66 52 62 44 50 44Z" fill="${robe}"/><path d="M34 76H66" fill="none" stroke="${trim}"/>
      <path d="M74 44V88" fill="none" stroke="${trim}" stroke-width="3.8"/><path d="M74 27L80 36L74 45L68 36Z" fill="${glow}"/>
      <circle cx="50" cy="40" r="8.5" fill="${skin}"/><path d="M41 42Q50 74 59 42Z" fill="#f4f4f6"/>
      <ellipse cx="50" cy="33" rx="22" ry="5" fill="${hat}"/><path d="M38 32L52 2L62 32Z" fill="${hat}"/>
      <path d="M38 31L41 24L45 29L50 22L55 29L59 24L62 31Z" fill="${trim}"/>`),
  };
}

// ---------- robots: boxes, lights and treads

function robots(col) {
  const body = col ? '#2c3140' : '#eef0f4', shade = col ? '#4a5166' : '#c5cad6', eye = col ? '#5fd7ff' : '#ff6a13';
  const line = LINE[col], sw = SW[col];
  const g = inner => `<g stroke="${line}" stroke-width="${sw}" stroke-linejoin="round">${inner}</g>`;
  const ball = (x, y, r = 3.8) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${eye}"/>`;
  return {
    P: g(`<path d="M50 30V20" fill="none"/>${ball(50, 18)}<rect x="34" y="30" width="32" height="24" rx="6" fill="${body}"/>
      <rect x="30" y="56" width="40" height="24" rx="4" fill="${shade}"/><rect x="24" y="80" width="52" height="13" rx="6.5" fill="${body}"/>`)
      + `${ball(43, 42, 3.4)}${ball(57, 42, 3.4)}<path d="M36 86.5H64" stroke="${line}" stroke-width="2" stroke-dasharray="3 4"/>`,
    N: g(`<rect x="22" y="84" width="58" height="10" rx="2" fill="${shade}"/>
      <path d="M30 84V70L40 58L22 56L16 46L24 30L40 22L44 12L52 20H64L74 34L78 52L76 84Z" fill="${body}"/>
      <path d="M64 22H72V30H64ZM72 34H80V42H72ZM74 46H82V54H74Z" fill="${shade}"/><path d="M18 48H32" fill="none"/>`)
      + `<rect x="31" y="32" width="9" height="6" fill="${eye}"/>`,
    B: g(`<rect x="26" y="84" width="48" height="10" rx="2" fill="${shade}"/><path d="M36 84L40 52H60L64 84Z" fill="${shade}"/>
      <path d="M34 52V36A16 16 0 0 1 66 36V52Z" fill="${body}"/><path d="M50 20V12" fill="none"/>${ball(50, 10, 3.6)}
      <path d="M40 66H60M39 74H61" fill="none" stroke-width="2"/>`)
      + `<rect x="40" y="35" width="20" height="6" rx="2" fill="${eye}"/>`,
    R: g(`<rect x="20" y="80" width="60" height="14" rx="7" fill="${shade}"/><rect x="26" y="40" width="48" height="40" rx="4" fill="${body}"/>
      <path d="M26 28H38V42H26ZM44 28H56V42H44ZM62 28H74V42H62Z" fill="${body}"/>`)
      + `<rect x="34" y="52" width="32" height="8" rx="2" fill="${eye}"/>${[30, 43, 57, 70].map(x => `<circle cx="${x}" cy="87" r="3" fill="${line}"/>`).join('')}`,
    Q: g(`<rect x="22" y="84" width="56" height="10" rx="2" fill="${shade}"/><path d="M30 84L36 56H64L70 84Z" fill="${body}"/>
      <rect x="44" y="50" width="12" height="8" fill="${shade}"/><circle cx="50" cy="38" r="15" fill="${body}"/>
      <ellipse cx="50" cy="15" rx="17" ry="5.5" fill="none" stroke="${eye}" stroke-width="4"/><path d="M36 70H64" fill="none" stroke-width="2"/>`)
      + `${ball(44, 38, 3.2)}${ball(56, 38, 3.2)}`,
    K: g(`<rect x="20" y="84" width="60" height="10" rx="2" fill="${shade}"/><rect x="18" y="58" width="9" height="18" rx="2" fill="${shade}"/><rect x="73" y="58" width="9" height="18" rx="2" fill="${shade}"/>
      <rect x="28" y="54" width="44" height="30" rx="4" fill="${body}"/><rect x="40" y="62" width="20" height="12" fill="${shade}"/>
      <rect x="32" y="26" width="36" height="26" rx="5" fill="${body}"/><path d="M40 26L35 14M50 26V8M60 26L65 14" fill="none"/>
      <path d="M40 45H60" fill="none"/>`)
      + `${ball(35, 13)}${ball(65, 13)}<path d="M50 2V14M44 8H56" stroke="${eye}" stroke-width="4" stroke-linecap="round"/>
      <rect x="38" y="33" width="8" height="6" fill="${eye}"/><rect x="54" y="33" width="8" height="6" fill="${eye}"/>${ball(45, 68, 2.2)}${ball(55, 68, 2.2)}`,
  };
}

// ---------- pixel: the standard pieces on a 16 × 16 grid

const GRIDS = {
  P: ['................', '................', '......oooo......', '.....offffo.....', '.....offsfo.....', '.....offffo.....', '......oooo......', '.....offffo.....',
    '......offo......', '......offo......', '.....offffo.....', '....offffffo....', '...offffffffo...', '...oaaaaaaaao...', '...oooooooooo...', '................'],
  R: ['................', '..ooo.oooo.ooo..', '..ofo.offo.ofo..', '..ofoooffooofo..', '..offffffffffo..', '...offffffffo...', '....offffffo....', '....offsfffo....',
    '....offffffo....', '....offfsffo....', '....offffffo....', '...offffffffo...', '..offffffffffo..', '..oaaaaaaaaaao..', '..oooooooooooo..', '................'],
  N: ['................', '.......oo.oo....', '......offoffo...', '.....offffffo...', '....offaffffso..', '...offffffffso..', '..offfffffffso..', '..offoooofffso..',
    '..ooo...offfso..', '.......offffso..', '......offffffso.', '....offffffffo..', '..offffffffffo..', '..oaaaaaaaaaao..', '..oooooooooooo..', '................'],
  B: ['................', '.......oo.......', '......offo......', '......offo......', '.....offffo.....', '....offaaffo....', '....offaaffo....', '.....offffo.....',
    '......oooo......', '.....offffo.....', '......offo......', '.....offffo.....', '...offffffffo...', '...oaaaaaaaao...', '...oooooooooo...', '................'],
  Q: ['................', '...o...oo...o...', '..oao.oaao.oao..', '..ofoooffooofo..', '..offffffffffo..', '...offffffffo...', '...oaaaaaaaao...', '....offffffo....',
    '.....offffo.....', '.....offffo.....', '....offffffo....', '...offffffffo...', '..offffffffffo..', '..oaaaaaaaaaao..', '..oooooooooooo..', '................'],
  K: ['.......oo.......', '......oaao......', '.......oo.......', '....oo.oo.oo....', '...ofooffoofo...', '...offffffffo...', '...oaaaaaaaao...', '....offffffo....',
    '.....offffo.....', '.....offffo.....', '....offffffo....', '...offffffffo...', '..offffffffffo..', '..oaaaaaaaaaao..', '..oooooooooooo..', '................'],
};

function pixel(col) {
  const ink = { o: LINE[col], f: col ? '#1e1e2a' : '#f4f2ea', s: col ? '#44445e' : '#c9c4b2', a: col ? '#ffc400' : '#ff3b1f' };
  const out = {};
  for (const [k, rows] of Object.entries(GRIDS)) {
    const paths = { o: '', f: '', s: '', a: '' };
    rows.forEach((row, y) => {
      for (let x = 0; x < 16;) {
        const ch = row[x];
        let w = 1;
        while (x + w < 16 && row[x + w] === ch) w++;
        if (paths[ch] !== undefined) paths[ch] += `M${x} ${y}h${w}v1h${-w}z`;
        x += w;
      }
    });
    out[k] = `<g transform="translate(2 2) scale(6)" shape-rendering="crispEdges">${['o', 'f', 's', 'a'].map(c => `<path d="${paths[c]}" fill="${ink[c]}"/>`).join('')}</g>`;
  }
  return out;
}

// ---------- stone: an army of statues. These are pictures, so they are only fetched when somebody picks the set.

let stoneArt = null;
export const loadSet = async k => { if (k === 'stone' && !stoneArt) stoneArt = (await import('./stone-art.js')).default; };
function stone(col) {
  const out = {};
  for (const [k, pics] of Object.entries(stoneArt)) out[k] = `<image href="${pics[col]}" x="-3" y="-4" width="106" height="106"/>`;
  return out;
}

const DRAW = { wizards, robots, pixel, stone };
const memo = new Map();
export const SET_NAMES = { classic: 'Classic', wizards: 'Wizards', robots: 'Robots', pixel: 'Pixel', stone: 'Stone army' };
export const SET_PIECES = ['K', 'Q', 'R', 'B', 'N', 'P'];

// The markup for one piece in a set, or null if the set leaves that piece to the classic art.
export function setPiece(set, art, col) {
  const draw = DRAW[set];
  if (!draw || (set === 'stone' && !stoneArt) || !SET_PIECES.includes(art)) return null;
  const k = set + col;
  if (!memo.has(k)) memo.set(k, draw(col));
  return memo.get(k)[art] || null;
}

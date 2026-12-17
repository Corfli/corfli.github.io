// Every game on the site, as data. The engine in core.js reads these.
import { Variant, squareGeo, cubeGeo, hexGeo } from './core.js';

// ---------- move atoms

const O = [[1, 0], [-1, 0], [0, 1], [0, -1]], D = [[1, 1], [1, -1], [-1, 1], [-1, -1]], A8 = [...O, ...D];
const N8 = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const lp = (vs, o = {}) => vs.map(v => ({ k: 0, v, ...o }));
const rd = (vs, o = {}) => vs.map(v => ({ k: 1, v, ...o }));
const cn = (vs, o = {}) => vs.map(v => ({ k: 2, v, ...o }));
const gh = (vs, o = {}) => vs.map(v => ({ k: 3, v, ...o }));

const pawnAtoms = ({ dbl = (c, col, g) => g.rank(c, col) === 1 } = {}) => [
  ...lp([[0, 1]], { cap: 0 }),
  ...lp([[1, 1], [-1, 1]], { mov: 0 }),
  ...(dbl ? [{ k: 0, v: [0, 2], block: [[0, 1]], cap: 0, dbl: 1, from: dbl }] : []),
];

const lastRank = (c, col, g) => g.rank(c, col) === g.h - 1;

const Pawn = (to = 'QRBN', o = {}) => ({ name: 'Pawn', pawn: 1, val: 100, art: 'P', atoms: pawnAtoms(o), promo: to ? { to: Array.isArray(to) ? to : to.split('') } : null });
const Knight = { name: 'Knight', val: 320, art: 'N', minor: 1, atoms: lp(N8) };
const Bishop = { name: 'Bishop', val: 340, art: 'B', minor: 1, atoms: rd(D) };
const Rook = { name: 'Rook', val: 500, art: 'R', atoms: rd(O) };
const Queen = { name: 'Queen', val: 950, art: 'Q', cw: 8, atoms: rd(A8) };
const King = { name: 'King', royal: 1, val: 0, art: 'K', atoms: lp(A8) };
const Archbishop = { name: 'Archbishop', val: 820, art: 'A', atoms: [...rd(D), ...lp(N8)] };
const Chancellor = { name: 'Chancellor', val: 880, art: 'C', atoms: [...rd(O), ...lp(N8)] };
const Amazon = { name: 'Amazon', val: 1250, art: 'Z', cw: 8, atoms: [...rd(A8), ...lp(N8)] };
const Grasshopper = { name: 'Grasshopper', val: 170, art: 'G', atoms: gh(A8) };
const Mann = { name: 'Mann', val: 260, art: 'E', atoms: lp(A8) };
const Wazir = { name: 'Wazir', val: 130, art: 'W', atoms: lp(O) };
const Ferz = { name: 'Ferz', val: 140, art: 'F', atoms: lp(D) };
const Alfil = { name: 'Alfil', val: 130, art: 'L', atoms: lp([[2, 2], [2, -2], [-2, 2], [-2, -2]]) };

const std = () => ({ P: Pawn(), N: Knight, B: Bishop, R: Rook, Q: Queen, K: King });
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const CHESS_RULES = { material: true };

// ---------- catalogue

const list = [];
const add = d => { list.push({ board: 'checker', ...d }); };

const west = (id, name, family, blurb, how, extra = {}) => add({
  id, name, family, blurb, how, geo: squareGeo(8, 8), pieces: std(), fen: START, ...extra,
  rules: { ...(extra.rules || CHESS_RULES) },
});

// ---- plain chess

west('standard', 'Chess', 'chess', 'The one everybody knows.',
  ['White moves first, then you take turns. You capture by landing on an enemy piece.',
   'Check means your king is under attack, and you must get out of it straight away. Checkmate is a check with no way out.',
   'Castling: once per game, your king moves two squares toward a rook that has not moved, and the rook hops over it. Nothing may stand between them, and the king may not be in check, pass through an attacked square or land on one.',
   'En passant: if an enemy pawn steps two squares and lands right beside your pawn, your next move may capture it as if it had stepped only one.',
   'Promotion: a pawn that reaches the far rank becomes a queen, rook, bishop or knight, and you choose which.',
   'The game is drawn by stalemate (no legal move, but not in check), by the same position three times, by fifty moves without a capture or pawn move, or when neither side has enough pieces to mate.'],
  { bot3d: true });

west('chess960', 'Chess960', 'chess', 'Your back rank is shuffled, so opening books are useless.',
  ['The pieces on the back rank start in one of 960 shuffled orders, the same for both sides.', 'Bishops stay on opposite colours and the king stays between the rooks.', 'Castling ends on the usual squares, wherever the king and rook began.'],
  { fen: seed => fen960(seed % 960), seeded: true });

west('handbrain', 'Hand and brain', 'chess', 'A bot names the piece. You choose the move.',
  ['Normal chess, with a bot as your brain.', 'Each turn the bot names a piece type and you have to move one of those.', 'You can only play this against the computer or a friend sharing the screen.'],
  { botOnly: true, handBrain: true });

// ---- rules that bite

west('crazyhouse', 'Crazyhouse', 'rules', 'What you capture joins your army.',
  ['A captured piece goes to your hand. Instead of moving, you may drop one onto any empty square.', 'Pawns cannot be dropped on the first or last rank.', 'A promoted piece turns back into a pawn when captured.'],
  { hand: true, pieces: { P: { ...Pawn(['Q~', 'R~', 'B~', 'N~']), dropZone: (c, col, g) => g.rank(c, col) > 0 && g.rank(c, col) < g.h - 1 }, N: Knight, B: Bishop, R: Rook, Q: Queen, K: King,
    'Q~': { ...Queen, demote: 'P', val: 900 }, 'R~': { ...Rook, demote: 'P', val: 460 }, 'B~': { ...Bishop, demote: 'P', val: 300, minor: 0 }, 'N~': { ...Knight, demote: 'P', val: 280, minor: 0 } },
    rules: { handCapture: true }, fifty: 0 });

west('atomic', 'Atomic', 'rules', 'Every capture is an explosion.',
  ['A capture destroys the capturing piece, the captured piece, and every non-pawn piece next to them.', 'Blow up the enemy king to win. You may never blow up your own.', 'Kings cannot capture, and kings standing next to each other cannot give check.'],
  { rules: { atomic: true } });

west('koth', 'King of the hill', 'rules', 'Get your king to the middle and you win.',
  ['Normal chess, plus one extra way to win: put your king on d4, e4, d5 or e5.', 'You still cannot walk into check.'],
  { rules: { hill: ['d4', 'e4', 'd5', 'e5'], ...CHESS_RULES } });

west('threecheck', 'Three-check', 'rules', 'Check the enemy king three times.',
  ['Normal chess, and giving a third check wins on the spot.'],
  { rules: { checks: 3, ...CHESS_RULES } });

west('antichess', 'Antichess', 'rules', 'You have to lose all your pieces.',
  ['If you can capture, you must.', 'The king is an ordinary piece here, with no check and no castling, and a pawn can promote to one.', 'You win by running out of pieces or having no move left.'],
  { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w - - 0 1', castling: false, negate: true,
    pieces: { P: Pawn(['Q', 'R', 'B', 'N', 'K']), N: Knight, B: Bishop, R: Rook, Q: Queen, K: { name: 'King', val: 200, art: 'K', atoms: lp(A8) } },
    rules: { forcedCapture: true, stalemate: 'win' } });

west('horde', 'Horde', 'rules', 'One army against thirty-six pawns.',
  ['White has 36 pawns and no king. Black has a normal army.', 'White wins by checkmate, Black by taking every pawn.', 'White pawns on the first rank may also step two squares.'],
  { fen: 'rnbqkbnr/pppppppp/8/1PP2PP1/PPPPPPPP/PPPPPPPP/PPPPPPPP/PPPPPPPP w kq - 0 1',
    pieces: { P: Pawn('QRBN', { dbl: (c, col, g) => g.rank(c, col) <= 1 }), N: Knight, B: Bishop, R: Rook, Q: Queen, K: King },
    rules: { captureAllWins: true } });

west('racingkings', 'Racing kings', 'rules', 'First king to the top wins. No checks allowed.',
  ['Both kings start on the bottom rank and race to the top.', 'You may not give check at all, and you may not move into one.', 'If White arrives and Black can arrive on the very next move, the game is a draw.'],
  { fen: '8/8/8/8/8/8/krbnNBRK/qrbnNBRQ w - - 0 1', castling: false,
    pieces: { N: Knight, B: Bishop, R: Rook, Q: Queen, K: King }, rules: { race: true } });

west('duck', 'Duck', 'rules', 'After every move, you have to move the duck.',
  ['After your normal move, put the duck on any other empty square. Nothing can land on it or pass through it.', 'There is no check. You win by capturing the king.', 'A player with no legal move wins.'],
  { fen: START, rules: { duck: true, kingCapture: true, stalemate: 'win' } });

west('fog', 'Fog of war', 'rules', 'You only see what your pieces can reach.',
  ['Enemy pieces are hidden unless one of your pieces could move to or capture on their square.', 'There is no check. You win by capturing the king.'],
  { hidden: true, rules: { kingCapture: true, stalemate: 'draw' } });

west('extinction', 'Extinction', 'rules', 'Wipe out one kind of piece.',
  ['You win if the enemy has none left of any one type: all pawns, both rooks, the queen, or the king.', 'There is no check and the king can be captured like anything else.', 'Pawns may promote to a king.'],
  { pieces: { P: Pawn(['Q', 'R', 'B', 'N', 'K']), N: Knight, B: Bishop, R: Rook, Q: Queen, K: { name: 'King', val: 300, art: 'K', atoms: lp(A8) } },
    rules: { extinction: true, stalemate: 'loss' } });

west('checkless', 'Checkless', 'rules', 'Check is forbidden, unless it is checkmate.',
  ['You may not give check unless that move also delivers mate.', 'Everything else is normal chess.'],
  { rules: { checkless: true, ...CHESS_RULES } });

west('monster', 'Monster', 'rules', 'White has a king and four pawns, but moves twice.',
  ['White starts with only a king and four pawns, and makes two moves every turn.', 'Black has a full army and moves once.', 'A check ends the turn immediately, and a king in check has to get out with the next move.'],
  { fen: 'rnbqkbnr/pppppppp/8/8/8/8/2PPPP2/4K3 w kq - 0 1', movesFor: (col) => (col === 0 ? 2 : 1), rules: { ...CHESS_RULES } });

west('marseillais', 'Marseillais', 'rules', 'Two moves every turn, for both sides.',
  ['White opens with one move, then each side plays two moves per turn.', 'A check ends the turn immediately, and a king in check has to get out with the next move.'],
  { movesFor: (col, tno) => (tno === 1 ? 1 : 2), rules: { ...CHESS_RULES } });

west('progressive', 'Progressive', 'rules', 'One move, then two, then three.',
  ['White plays one move, Black plays two, White plays three, and so on.', 'A check ends the turn immediately, and a king in check has to get out with the next move.'],
  { movesFor: (col, tno) => tno, fifty: 0, rules: { ...CHESS_RULES } });

west('circe', 'Circe', 'rules', 'Captured pieces go back to where they started.',
  ['A captured piece is reborn on its home square, or vanishes if that square is occupied.', 'Rooks, knights and bishops return to the home square of the colour they were captured on. Pawns return to their file.', 'Checkmate still wins, and it is a lot harder to arrange.'],
  { rebirth: chessRebirth, rules: { circe: true } });

west('kamikaze', 'Kamikaze', 'rules', 'Whatever captures dies with what it captured.',
  ['A capturing piece is removed along with its victim.', 'Kings therefore cannot capture.'],
  { rules: { kamikaze: true, ...CHESS_RULES } });

west('rifle', 'Rifle', 'rules', 'Captures are shots. The shooter stays put.',
  ['A capture removes the target, but the capturing piece does not move.', 'A pawn that shoots along the last rank does not promote.'],
  { rules: { rifle: true, ...CHESS_RULES } });

west('cannibal', 'Cannibal', 'rules', 'You become whatever you eat.',
  ['A capturing piece turns into the type it captured, so a queen that takes a pawn is now a pawn.', 'Kings stay kings.', 'A pawn that takes a piece stops being a pawn, while a pawn stuck on the last rank just stays there.'],
  { rules: { cannibal: true } });

// ---- different armies

west('amazon', 'Amazon', 'armies', 'The queen also moves like a knight.',
  ['Both queens are replaced by the amazon, which moves as a queen and as a knight.', 'Pawns promote to an amazon, rook, bishop or knight.'],
  { fen: 'rnbzkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBZKBNR w KQkq - 0 1', pieces: { P: Pawn('ZRBN'), N: Knight, B: Bishop, R: Rook, Z: Amazon, K: King } });

west('almost', 'Almost chess', 'armies', 'The queen moves like a rook and a knight.',
  ['Both queens are replaced by the chancellor, which moves as a rook and as a knight.', 'Without the bishop diagonals, the king is safer than you would expect.'],
  { fen: 'rnbckbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBCKBNR w KQkq - 0 1', pieces: { P: Pawn('CRBN'), N: Knight, B: Bishop, R: Rook, C: Chancellor, K: King } });

west('chigorin', 'Chigorin', 'armies', 'Knights against bishops.',
  ['White has four knights and a chancellor. Black has four bishops and a queen.', 'Each side promotes only to pieces from its own army.'],
  { fen: 'rbbqkbbr/pppppppp/8/8/8/8/PPPPPPPP/RNNCKNNR w KQkq - 0 1',
    pieces: { P: Pawn([['C', 'R', 'N'], ['Q', 'R', 'B']]), N: Knight, B: Bishop, R: Rook, Q: Queen, C: Chancellor, K: King } });

west('grasshopper', 'Grasshopper', 'armies', 'A rank of pieces that only move by hopping.',
  ['An extra rank of grasshoppers sits in front of the pawns.', 'A grasshopper moves along a queen line, must jump exactly one piece, and lands on the square right behind it.'],
  { fen: 'rnbqkbnr/gggggggg/pppppppp/8/8/PPPPPPPP/GGGGGGGG/RNBQKBNR w KQkq - 0 1',
    pieces: { P: Pawn('QRBNG', { dbl: (c, col, g) => g.rank(c, col) === 2 }), N: Knight, B: Bishop, R: Rook, Q: Queen, G: Grasshopper, K: King } });

west('knightmate', 'Knightmate', 'armies', 'You have to checkmate a knight.',
  ['The royal piece moves like a knight. The ordinary knights are replaced by manns, which step one square in any direction.', 'Everything else follows chess, without castling.'],
  { fen: 'rmbqkbmr/pppppppp/8/8/8/8/PPPPPPPP/RMBQKBMR w - - 0 1', castling: false,
    pieces: { P: Pawn('QRBM'), M: Mann, B: Bishop, R: Rook, Q: Queen, K: { name: 'Royal knight', royal: 1, val: 0, art: 'Y', atoms: lp(N8) } } });

west('hoppel', 'Hoppel-Poppel', 'armies', 'Knights capture like bishops, and bishops like knights.',
  ['Knights move as knights but capture along diagonals.', 'Bishops move as bishops but capture with a knight jump.'],
  { pieces: { P: Pawn(), N: { ...Knight, val: 340, minor: 0, atoms: [...lp(N8, { cap: 0 }), ...rd(D, { mov: 0 })] }, B: { ...Bishop, val: 330, minor: 0, atoms: [...rd(D, { cap: 0 }), ...lp(N8, { mov: 0 })] }, R: Rook, Q: Queen, K: King } });

west('berolina', 'Berolina', 'armies', 'Pawns move diagonally and capture straight ahead.',
  ['Pawns step diagonally forward, or two squares diagonally from their start.', 'They capture one square straight ahead. En passant still applies.'],
  { pieces: { N: Knight, B: Bishop, R: Rook, Q: Queen, K: King, P: { ...Pawn(), atoms: [
    ...lp([[1, 1], [-1, 1]], { cap: 0 }),
    ...lp([[0, 1]], { mov: 0 }),
    { k: 0, v: [2, 2], block: [[1, 1]], cap: 0, dbl: 1, from: (c, col, g) => g.rank(c, col) === 1 },
    { k: 0, v: [-2, 2], block: [[-1, 1]], cap: 0, dbl: 1, from: (c, col, g) => g.rank(c, col) === 1 },
  ] } } });

west('torpedo', 'Torpedo', 'armies', 'Pawns can always step two squares.',
  ['A pawn may move two squares from anywhere on the board, not just its first move.', 'En passant applies every time.'],
  { pieces: { P: Pawn('QRBN', { dbl: () => true }), N: Knight, B: Bishop, R: Rook, Q: Queen, K: King } });

west('pawnwars', 'Pawn wars', 'armies', 'First pawn to the far side wins.',
  ['Only kings and eight pawns each.', 'Reach the last rank with a pawn and you win on the spot.'],
  { fen: '4k3/pppppppp/8/8/8/8/PPPPPPPP/4K3 w - - 0 1', castling: false, pieces: { P: Pawn(''), K: King }, rules: { promoteWins: true } });

west('pocketknight', 'Pocket knight', 'armies', 'One spare knight in your pocket.',
  ['Each side starts with one extra knight in hand.', 'Once per game, instead of moving, you may drop it on any empty square.'],
  { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR[Nn] w KQkq - 0 1', hand: true, rules: { ...CHESS_RULES } });

west('placement', 'Placement', 'armies', 'You choose where your back rank goes.',
  ['The back ranks start empty and the pawns are in place.', 'Players take turns placing a piece on their own first rank until all are down, then play normally.', 'There is no castling.'],
  { fen: '8/pppppppp/8/8/8/8/PPPPPPPP/8[KQRRBBNNkqrrbbnn] w - - 0 1', hand: true, castling: false,
    dropZone: (c, col, g) => g.rank(c, col) === 0, rules: { placement: true, ...CHESS_RULES } });

// ---- other boards

add({ id: 'capablanca', name: 'Capablanca', family: 'boards', blurb: 'Ten files, plus two pieces that combine moves.',
  how: ['A 10×8 board with the archbishop (bishop + knight) and chancellor (rook + knight) added to each army.', 'Castling moves the king three squares.', 'Otherwise, chess.'],
  geo: squareGeo(10, 8), fen: 'rnabqkbcnr/pppppppppp/10/10/10/10/PPPPPPPPPP/RNABQKBCNR w KQkq - 0 1',
  castleTo: { kk: 8, kr: 7, qk: 2, qr: 3 },
  pieces: { P: Pawn('QCARBN'), N: Knight, A: Archbishop, B: Bishop, R: Rook, C: Chancellor, Q: Queen, K: King }, rules: { ...CHESS_RULES } });

add({ id: 'ten', name: 'Ten by ten', family: 'boards', blurb: 'A hundred squares and the same two extra pieces.',
  how: ['Both sides get an archbishop and a chancellor, on a 10×10 board.', 'Pawns start on the second rank and can step two squares on their first move.', 'There is no castling.'],
  geo: squareGeo(10, 10), fen: 'rnabqkbcnr/pppppppppp/10/10/10/10/10/10/PPPPPPPPPP/RNABQKBCNR w - - 0 1', castling: false,
  pieces: { P: Pawn('QCARBN'), N: Knight, A: Archbishop, B: Bishop, R: Rook, C: Chancellor, Q: Queen, K: King }, rules: { ...CHESS_RULES } });

add({ id: 'losalamos', name: 'Los Alamos', family: 'boards', blurb: 'Six by six and no bishops. Played by a computer in 1956.',
  how: ['A 6×6 board with no bishops.', 'Pawns never step two squares, so there is no en passant, and there is no castling.', 'Pawns promote to a queen, rook or knight.'],
  geo: squareGeo(6, 6), fen: 'rnqknr/pppppp/6/6/PPPPPP/RNQKNR w - - 0 1', castling: false,
  pieces: { P: Pawn('QRN', { dbl: null }), N: Knight, R: Rook, Q: Queen, K: King }, rules: { ...CHESS_RULES } });

add({ id: 'gardner', name: 'Gardner minichess', family: 'boards', blurb: 'Five by five. Every move matters.',
  how: ['A 5×5 board with one of each piece and five pawns.', 'Pawns never step two squares, and there is no castling.'],
  geo: squareGeo(5, 5), fen: 'rnbqk/ppppp/5/PPPPP/RNBQK w - - 0 1', castling: false,
  pieces: { P: Pawn('QRBN', { dbl: null }), N: Knight, B: Bishop, R: Rook, Q: Queen, K: King }, rules: { ...CHESS_RULES } });

add({ id: 'silverman', name: 'Silverman 4×5', family: 'boards', blurb: 'Four files, five ranks and very little room.',
  how: ['A king, a queen, two rooks and four pawns each, on a board four wide and five tall.', 'Pawns never step two squares.'],
  geo: squareGeo(4, 5), fen: 'rqkr/pppp/4/PPPP/RQKR w - - 0 1', castling: false,
  pieces: { P: Pawn('QR', { dbl: null }), R: Rook, Q: Queen, K: King }, rules: { ...CHESS_RULES } });

west('cylinder', 'Cylinder', 'boards', 'The a-file and the h-file touch.',
  ['The board wraps around: moving off the right edge brings you back on the left.', 'Bishops, rooks and queens can slide straight through the seam.', 'There is no castling.'],
  { geo: squareGeo(8, 8, { wrapX: true }), fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w - - 0 1', castling: false, rules: { ...CHESS_RULES } });

west('holes', 'Holes', 'boards', 'Each game the board loses four squares.',
  ['Four squares in the middle of the board are gone, in a pattern that is mirrored for fairness.', 'Pieces cannot land on a hole or pass over one, except by a knight jump.'],
  { fen: holesFen, seeded: true, rules: { ...CHESS_RULES } });

add({ id: 'hex', name: 'Hexagonal', family: 'boards', blurb: 'Ninety-one hexagons, three colours and three bishops.',
  how: ['The rules of Władysław Gliński’s game from 1936. Rooks move in six directions and bishops in six, each bishop keeping to one of three colours.', 'A knight jump is one step straight and one step diagonal.', 'Pawns move straight toward the far edge, capture at 60 degrees, and promote on the last cell of any file.', 'There is no castling.'],
  board: 'hex', geo: hexGeo(5), castling: false,
  layout: {
    w: { K: 'g1', Q: 'e1', R: 'c1 i1', N: 'd1 h1', B: 'f1 f2 f3', P: 'b1 c2 d3 e4 f5 g4 h3 i2 k1' },
    b: { K: 'g10', Q: 'e10', R: 'c8 i8', N: 'd9 h9', B: 'f11 f10 f9', P: 'b7 c7 d7 e7 f7 g7 h7 i7 k7' },
  },
  pieces: hexPieces(), rules: { ...CHESS_RULES } });

add({ id: 'raumschach', name: '3D chess', family: 'boards', blurb: 'Raumschach: five boards stacked in a real 5×5×5 cube.',
  how: ['The 1907 game by Ferdinand Maack, played on 125 cells across five levels.', 'Rooks move along straight lines, bishops along the diagonals of a face, and the unicorn along the space diagonals. The queen does all three.', 'Pawns go forward or up (Black: forward or down) and promote at the far rank of the far level.', 'There is no castling, and pawns never step two.'],
  board: 'cube', geo: cubeGeo(5, 5, 5), castling: false,
  layout: {
    w: { R: 'Aa1 Ae1', N: 'Ab1 Ad1', K: 'Ac1', B: 'Ba1 Bd1', U: 'Bb1 Be1', Q: 'Bc1', P: 'Aa2 Ab2 Ac2 Ad2 Ae2 Ba2 Bb2 Bc2 Bd2 Be2' },
    b: { R: 'Ea5 Ee5', N: 'Eb5 Ed5', K: 'Ec5', B: 'Da5 Dd5', U: 'Db5 De5', Q: 'Dc5', P: 'Ea4 Eb4 Ec4 Ed4 Ee4 Da4 Db4 Dc4 Dd4 De4' },
  },
  pieces: cubePieces(), rules: { ...CHESS_RULES } });

add({ id: 'jesonmor', name: 'Jeson Mor', family: 'boards', blurb: 'Nine knights each. Reach the middle, then leave it.',
  how: ['A traditional Mongolian game on a 9×9 board.', 'Both sides have nine knights and nothing else. You win by stepping onto the centre square and then moving off it again.', 'You also win by capturing every enemy knight.'],
  geo: squareGeo(9, 9), board: 'checker', fen: 'nnnnnnnnn/9/9/9/9/9/9/9/NNNNNNNNN w - - 0 1', castling: false, fifty: 0,
  pieces: { N: { ...Knight, val: 300, minor: 0, cw: 40 } }, rules: { center: 'e5', captureAllWins: true } });

// ---- the far side of the family

const palace = (lo, hi) => (c, col, g) => g.x[c] >= lo && g.x[c] <= hi && g.rank(c, col) <= 2;
const xqPal = palace(3, 5);
const noRiver = (c, col, g) => g.rank(c, col) <= 4;
const across = (c, col, g) => g.rank(c, col) >= 5;
const horse = lp([[1, 2]], { block: [[0, 1]] }).concat(lp([[-1, 2]], { block: [[0, 1]] }), lp([[1, -2]], { block: [[0, -1]] }), lp([[-1, -2]], { block: [[0, -1]] }), lp([[2, 1]], { block: [[1, 0]] }), lp([[2, -1]], { block: [[1, 0]] }), lp([[-2, 1]], { block: [[-1, 0]] }), lp([[-2, -1]], { block: [[-1, 0]] }));

add({ id: 'xiangqi', name: 'Chinese chess', family: 'east', board: 'xiangqi', blurb: 'Xiangqi. Cannons that jump, a river and a palace.',
  how: ['Pieces stand on the points, not the squares. Red moves first.', 'The general and advisors stay in the palace. Elephants cannot cross the river.', 'The horse is blocked by a piece directly next to it. The cannon moves like a rook but captures by jumping exactly one piece.', 'Generals may not face each other on an open file, and a player with no legal move loses.', 'Here, a position repeated three times is a draw.'],
  geo: squareGeo(9, 10), fen: 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1', castling: false, fifty: 120, colors: ['Red', 'Black'],
  pieces: {
    K: { name: 'General', royal: 1, art: 'xq:K', atoms: lp(O, { dest: xqPal }) },
    A: { name: 'Advisor', val: 180, art: 'xq:A', cw: 0, atoms: lp(D, { dest: xqPal }) },
    B: { name: 'Elephant', val: 180, art: 'xq:B', cw: 0, atoms: [[2, 2], [2, -2], [-2, 2], [-2, -2]].map(v => ({ k: 0, v, block: [[v[0] / 2, v[1] / 2]], dest: noRiver })) },
    N: { name: 'Horse', val: 400, art: 'xq:N', atoms: horse },
    R: { name: 'Chariot', val: 900, art: 'xq:R', cw: 10, atoms: rd(O) },
    C: { name: 'Cannon', val: 450, art: 'xq:C', cw: 8, atoms: cn(O) },
    P: { name: 'Soldier', val: 100, art: 'xq:P', pawnLike: 1, cw: 6, aw: 14, atoms: [...lp([[0, 1]]), ...lp([[1, 0], [-1, 0]], { from: across })] },
  }, rules: { flying: true, stalemate: 'loss' } });

const miniPal = palace(2, 4);
add({ id: 'minixiangqi', name: 'Mini xiangqi', family: 'east', board: 'minixq', blurb: 'Chinese chess on seven by seven, without the river.',
  how: ['A 7×7 board with no river, advisors or elephants.', 'Soldiers can always step sideways as well as forward.', 'The palace, the jumping cannon and the blockable horse all work as in Chinese chess.'],
  geo: squareGeo(7, 7), fen: 'rcnkncr/p1ppp1p/7/7/7/P1PPP1P/RCNKNCR w - - 0 1', castling: false, colors: ['Red', 'Black'],
  pieces: {
    K: { name: 'General', royal: 1, art: 'xq:K', atoms: lp(O, { dest: miniPal }) },
    N: { name: 'Horse', val: 400, art: 'xq:N', atoms: horse },
    R: { name: 'Chariot', val: 900, art: 'xq:R', cw: 10, atoms: rd(O) },
    C: { name: 'Cannon', val: 450, art: 'xq:C', cw: 8, atoms: cn(O) },
    P: { name: 'Soldier', val: 120, art: 'xq:P', pawnLike: 1, cw: 6, aw: 12, atoms: lp([[0, 1], [1, 0], [-1, 0]]) },
  }, rules: { flying: true, stalemate: 'loss' } });

const jgPal = xqPal;
const jgDiagCell = (c, col, g) => { // the five points on the palace diagonals, on both palaces
  const x = g.x[c], y = g.y[c];
  const on = (cx, cy) => (Math.abs(x - cx) === 1 && Math.abs(y - cy) === 1) || (x === cx && y === cy);
  return on(4, 1) || on(4, 8);
};
const jgOwnDiag = (c, col, g) => jgDiagCell(c, col, g) && jgPal(c, col, g);
const jgEnemyDiag = (c, col, g) => jgDiagCell(c, col, g) && g.rank(c, col) >= 7;
const elephantJ = [[[0, 1], [1, 2], [2, 3]], [[0, 1], [-1, 2], [-2, 3]], [[0, -1], [1, -2], [2, -3]], [[0, -1], [-1, -2], [-2, -3]], [[1, 0], [2, 1], [3, 2]], [[1, 0], [2, -1], [3, -2]], [[-1, 0], [-2, 1], [-3, 2]], [[-1, 0], [-2, -1], [-3, -2]]]
  .map(([a, b, v]) => ({ k: 0, v, block: [a, b] }));

add({ id: 'janggi', name: 'Janggi', family: 'east', board: 'janggi', blurb: 'Korean chess. You can pass, and the general lives mid-palace.',
  how: ['Blue moves first. The general and guards stay in the palace but may follow its diagonal lines.', 'Chariots and cannons can also follow palace diagonals.', 'A cannon must jump exactly one piece to move or to capture, and it cannot jump or capture another cannon.', 'The elephant moves one step straight then two diagonally, and any piece along the way blocks it.', 'You may pass unless you are in check. If both sides pass in a row, the game is a draw.'],
  geo: squareGeo(9, 10), fen: 'rnba1abnr/4k4/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/4K4/RNBA1ABNR w - - 0 1', castling: false, canPass: true, fifty: 120, colors: ['Blue', 'Red'],
  pieces: {
    K: { name: 'General', royal: 1, art: 'jg:K', atoms: [...lp(O, { dest: jgPal }), ...lp(D, { dest: jgOwnDiag, from: jgOwnDiag })] },
    A: { name: 'Guard', val: 200, art: 'jg:A', cw: 0, atoms: [...lp(O, { dest: jgPal }), ...lp(D, { dest: jgOwnDiag, from: jgOwnDiag })] },
    B: { name: 'Elephant', val: 300, art: 'jg:B', atoms: elephantJ },
    N: { name: 'Horse', val: 450, art: 'jg:N', atoms: horse },
    R: { name: 'Chariot', val: 1000, art: 'jg:R', cw: 10, atoms: [...rd(O), ...rd(D, { from: jgDiagCell, dest: jgDiagCell })] },
    C: { name: 'Cannon', val: 600, art: 'jg:C', cw: 6, atoms: [...cn(O, { mov: 1, noSame: 'C', jump: 1 }), ...cn(D, { from: jgDiagCell, dest: jgDiagCell, noSame: 'C', jump: 1 })] },
    P: { name: 'Soldier', val: 150, art: 'jg:P', pawnLike: 1, cw: 6, aw: 8, atoms: [...lp([[0, 1], [1, 0], [-1, 0]]), ...lp([[1, 1], [-1, 1]], { from: jgEnemyDiag, dest: jgEnemyDiag })] },
  }, rules: { stalemate: 'draw' } });

const goldSteps = [[0, 1], [1, 1], [-1, 1], [1, 0], [-1, 0], [0, -1]];
const shogiPieces = (zone, kinds = 'PLNSGBRK') => {
  const opt = (to, must) => ({ to: [to], optional: true, zone, must });
  const out = {};
  const dead = n => (c, col, g) => g.rank(c, col) >= g.h - n;
  const gold = { art: 'sg:G', val: 500, atoms: lp(goldSteps) };
  const hasDrop = (n) => ({ dropZone: (c, col, g) => g.rank(c, col) < g.h - n });
  if (kinds.includes('P')) {
    out.P = { name: 'Pawn', pawn: 0, val: 100, art: 'sg:P', cw: 4, aw: 6, atoms: lp([[0, 1]]), promo: opt('+P', dead(1)), ...hasDrop(1) };
    out['+P'] = { ...gold, name: 'Tokin', art: 'sg:+P', val: 520, demote: 'P' };
  }
  if (kinds.includes('L')) {
    out.L = { name: 'Lance', val: 300, art: 'sg:L', atoms: rd([[0, 1]]), promo: opt('+L', dead(1)), ...hasDrop(1) };
    out['+L'] = { ...gold, name: 'Promoted lance', art: 'sg:+L', val: 500, demote: 'L' };
  }
  if (kinds.includes('N')) {
    out.N = { name: 'Knight', val: 350, art: 'sg:N', atoms: lp([[1, 2], [-1, 2]]), promo: opt('+N', dead(2)), ...hasDrop(2) };
    out['+N'] = { ...gold, name: 'Promoted knight', art: 'sg:+N', val: 500, demote: 'N' };
  }
  if (kinds.includes('S')) {
    out.S = { name: 'Silver', val: 460, art: 'sg:S', atoms: lp([[0, 1], [1, 1], [-1, 1], [1, -1], [-1, -1]]), promo: opt('+S') };
    out['+S'] = { ...gold, name: 'Promoted silver', art: 'sg:+S', val: 500, demote: 'S' };
  }
  if (kinds.includes('G')) out.G = { ...gold, name: 'Gold', art: 'sg:G' };
  if (kinds.includes('B')) {
    out.B = { name: 'Bishop', val: 800, art: 'sg:B', atoms: rd(D), promo: opt('+B') };
    out['+B'] = { name: 'Horse', val: 1000, art: 'sg:+B', demote: 'B', atoms: [...rd(D), ...lp(O)] };
  }
  if (kinds.includes('R')) {
    out.R = { name: 'Rook', val: 950, art: 'sg:R', atoms: rd(O), promo: opt('+R') };
    out['+R'] = { name: 'Dragon', val: 1200, art: 'sg:+R', demote: 'R', atoms: [...rd(O), ...lp(D)] };
  }
  out.K = { name: 'King', royal: 1, art: 'sg:K', atoms: lp(A8) };
  return out;
};
const shogiZone = n => (c, col, g) => g.rank(c, col) >= g.h - n;

add({ id: 'shogi', name: 'Shogi', family: 'east', board: 'shogi', blurb: 'Japanese chess, where captured pieces change sides.',
  how: ['Sente, at the bottom, moves first.', 'A captured piece joins your hand, and you may drop it on almost any empty square instead of moving.', 'Most pieces may promote in the far three ranks. A pawn, lance or knight that would have nowhere left to go must promote.', 'You may not drop a pawn on a file that has one of your unpromoted pawns, or drop one to give checkmate.', 'Here, a position repeated four times is a draw.'],
  geo: squareGeo(9, 9), fen: 'lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - - 0 1', castling: false, hand: true, fifty: 0, promoFromToo: true, nifu: 'P', noDropMate: 'P', repeats: 4, colors: ['Sente', 'Gote'], showPawnLetter: true,
  pieces: shogiPieces(shogiZone(3)), rules: { handCapture: true, stalemate: 'loss' } });

add({ id: 'minishogi', name: 'Minishogi', family: 'east', board: 'shogi', blurb: 'Shogi on five by five, with no time to settle.',
  how: ['A 5×5 board and six pieces each: no knights, no lances.', 'The promotion zone is only the far rank.', 'Drops work as in shogi.'],
  geo: squareGeo(5, 5), fen: 'rbsgk/4p/5/P4/KGSBR w - - 0 1', castling: false, hand: true, fifty: 0, promoFromToo: true, nifu: 'P', noDropMate: 'P', repeats: 4, colors: ['Sente', 'Gote'], showPawnLetter: true,
  pieces: shogiPieces(shogiZone(1), 'PSGBRK'), rules: { handCapture: true, stalemate: 'loss' } });

add({ id: 'judkins', name: 'Judkins shogi', family: 'east', board: 'shogi', blurb: 'Shogi on six by six, with the knight back.',
  how: ['A 6×6 board with one each of pawn, knight, silver, gold, bishop and rook.', 'The promotion zone is the far two ranks.', 'Drops work as in shogi.'],
  geo: squareGeo(6, 6), fen: 'rbnsgk/5p/6/6/P5/KGSNBR w - - 0 1', castling: false, hand: true, fifty: 0, promoFromToo: true, nifu: 'P', noDropMate: 'P', repeats: 4, colors: ['Sente', 'Gote'], showPawnLetter: true,
  pieces: shogiPieces(shogiZone(2), 'PNSGBRK'), rules: { handCapture: true, stalemate: 'loss' } });

add({ id: 'makruk', name: 'Makruk', family: 'east', blurb: 'Thai chess, close to how the game once was.',
  how: ['The pawns start on the third rank, and promote to a met on reaching the sixth.', 'The met moves one square diagonally. The khon moves one square diagonally or one straight forward.', 'There is no castling and no en passant.', 'The counting rule for endgames is not used here. The usual fifty-move rule applies instead.'],
  geo: squareGeo(8, 8), fen: 'rnsmksnr/8/pppppppp/8/8/PPPPPPPP/8/RNSKMSNR w - - 0 1', castling: false,
  pieces: { P: { ...Pawn(''), atoms: pawnAtoms({ dbl: null }), promo: { to: ['M'], zone: (c, col, g) => g.rank(c, col) === 5 } }, N: Knight, S: { name: 'Khon', val: 300, art: 'S', atoms: lp([[0, 1], ...D]) }, R: Rook, M: { name: 'Met', val: 180, art: 'F', atoms: lp(D) }, K: King }, rules: {} });

add({ id: 'shatranj', name: 'Shatranj', family: 'east', blurb: 'The medieval Persian and Arab game.',
  how: ['The ferz steps one square diagonally. The alfil jumps exactly two squares diagonally.', 'Pawns never step two, and promote only to a ferz.', 'You also win by stalemating your opponent, or by leaving them with a bare king, unless they can bare yours on the next move.'],
  geo: squareGeo(8, 8), fen: 'rnakfanr/pppppppp/8/8/8/8/PPPPPPPP/RNAFKANR w - - 0 1', castling: false,
  pieces: { P: Pawn('F', { dbl: null }), N: Knight, A: { ...Alfil, art: 'L' }, R: Rook, F: Ferz, K: King }, rules: { stalemate: 'loss', bareKing: true } });

add({ id: 'courier', name: 'Courier', family: 'east', blurb: 'Twelve files wide, and played in Germany for 600 years.',
  how: ['A 12×8 board from medieval Germany. The courier moves as a modern bishop.', 'It also has the alfil, the ferz, the wazir (one step straight) and the mann (one step any way).', 'Pawns never step two, and promote to a ferz.', 'The game opens with four pawns and two ferzes already advanced, as it traditionally did.'],
  geo: squareGeo(12, 8), fen: 'rnebmk1wbenr/1ppppp1pppp1/6f5/p5p4p/P5P4P/6F5/1PPPPP1PPPP1/RNEBMK1WBENR w - - 0 1', castling: false,
  pieces: { P: Pawn('F', { dbl: null }), N: Knight, E: { ...Alfil, art: 'L' }, B: { ...Bishop, name: 'Courier' }, M: Mann, W: Wazir, F: Ferz, R: Rook, K: King }, rules: {} });

// ---------- helpers that need the catalogue's board shapes

function hexPieces() {
  const R = [[0, 1], [1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1]];
  const B = [[1, 1], [2, -1], [1, -2], [-1, -1], [-2, 1], [-1, 2]];
  const N = [[1, 2], [2, 1], [3, -1], [3, -2], [2, -3], [1, -3], [-1, -2], [-2, -1], [-3, 1], [-3, 2], [-2, 3], [-1, 3]];
  const startsW = 'b1 c2 d3 e4 f5 g4 h3 i2 k1'.split(' '), startsB = 'b7 c7 d7 e7 f7 g7 h7 i7 k7'.split(' ');
  const onStart = (c, col, g) => (col ? startsB : startsW).includes(g.name(c));
  return {
    P: { name: 'Pawn', pawn: 1, val: 100, art: 'P', cw: 4, aw: 9, promo: { to: ['Q', 'R', 'B', 'N'] }, atoms: [
      ...lp([[0, 1]], { cap: 0 }), ...lp([[1, 0], [-1, 1]], { mov: 0 }),
      { k: 0, v: [0, 2], block: [[0, 1]], cap: 0, dbl: 1, from: onStart },
    ] },
    N: { ...Knight, val: 300, minor: 0, atoms: lp(N) }, B: { ...Bishop, val: 300, minor: 0, atoms: rd(B) },
    R: { ...Rook, val: 550, atoms: rd(R) }, Q: { ...Queen, atoms: rd([...R, ...B]) },
    K: { ...King, atoms: lp([...R, ...B]) },
  };
}

function cubePieces() {
  const R = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const B = [];
  for (const a of [1, -1]) for (const b of [1, -1]) B.push([a, b, 0], [a, 0, b], [0, a, b]);
  const U = [];
  for (const a of [1, -1]) for (const b of [1, -1]) for (const c of [1, -1]) U.push([a, b, c]);
  const N = [];
  for (const [a, b] of [[1, 2], [2, 1]]) for (const sa of [1, -1]) for (const sb of [1, -1]) N.push([a * sa, b * sb, 0], [a * sa, 0, b * sb], [0, a * sa, b * sb]);
  const atFar = (c, col, g) => g.rank(c, col) === g.h - 1 && (col ? g.z[c] === 0 : g.z[c] === g.d - 1);
  return {
    P: { name: 'Pawn', pawn: 1, val: 100, art: 'P', cw: 6, aw: 12, promo: { to: ['Q', 'R', 'B', 'U', 'N'], zone: atFar }, atoms: [
      ...lp([[0, 1, 0], [0, 0, 1]], { cap: 0 }),
      ...lp([[1, 1, 0], [-1, 1, 0], [0, 1, 1], [1, 0, 1], [-1, 0, 1]], { mov: 0 }),
    ] },
    N: { ...Knight, atoms: lp(N) }, B: { ...Bishop, minor: 0, atoms: rd(B) }, U: { name: 'Unicorn', val: 300, art: 'U', atoms: rd(U) },
    R: { ...Rook, val: 500, atoms: rd(R) }, Q: { ...Queen, val: 1100, atoms: rd([...R, ...B, ...U]) },
    K: { ...King, atoms: lp([...R, ...B, ...U]) },
  };
}

function chessRebirth(V, piece, cell, col) {
  const g = V.geo, t = Math.abs(piece), y = col ? 7 : 0, letter = V.types[t].letter;
  if (V.isPawn[t]) return g.index(g.x[cell], col ? 6 : 1);
  const squareColor = (g.x[cell] + g.y[cell]) & 1;
  const pick = (a, b) => { const ca = (a + y) & 1; return g.index(ca === squareColor ? a : b, y); };
  if (letter === 'R') return pick(0, 7);
  if (letter === 'N') return pick(1, 6);
  if (letter === 'B') return pick(2, 5);
  if (letter === 'Q') return g.index(3, y);
  return -1;
}

// Scharnagl numbering, 0 to 959. 518 is the normal start.
function fen960(n) {
  const row = Array(8).fill(null);
  const free = () => row.map((v, i) => (v ? -1 : i)).filter(i => i >= 0);
  let q = n;
  row[((q % 4) * 2) + 1] = 'B'; q = (q / 4) | 0;
  row[(q % 4) * 2] = 'B'; q = (q / 4) | 0;
  row[free()[q % 6]] = 'Q'; q = (q / 6) | 0;
  const combos = [[0, 1], [0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]];
  const [a, b] = combos[q];
  const f = free();
  row[f[a]] = 'N'; row[f[b]] = 'N';
  const rest = free();
  row[rest[0]] = 'R'; row[rest[1]] = 'K'; row[rest[2]] = 'R';
  const back = row.join('');
  return `${back.toLowerCase()}/pppppppp/8/8/8/8/PPPPPPPP/${back} w KQkq - 0 1`;
}

// Four holes, mirrored through the centre: two chosen squares on ranks 3 and 4 and their reflections.
function holesFen(seed) {
  let x = (seed >>> 0) * 2654435761 >>> 0;
  const next = k => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return (x >>> 8) % k; };
  const rows = [Array(8).fill(0), Array(8).fill(0)]; // rank 3, rank 4
  const a = next(8), b = next(8);
  rows[0][a] = 1;
  rows[1][b] = 1;
  const toFen = r => { let s = '', e = 0; for (const v of r) { if (v) { if (e) s += e; e = 0; s += '*'; } else e++; } if (e) s += e; return s; };
  const r3 = toFen(rows[0]), r4 = toFen(rows[1]), r5 = toFen([...rows[1]].reverse()), r6 = toFen([...rows[0]].reverse());
  return `rnbqkbnr/pppppppp/${r6}/${r5}/${r4}/${r3}/PPPPPPPP/RNBQKBNR w KQkq - 0 1`;
}

// ---------- public

export const FAMILIES = [
  { id: 'chess', name: 'Chess', line: 'The game itself, with one twist or none.' },
  { id: 'rules', name: 'Rules that bite', line: 'Same pieces on the same board. The rules are out to get you.' },
  { id: 'armies', name: 'Different armies', line: 'Same rules, near enough. The pieces are not.' },
  { id: 'boards', name: 'Other boards', line: 'Wider, smaller, curved, hexagonal, or stacked in three dimensions.' },
  { id: 'east', name: 'The family tree', line: 'Chess has cousins, and they are older than it is.' },
];

const cache = new Map();
export const CATALOG = list;
export const byId = id => list.find(d => d.id === id);
export function getVariant(id) {
  let v = cache.get(id);
  if (!v) {
    const d = byId(id);
    if (!d) return null;
    v = new Variant(d);
    // Compute which sides have a royal piece before the first real game starts.
    v.start(1);
    cache.set(id, v);
  }
  return v;
}
export const colorNames = id => (byId(id)?.colors) || ['White', 'Black'];

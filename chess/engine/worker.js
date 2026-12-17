// Runs the bot off the main thread. It replays the game from its seed for each request.
// The coach sends { kind: 'analyse' } to a second copy of this worker, so its work never delays the bot.
import { Game } from './core.js';
import { getVariant } from './variants.js';
import { Bot, fogThink } from './bot.js';

const bots = new Map();
self.onmessage = e => {
  const { id, variant, seed, moves, level, brain, kind } = e.data;
  const V = getVariant(variant);
  let bot = bots.get(variant);
  if (!bot) { bot = new Bot(V); bots.set(variant, bot); }
  const g = new Game(V, seed);
  const hist = [g.pos.h];
  for (const m of moves) { g.play(m); hist.push(g.pos.h); }
  if (kind === 'analyse') {
    const { ms, depth, margin } = e.data;
    self.postMessage({ id, ...bot.analyse(g.pos, hist, { ms, depth, margin }) });
    return;
  }
  const res = V.d.hidden ? fogThink(bot, g.pos, level, hist) : bot.think(g.pos, level, hist);
  self.postMessage({ id, move: res.move, score: res.score, depth: res.depth, brain });
};

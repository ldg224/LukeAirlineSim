// The airlines that run themselves. What this can plug into is listed at the top of sim/systems.js, and what they do is in sim/living.js.
import { rivals } from './rivals.js';
import { firstDay, isLiving, lend, liveDay, marketNow } from '../living.js';

export const living = {
  data: ['living', 'living-routes', 'players', 'computer-airlines'],
  fill: (world, save, mine) => (mine ? firstDay(world, { ...save, living: mine }) : undefined),
  copy: (mine) => lend(mine),
  usable: (world, mine) => Number.isInteger(mine.day) && Number.isInteger(mine.began) && [mine.gone, mine.moves, mine.table].every(Array.isArray) && [mine.airlines, mine.awake].every((x) => x && typeof x === 'object'),
  daily(world, save, at, out) { if (isLiving(save)) liveDay(world, save, at, out); },
  market: (world, save, market, on) => (isLiving(save) ? marketNow(world, save, market, on, save.living.day) : market),
  // Said as soon as a player's airline comes or goes on a route, in the same words as for the others.
  tells: rivals.tells,
};

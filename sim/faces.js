// What the other airlines are called and look like for one saved airline: today's names, or the new ones once everything has started again (see sim/living.js).
// Both are in data/airlines.json. Everything asks airlineOf (sim/airlines.js) and gets whichever is right, because the world it is given already holds the right ones.
import { isLiving } from './living.js';
import { facesOf, inShared } from './players.js';

const after = new WeakMap(), before = new WeakMap(), worlds = new WeakMap();
// The airlines part of the world, for a saved airline. Without one, for the airline that is about to start.
export function airlinesFor(world, save) {
  const today = before.get(world.airlines) ?? world.airlines; if (save ? inShared(save) : world.living.on && world.players?.on) return withPlayers(today, save ? save.living.faces ?? '' : world.met?.faces ?? '', save ? facesOf(save) : world.met ?? { here: [], gone: [] });
  if (!(save ? isLiving(save) : world.living.on)) return today;
  if (!after.has(today)) { const then = { ...today, airlines: today.airlines.map(({ after: face, symbol: _, ...airline }) => ({ ...airline, ...face, square: airline.id })) }; after.set(today, then); before.set(then, today); }
  return after.get(today);
}
// The airlines of real players, in place of the ones that run themselves. key changes when any of their faces does. gone are the ones that have closed, which can still be named. world.met has them for somebody who has no airline yet.
const shared = new Map();
function withPlayers(today, key, { here, gone }) {
  if (!shared.has(key)) { if (shared.size > 2 + 2) shared.clear(); shared.set(key, new WeakMap()); } const by = shared.get(key);
  if (!by.has(today)) { const then = { ...today, airlines: here, gone }; by.set(today, then); before.set(then, today); } return by.get(today);
}
// The whole world for an airline that isn't the open one, such as another of the player's own.
export function worldFor(world, save) {
  const airlines = airlinesFor(world, save); if (airlines === world.airlines) return world;
  if (worlds.get(world)?.airlines !== airlines) worlds.set(world, { ...world, airlines }); return worlds.get(world);
}

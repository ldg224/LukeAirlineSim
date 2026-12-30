// Freight. What this can plug into is listed at the top of sim/systems.js.
import { flightKey, freightOn, rateShare } from '../cargo.js';
import { DAY, WEEK } from '../clock.js';
import { routeId } from '../demand.js';

export const cargo = {
  data: ['cargo'],
  // Percent of the usual rate: base for every route, rates for one route, flights for one flight by number and day. Nothing means the one above it.
  fill: (world, save, mine) => ({ rates: {}, base: 100, flights: {}, ...mine }),
  usable: (world, mine) => Boolean(mine.rates) && [mine.base ?? 100, ...Object.values(mine.rates), ...Object.values(mine.flights ?? {})].every((v) => Number.isFinite(v) && v >= world.cargo.rate.least && v <= world.cargo.rate.most),
  // A flight keeps the rate it left with, and is forgotten once it is well behind us.
  left(world, save, f) { const mine = save.cargo; if (mine?.flights) mine.flights[flightKey(f.number, f.day)] = rateShare(save, routeId(f.from, f.to), f.number, f.day) * 100; },
  daily(world, save, at) { const mine = save.cargo; if (mine?.flights) for (const key of Object.keys(mine.flights)) if (Number(key.split(' ')[1]) < at / DAY - WEEK.length) delete mine.flights[key]; },
  replaces: ['freight'],
  // An empty flight, sent only to move the aircraft, takes no freight either, and neither does one made for another airline.
  earns: (world, save, f, sold) => ({ freight: f.empty || f.contract ? 0 : freightOn(world, save, f, sold).sales }),
  costs: (world, save, f, sold) => ({ ground: f.empty || f.contract ? 0 : freightOn(world, save, f, sold).handling }),
};

// What passengers think. What this can plug into is listed at the top of sim/systems.js.
import { newRatings, rate, missed, forget } from '../ratings.js';
import { airportOf } from '../demand.js';
import { localAt } from '../clock.js';

const real = Number.isFinite, mineIn = (save) => (save.ratings ??= newRatings()), dayAt = (world, save, ms) => localAt(ms, airportOf(world, save.airline.home).zone).day;
export const ratings = {
  data: ['ratings'],
  // An airline from before ratings gets them for the flights it still remembers, with the service it has now.
  fill: (world, save, mine) => {
    if (mine) return mine; const all = newRatings();
    for (const f of [...save.flights].filter((x) => x.landed && x.route).sort((a, b) => a.landsAt - b.landsAt)) rate(world, save, all, f, dayAt(world, save, f.landsAt));
    return all;
  },
  usable: (world, mine) => Boolean(mine.weeks) && Array.isArray(mine.days) && mine.days.every((d) => [d.day, d.people, d.sum].every(real)) && Object.values(mine.weeks).every((w) => Object.values(w).every((by) => Object.values(by).every((x) => Object.values(x).every((v) => real(v) && v >= 0)))),
  landed: (world, save, f) => { if (f.route) rate(world, save, mineIn(save), f, dayAt(world, save, f.landsAt)); },
  daily: (world, save, at) => { forget(world, mineIn(save), dayAt(world, save, at)); },
  changed: (world, save, what, out) => { if (what.kind === 'cancelled' && what.flight.route) missed(world, save, mineIn(save), what.flight, dayAt(world, save, out.at)); },
};

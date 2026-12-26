// A made-up airline and its week, for the tests of the engine and for the ones they run beside themselves (late-year.js).
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { craftOf } from '../sim/fleet.js';
import { plannerFor, fillWeek, settle, check, refMonday } from '../sim/timetable.js';
import { startWeek, marketOf } from '../sim/live.js';
import { airportOf, routeId } from '../sim/demand.js';

export function airline(home, offers, now, iata = 'T7') {
  let save = foundAirline({ name: 'Test Air', iata, icao: 'TST', home, colour: '#07402f' }, now, { economy: { ...world.economy, startingCash: 1e8 }, version: 1 });
  offers.forEach((id, i) => { save = leaseAircraft(save, world.leases.offers.find((o) => o.id === id), `VH-TS${'ABCD'[i]}`, now, world.leases); });
  return save;
}
export const faresFor = (save, legs, times, now) => Object.fromEntries([...new Set(legs.map((x) => routeId(x.from, x.to)))].map((id) => {
  const ends = save.routes.find((r) => r.id === id)?.ends ?? id.split('-'), market = marketOf(world, ...ends);
  return [id, { ends, fares: ends.map((c) => Math.round(market.fare(airportOf(world, c), now) * times)) }];
}));
// A week of return trips for one aircraft. trips and spare minutes after each landing are as Fill the Week makes them, unless given.
export function week(save, aircraft, from, to, now, { trips, spare, times = 1 } = {}) {
  // Filling a week leaves spare minutes by itself; these tests choose their own.
  const none = { ...world, flying: { ...world.flying, fill: { ...world.flying.fill, extraMinutes: 0 } } }, plan = plannerFor(none, craftOf(world, save.fleet.find((a) => a.id === aircraft))), used = new Set(save.timetables.filter((t) => t.aircraft !== aircraft).flatMap((t) => t.legs.map((x) => x.n)));
  let legs = fillWeek(plan, from, to, used, now); if (trips) { legs = legs.slice(0, trips * 2); assert.equal(legs.length, trips * 2, `${trips} return trips fit in a day`); }
  if (spare !== undefined) legs = settle(plan, legs.map((x) => ({ ...x, extra: spare })), refMonday(now));
  assert.deepEqual(check(plan, legs, now), [], `${from}-${to} can be flown`);
  return { aircraft, legs, fares: faresFor(save, legs, times, now) };
}
export function start(save, plan, now) { const { save: next, problem } = startWeek(save, plan, now, world); assert.equal(problem, undefined); return next; }

import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { marketsFrom, pickMarkets, myShares, whoFlies, peopleByDay, craftsFor, limitLeft } from '../sim/markets.js';
import { airportOf, rivalFlights, airportPeople } from '../sim/demand.js';
import { marketOf } from '../sim/live.js';
import { limitFor } from '../sim/rights.js';
import { foundAirline } from '../sim/airline.js';
const now = Date.UTC(2026, 11, 26), at = (iata) => airportOf(world, iata), usual = { show: 'all', allowed: false, sort: 'people', down: true };
const airline = () => ({ ...foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, now, { economy: world.economy, version: 1 }) });

test('every other airport is a market from one airport, and nothing is listed twice', () => {
  const list = marketsFrom(world, null, 'MEL', 'HBA'); assert.equal(list.length, world.airports.length - 1); assert.ok(list.every((x) => x.a.iata === 'HBA')); assert.equal(new Set(list.map((x) => x.id)).size, list.length);
  const all = marketsFrom(world, null, 'MEL', null); assert.equal(new Set(all.map((x) => x.id)).size, all.length); assert.ok(all.every((x) => x.market.flown && x.a !== x.b)); assert.ok(all.filter((x) => x.id.includes('MEL')).every((x) => x.a.iata === 'MEL'));
});
test('the busiest route is the one the published figures say', () => {
  const [top] = pickMarkets(marketsFrom(world, null, 'MEL', null), { ...usual, allowed: true }, now), best = [...world.routes.routes].sort((a, b) => b.passengersAYear - a.passengersAYear)[0];
  assert.deepEqual([top.a.iata, top.b.iata].sort(), [...best.between].sort());
});
test('sorting goes both ways, and routes without the figure come last', () => {
  const list = marketsFrom(world, null, 'MEL', 'MEL');
  for (const sort of ['km', 'people', 'flights', 'fare']) { const up = pickMarkets(list, { ...usual, sort, down: false }, now), down = pickMarkets(list, { ...usual, sort, down: true }, now); assert.equal(up.length, list.length); const v = { km: (x) => x.market.km, people: (x) => x.market.peopleAWeek, flights: (x) => rivalFlights(x.market), fare: (x) => x.market.fare(x.a, now) }[sort]; assert.ok(up.every((x, i) => !i || v(up[i - 1]) <= v(x))); assert.ok(down.every((x, i) => !i || v(down[i - 1]) >= v(x))); }
  for (const down of [true, false]) { const filled = pickMarkets(list, { ...usual, sort: 'filled', down }, now).map((x) => x.market.seatsFilled !== null); assert.ok(filled[0]); assert.equal(filled.lastIndexOf(true) + 1, filled.filter(Boolean).length); }
});
test('the choices keep only what they say', () => {
  const list = marketsFrom(world, null, 'MEL', 'MEL'), show = (more) => pickMarkets(list, { ...usual, ...more }, now);
  assert.ok(show({ show: 'home' }).every((x) => !x.market.abroad)); assert.ok(show({ show: 'abroad' }).every((x) => x.market.abroad)); assert.ok(show({ show: 'quiet' }).every((x) => !x.market.rivalFlightsAWeek));
  const may = show({ allowed: true }); assert.ok(may.length < list.length); assert.ok(may.every((x) => limitFor(world, 'AU', x.a, x.b).allowed));
});
test('my share counts landed flights only, and shares always add up to everyone', () => {
  const save = airline(), f = (landed) => ({ route: 'HBA-MEL', landed, landsAt: now - 1000, sold: 700 }); save.flights = [f(true), f(false)];
  const share = myShares(world, save, now, 7).get('HBA-MEL'), who = whoFlies(world, save, at('MEL'), at('HBA'), now, 7);
  assert.ok(share > 0 && share < 0.2); assert.equal(who.share, share); assert.ok(Math.abs(who.share + who.rivals.reduce((n, r) => n + r.share, 0) - 1) < 1e-9); assert.equal(whoFlies(world, airline(), at('MEL'), at('HBA'), now, 7).share, 0);
  const flown = marketOf(world, 'MEL', 'HBA').rivalFlightsAWeek; assert.ok(Math.abs(who.rivals.reduce((n, r) => n + r.flights, 0) - flown) <= 2 && who.rivals.every((r) => r.airline.name && r.type.name && r.fareTimes > 0)); assert.deepEqual(whoFlies(world, save, at('DBO'), at('WGA'), now, 7).rivals, []);
});
test('a week of days adds up to about the week, and an airport figure says if it is known', () => {
  const [x] = marketsFrom(world, null, 'MEL', 'MEL'), sum = peopleByDay(world, x.market).reduce((n, d) => n + d.people, 0); assert.ok(Math.abs(sum / x.market.peopleAWeek - 1) < 0.02);
  assert.equal(airportPeople(world, at('SYD')).known, true); assert.equal(airportPeople(world, at('SYD')).domestic, false); const guess = world.airports.map((a) => airportPeople(world, a)).filter((x) => !x.known); assert.ok(guess.length); assert.ok(guess.every((x) => x.people > 0));
});
test('a new airline sees the aircraft it could lease, and a limit with nothing used is all left', () => {
  const list = craftsFor(world, airline(), at('MEL'), at('LST')); assert.equal(list.reduce((n, c) => n + c.count, 0), world.founding.firstTypes.length); assert.ok(list.some((c) => c.checks.range.ok));
  const limit = marketsFrom(world, null, 'MEL', 'MEL').map((x) => x.limit).find((l) => l.allowed && !l.unlimited); assert.equal(limitLeft(world, airline(), limit), Math.max(0, Math.floor(limit.left)));
});

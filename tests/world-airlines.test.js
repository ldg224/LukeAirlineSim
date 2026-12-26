// The Airlines page's figures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { airlinesIn, weekOf } from '../sim/airlines.js';
import { allianceOf, allianceWeek } from '../sim/alliances.js';
import { foundAirline, bringForward } from '../sim/airline.js';
import { airportWeekly } from '../sim/costs.js';
import { airportOf, routeId } from '../sim/demand.js';
import { comingUp } from '../sim/finance.js';
import { leaseAircraft } from '../sim/fleet.js';
import { act, advance, billsDue, marketOf, planFor, startWeek } from '../sim/live.js';
import { billsAhead, problemsToFix } from '../sim/summary.js';
import { borrow } from '../sim/systems/loans.js';
import { fillWeek } from '../sim/timetable.js';
import { everyAirline } from '../sim/world.js';

const now = Date.UTC(2026, 11, 28, 3), save = { seed: 'world-test', airline: { iata: '9C', home: 'SYD', name: 'New' }, fleet: [], timetables: [], routes: [], flights: [], cancelled: [] };
test('every airline is listed once, and together they fly every flight', () => {
  const all = everyAirline(world, save, now), [mine, ...others] = all; assert.equal(all.length, airlinesIn(world).length + 1);
  assert.deepEqual([mine.aircraft, mine.routes, mine.flights, mine.passengers, mine.filled, mine.liked, mine.onTime], [0, 0, 0, null, null, null, null]);
  const flown = [...weekOf(world, save, Math.floor(now / 864e5)).routes.values()].flat().reduce((n, r) => n + 2 * r.flights, 0); assert.equal(others.reduce((n, x) => n + x.flights, 0), flown);
  for (const x of others) assert.ok(x.passengers <= x.seats && x.aircraft > 0 && x.routes > 0, x.airline.name);
});

test('an airline is in one alliance at most, some are in none, and shared routes count once', () => {
  const list = world.alliances.alliances, ids = list.flatMap((x) => x.members), known = new Set(airlinesIn(world).map((x) => x.id)); assert.equal(new Set(ids).size, ids.length); assert.ok(ids.every((id) => known.has(id)) && ids.length < known.size);
  for (const a of list) { const x = allianceWeek(world, save, a, Math.floor(now / 864e5)), sum = x.members.reduce((n, m) => n + m.routes, 0); assert.ok(x.routes.size <= sum && x.routes.size > 0); assert.equal([...x.routes.values()].reduce((n, v) => n + v, 0), x.flights); assert.equal(allianceOf(world, a.members[0]), a); }
});

test('the Dashboard and Finance agree on the bills to come, loans included, and low cash is a problem to fix', () => {
  const began = Date.UTC(2026, 11, 2, 3), legs = (s) => fillWeek(planFor(world, s.fleet[0], s), 'SYD', 'MEL', new Set(), began), id = routeId('SYD', 'MEL'), ends = id.split('-');
  let s = leaseAircraft(bringForward(foundAirline({ name: 'Bill Air', iata: '9C', icao: 'BLL', home: 'SYD', colour: '#07402f' }, began, { economy: world.economy, version: 1 }), world), world.leases.offers[0], 'VH-BLL', began, world.leases);
  s = startWeek(s, { aircraft: 1, legs: legs(s), fares: { [id]: { ends, fares: ends.map((c) => marketOf(world, ...ends).fare(airportOf(world, c), began)) } } }, began, world).save; s = act(s, began, world, 'loans', (mine, copy, out) => borrow(world, copy, mine, out, { amount: 1e6, weeks: 52 })).save;
  const at = began + 10 * 864e5; s = advance(s, at, world); const bills = billsAhead(s, at, 7, (iata) => airportWeekly(world, airportOf(world, iata)), billsDue(world, s, at, at + 7 * 864e5));
  assert.ok(['leases', 'airports', 'loan-payments', 'interest'].every((k) => bills.some((b) => b.kind === k))); assert.ok(Math.abs(bills.reduce((n, b) => n + b.amount, 0) + comingUp(world, s, at, 7).reduce((n, b) => n + b.amount, 0)) <= bills.length);
  assert.deepEqual(problemsToFix({ ...s, cabins: [] }, null, [{ title: 'T', text: 'X', page: 'loans' }]).map((p) => p.kind), ['notice']);
});

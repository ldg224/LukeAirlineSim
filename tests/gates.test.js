// Gates: every stop gets one that fits, two aircraft never share one at once, and renting costs what it says and stops when it ends.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward } from '../sim/airline.js';
import { leaseAircraft } from '../sim/fleet.js';
import { fillWeek, refMonday } from '../sim/timetable.js';
import { advance, startWeek, act, planFor, marketOf } from '../sim/live.js';
import { airportOf, routeId } from '../sim/demand.js';
import { DAY, MINUTE } from '../sim/clock.js';
import { gatesAt, holderOf, gatePlan, gateUse, rentOf, turnsToPay, othersGates, fits, turnsAt, ownShare } from '../sim/gates.js';
import { rentGate, leaveGate } from '../sim/systems/gates.js';

const start = Date.parse('2026-12-07T00:00:00Z'), monday = refMonday(start) * DAY;
const found = () => { let s = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, start, { economy: { ...world.economy, startingCash: 1e8 }, version: 1 }), world); world.leases.offers.slice(0, 2).forEach((o, i) => { s = leaseAircraft(s, o, `VH-TS${'AB'[i]}`, start, world.leases); }); return s; };
function fly(save, aircraft, to, trips) {
  const plan = planFor(world, save.fleet.find((a) => a.id === aircraft), save), used = new Set(save.timetables.flatMap((t) => t.legs.map((x) => x.n))), legs = fillWeek(plan, 'MEL', to, used, start).slice(0, trips), market = marketOf(world, 'MEL', to);
  return startWeek(save, { aircraft, legs, fares: { [routeId('MEL', to)]: { ends: ['MEL', to], fares: ['MEL', to].map((c) => Math.round(market.fare(airportOf(world, c), start))) } } }, start, world).save;
}
const save = fly(fly(found(), 1, 'HBA', 6), 2, 'SYD', 6), offered = gatesAt(world, 'MEL').filter((g) => holderOf(world, 'MEL', g) === 'offered'), hand = (s, change, at = s.advancedTo) => act(s, at, world, 'gates', (mine, copy, out) => change(copy, mine, out)), rent = (s, gate, at) => hand(s, (c, m, out) => rentGate(world, c, m, out, { at: 'MEL', gate }), at);

test('every stop has a gate that fits, and no gate has two aircraft at once', () => {
  const plan = gatePlan(world, save, 'MEL', monday); assert.ok(plan.length > 7); assert.equal(plan.length, turnsAt(world, save, 'MEL', monday).length); const spare = world.gates.spareMinutes * MINUTE, by = new Map();
  for (const t of plan) { assert.ok(t.gate && !t.gate.abroad && fits(world, t.gate, t.size)); assert.equal(holderOf(world, 'MEL', t.gate), null); by.set(t.gate.id, [...(by.get(t.gate.id) ?? []), ...t.times]); }
  for (const times of by.values()) { times.sort((a, b) => a[0] - b[0]); times.forEach(([a], i) => assert.ok(!i || a >= times[i - 1][1] + spare)); }
  assert.deepEqual(gatePlan(world, save, 'HBA', monday).map((t) => t.gate).filter(Boolean), []);
});
test('only some airports rent out gates, and other airlines have some of them', () => {
  assert.ok(offered.length > 2); assert.ok(othersGates(world, 'MEL').length > 2); for (const g of othersGates(world, 'MEL')) { assert.ok(world.airlines.airlines.some((a) => a.id === g.airline)); assert.ok(g.freeHoursADay >= 0 && g.weekly > 0); }
  assert.ok(gatesAt(world, 'SYD').every((g) => holderOf(world, 'SYD', g) === null)); assert.equal(hand(save, (c, m, out) => rentGate(world, c, m, out, { at: 'SYD', gate: gatesAt(world, 'SYD')[0].id })).problem.kind, 'gone');
});
test('a rented gate is used first, brings people in, and is paid every week until it is given up', () => {
  const gate = offered[0], done = rent(save, gate.id), next = done.save; assert.equal(save.cash - next.cash, rentOf(world, gate)); assert.ok(next.gates.share.MEL > 0.3); assert.equal(rent(next, gate.id).problem.kind, 'gone');
  const plan = gatePlan(world, next, 'MEL', monday), use = gateUse(world, plan, gate.id); assert.ok(use.turns > 7); assert.ok(use.freeHoursADay < world.gates.othersUse.hoursADay); assert.equal(ownShare(world, next, 'MEL', start), next.gates.share.MEL);
  const at = start + 22 * DAY, on = advance(next, at, world), off = advance(save, at, world); assert.equal(on.ledger.filter((x) => x.bill === 'gates').length, 4); const sales = (s) => s.flights.reduce((n, f) => n + (f.landed ? f.sales : 0), 0); assert.ok(sales(on) > sales(off));
  let live = next; for (let t = start; t < at; t += 5 * 3600000) live = advance(live, t, world); assert.equal(advance(live, at, world).cash, on.cash);
  const gone = hand(on, (c, m, out) => leaveGate(world, c, m, out, 1), at).save; assert.deepEqual(gone.gates.share, {}); assert.equal(advance(gone, at + 15 * DAY, world).ledger.filter((x) => x.bill === 'gates').length, 4);
});
test('enough stops pay for a gate, and one aircraft on its own is not enough', () => {
  const need = turnsToPay(world, offered[0], 120); assert.ok(need > 14 && need < 30); assert.equal(turnsToPay(world, offered[0], 0), null);
});
test('a gate lent by another airline is used in its hours only, and one lent out is left alone then', () => {
  const g = othersGates(world, 'MEL')[0], hours = { from: '09:00', until: '17:00' }, deal = (more) => ({ ...save, partnerships: { ...save.partnerships, deals: [{ kind: 'gate', airline: g.airline, airport: 'MEL', hours, ...more }] } });
  const plan = gatePlan(world, deal({ gate: g.id }), 'MEL', monday).filter((t) => t.gate?.id === g.id); assert.ok(plan.length && plan.every((t) => t.own));
  const mine = offered[0].id, rented = rent(save, mine).save, lent = { ...rented, partnerships: { ...rented.partnerships, deals: [{ kind: 'gate', lent: true, airline: g.airline, airport: 'MEL', gate: mine, hours: { from: '00:00', until: '23:59' } }] } };
  assert.equal(gateUse(world, gatePlan(world, lent, 'MEL', monday), mine).turns, 0); assert.equal(hand(lent, (c, m, out) => leaveGate(world, c, m, out, 1)).problem.kind, 'lent');
});

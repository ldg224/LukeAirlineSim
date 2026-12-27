import test from 'node:test';
import assert from 'node:assert/strict';
import { json, world } from './load.js';
import { foundAirline, bringForward } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { cashLately, today, flyingNow, flightBoard, profitByDay, billsAhead, whileAway, stepsDone, problemsToFix, lastRoute, firstLanded, bookedAhead } from '../sim/summary.js';
const H = 60 * 60 * 1000, zone = 'Australia/Brisbane', noon = Date.UTC(2026, 11, 26, 2), economy = json('data/economy.json'), leases = json('data/leases.json');
const start = (at = noon - 48 * H) => foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'BNE', colour: '#07402f' }, at, { economy, version: 1 });
const flight = (leave, hours, more = {}) => ({ number: 1, aircraft: 1, from: 'BNE', to: 'SYD', km: 750, leavesAt: noon + leave * H, landsAt: noon + (leave + hours) * H, lateMinutes: 0, seats: 100, sold: 80, profit: 1000, ...more });
// What the airline's payments up to a moment add up to.
const balanceAt = (save, ms) => save.ledger.filter((x) => x.at <= ms).reduce((total, x) => total + x.amount, 0);
test('a new airline shows no figures it has not earned', () => {
  const s = start(); assert.deepEqual(today(s, noon, zone, 15), { profit: 0, landed: 0, empty: 0, left: 0, late: 0, onTime: null, load: null });
  assert.deepEqual(cashLately(s, noon, 7, 9), { change: 0, deposits: 0, line: [] }); assert.deepEqual(profitByDay(s, noon, zone, 7), []); assert.deepEqual(billsAhead(s, noon, 7, () => 0), []); assert.equal(whileAway(s, 0, noon, 15), null);
});
test('the list of payments always adds up to the cash, in new and older saves', () => {
  const s = leaseAircraft(start(), leases.offers[2], 'VH-TST', noon - H, leases); assert.equal(balanceAt(s, noon), s.cash);
  const { ledger, flights, ...old } = s; assert.equal(balanceAt(bringForward(old, world), noon), s.cash); assert.deepEqual(bringForward(old, world).ledger, ledger); assert.deepEqual(bringForward(old, world).flights, []);
  const lately = cashLately(s, noon, 7, 9); assert.equal(lately.change + lately.deposits, s.cash - economy.startingCash); assert.equal(lately.line.at(-1), s.cash);
  // A deposit comes back, so it isn't money lost, but what the lessor keeps for leaving early is.
  assert.equal(lately.change, 0); assert.equal(lately.deposits, -s.fleet[0].deposit); const back = { ...s, ledger: [...s.ledger, { at: noon, kind: 'income', bill: 'deposits-back', amount: 60, deposit: 100 }] }; assert.equal(cashLately(back, noon, 7, 9).change, -40);
});
test('punctuality and load factor count only flights that have left, and long flights count for more', () => {
  const s = { ...start(), flights: [flight(-3, 1), flight(-1, 2, { lateMinutes: 15, sold: 100, km: 2250 }), flight(-2, 1, { lateMinutes: 14 }), flight(1, 1, { lateMinutes: 90 })] }, t = today(s, noon, zone, 15);
  assert.equal(t.left, 3); assert.equal(t.late, 1); assert.equal(t.landed, 2); assert.equal(t.profit, 2000); assert.ok(Math.abs(t.onTime - 2 / 3) < 1e-9);
  assert.ok(Math.abs(t.load - (80 * 750 * 2 + 100 * 2250) / (100 * 750 * 2 + 100 * 2250)) < 1e-9); assert.equal(flyingNow(s, noon).length, 1);
});
test('today starts again at midnight at home, not at midnight UTC', () => {
  const s = { ...start(), flights: [flight(-13, 0.5), flight(-11, 0.5)] };
  assert.equal(today(s, noon, zone, 15).landed, 1); assert.equal(today(s, noon + 12.1 * H, zone, 15).landed, 0);
  // A week that has all been flown, then an airline that began the day before: it has no days from before it existed.
  const days = profitByDay({ ...s, foundedAt: noon - 30 * 24 * H }, noon, zone, 7), young = profitByDay({ ...s, foundedAt: noon - 20 * H }, noon, zone, 7); assert.equal(days.length, 7); assert.deepEqual(young, days.slice(-1)); assert.equal(days.at(-1).day, '2026-12-25'); assert.equal(days.at(-1).profit, 1000);
});
test('the board puts late flights first, then landings, then departures', () => {
  const s = { ...start(), flights: [flight(2, 1, { number: 5 }), flight(-1, 3, { number: 2 }), flight(-1, 2, { number: 3 }), flight(-1, 4, { number: 1, lateMinutes: 36 }), flight(1, 1, { number: 4 })] };
  assert.deepEqual(flightBoard(s, noon, 6).map((f) => f.number), [1, 3, 2, 4, 5]); assert.equal(flightBoard(s, noon, 2).length, 2);
});
const weekly = (iata) => ({ BNE: 900, SYD: 1500 })[iata], leg = (from, to) => ({ n: 101, from, to, at: 0, days: ['Mon'], follows: null, shift: 0, extra: 0 });
test('rent and airport bills are due only once they have a day', () => {
  const s = leaseAircraft(start(), leases.offers[0], 'VH-TST', noon - 40 * H, leases); assert.deepEqual(billsAhead(s, noon, 7, weekly), []);
  const flown = { ...s, fleet: [{ ...s.fleet[0], billAt: noon + 30 * H }], stations: [{ iata: 'BNE', billAt: noon + 20 * H }, { iata: 'SYD', billAt: noon + 40 * H }, { iata: 'CBR', billAt: noon + 40 * H }], timetables: [{ aircraft: 1, legs: [leg('BNE', 'SYD')] }] };
  assert.deepEqual(billsAhead(flown, noon, 7, weekly), [{ kind: 'leases', at: noon + 30 * H, last: noon + 30 * H, amount: leases.offers[0].weekly }, { kind: 'airports', at: noon + 20 * H, last: noon + 40 * H, amount: 2400 }], 'an airport nobody flies to any more sends no bill');
  assert.deepEqual(billsAhead(flown, noon + 41 * H, 7, weekly), []);
});
test('the away report covers only the time away', () => {
  const s = { ...start(), flights: [flight(-20, 1, { profit: 9999 }), flight(-5, 1), flight(-3, 1, { profit: 5000, sold: 90 }), flight(-1, 3, { lateMinutes: 36 })] }, r = whileAway(s, noon - 6 * H, noon, 15);
  assert.equal(r.landed, 2); assert.equal(r.profit, 6000); assert.equal(r.passengers, 170); assert.equal(r.best.profit, 5000); assert.equal(r.worst.lateMinutes, 36);
  assert.equal(whileAway(s, noon - 0.5 * H, noon, 15), null);
});
test('every step on the checklist can be checked', () => {
  const s = start(), done = stepsDone({ ...s, milestones: { ...s.milestones, abroad: noon } });
  for (const step of json('data/checklist.json')) assert.equal(typeof done[step.id], 'boolean', step.id); assert.equal(done.abroad, true); assert.equal(done.leased, false); assert.equal(done.route, false);
});
test('an aircraft that costs rent but has no flights is a problem to fix', () => {
  const s = leaseAircraft(start(), leases.offers[0], 'VH-TST', noon - H, leases), fine = () => ({ problems: [] });
  assert.deepEqual(problemsToFix(s, fine), [], 'rent has not started yet'); const flown = { ...s, fleet: [{ ...s.fleet[0], firstFlightAt: noon }] };
  assert.deepEqual(problemsToFix(flown, fine).map((p) => p.kind), ['idle']); assert.deepEqual(problemsToFix({ ...flown, timetables: [{ aircraft: 1, legs: [leg('BNE', 'SYD')] }] }, fine), []);
});
test('bills say when the first and the last payment are due', () => {
  let s = start(); leases.offers.slice(0, 2).forEach((o, i) => { s = leaseAircraft(s, o, `VH-TS${i}`, noon - 240 * H, leases); });
  s = { ...s, fleet: s.fleet.map((a, i) => ({ ...a, billAt: noon + (i ? 60 : 130) * H })) };
  assert.deepEqual(billsAhead(s, noon, 7, weekly), [{ kind: 'leases', at: noon + 60 * H, last: noon + 130 * H, amount: leases.offers[0].weekly + leases.offers[1].weekly }]);
});

test('seats booked on flights still to come, the first flight that landed, and a second base', () => {
  const at = 1e12, hour = 36e5, flight = (n, leaves, more) => ({ id: `${n}`, seats: 100, sold: 40, left: true, leavesAt: at + leaves * hour, landsAt: at + (leaves + 1) * hour, ...more });
  const save = { days: [], flights: [flight(1, -9, { landed: true, sold: 70 }), flight(2, -20, { landed: true, sold: 0, seats: 0 }), flight(3, 2), flight(4, 20), flight(5, 30), flight(6, 3, { seats: 0 })] };
  assert.deepEqual(bookedAhead(world, save, at, 24), { flights: 2, seats: 200, sold: 80 }); assert.equal(bookedAhead(world, { flights: [] }, at, 24), null);
  assert.equal(firstLanded(save).id, '1'); assert.equal(firstLanded({ ...save, days: [{}] }), null);
  const s = start(); assert.equal(stepsDone(s).base, false); assert.equal(stepsDone({ ...s, personnel: { bases: ['MEL'] } }).base, true);
});
test('an aircraft without a week is sent to the route it flew last, or to no route when the airline has none', () => {
  const plane = { id: 1 }, routes = [{ id: 'MEL-SYD', ends: ['MEL', 'SYD'] }, { id: 'BNE-SYD', ends: ['BNE', 'SYD'] }], flights = [{ aircraft: 1, route: 'BNE-SYD' }, { aircraft: 2, route: 'MEL-SYD' }, { aircraft: 1, route: null }];
  assert.equal(lastRoute({ routes, flights }, plane), routes[1]); assert.equal(lastRoute({ routes, flights: [] }, plane), routes[0]); assert.equal(lastRoute({ routes: routes.slice(0, 1), flights }, plane), routes[0], 'the route it flew is gone');
  assert.equal(lastRoute({ routes: [], flights }, plane), null); assert.equal(lastRoute({ routes: [], flights: [] }, plane), null);
});

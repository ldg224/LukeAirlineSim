import test from 'node:test';
import assert from 'node:assert/strict';
import { json } from './load.js';
import { foundAirline, bringForward } from '../sim/airline.js';
import { leaseAircraft } from '../sim/fleet.js';
import { cashLately, today, flyingNow, flightBoard, profitByDay, billsAhead, whileAway, stepsDone, balanceAt } from '../sim/summary.js';
const H = 60 * 60 * 1000, zone = 'Australia/Brisbane', noon = Date.UTC(2026, 11, 26, 2), economy = json('data/economy.json'), leases = json('data/leases.json');
const start = (at = noon - 48 * H) => foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'BNE', colour: '#07402f' }, at, { economy, version: 1 });
const flight = (leave, hours, more = {}) => ({ number: 1, aircraft: 1, from: 'BNE', to: 'SYD', km: 750, leavesAt: noon + leave * H, landsAt: noon + (leave + hours) * H, lateMinutes: 0, seats: 100, sold: 80, profit: 1000, ...more });

test('a new airline shows no figures it has not earned', () => {
  const s = start(); assert.deepEqual(today(s, noon, zone, 15), { profit: 0, landed: 0, left: 0, late: 0, onTime: null, load: null });
  assert.deepEqual(cashLately(s, noon, 7, 9), { change: 0, line: [] }); assert.deepEqual(profitByDay(s, noon, zone, 7), []); assert.deepEqual(billsAhead(s, noon, 7, 7), []); assert.equal(whileAway(s, 0, noon, 15), null);
});
test('the list of payments always adds up to the cash, in new and older saves', () => {
  const s = leaseAircraft(start(), leases.offers[2], 'VH-TST', noon - H, leases); assert.equal(balanceAt(s, noon), s.cash);
  const { ledger, flights, ...old } = s; assert.equal(balanceAt(bringForward(old), noon), s.cash); assert.deepEqual(bringForward(old).ledger, ledger); assert.deepEqual(bringForward(old).flights, []);
  const lately = cashLately(s, noon, 7, 9); assert.equal(lately.change, s.cash - economy.startingCash); assert.equal(lately.line.at(-1), s.cash);
});
test('punctuality and load factor count only flights that have left, and long flights count for more', () => {
  const s = { ...start(), flights: [flight(-3, 1), flight(-1, 2, { lateMinutes: 15, sold: 100, km: 2250 }), flight(-2, 1, { lateMinutes: 14 }), flight(1, 1, { lateMinutes: 90 })] }, t = today(s, noon, zone, 15);
  assert.equal(t.left, 3); assert.equal(t.late, 1); assert.equal(t.landed, 2); assert.equal(t.profit, 2000); assert.ok(Math.abs(t.onTime - 2 / 3) < 1e-9);
  assert.ok(Math.abs(t.load - (80 * 750 * 2 + 100 * 2250) / (100 * 750 * 2 + 100 * 2250)) < 1e-9); assert.equal(flyingNow(s, noon).length, 1);
});
test('today starts again at midnight at home, not at midnight UTC', () => {
  const s = { ...start(), flights: [flight(-13, 0.5), flight(-11, 0.5)] };
  assert.equal(today(s, noon, zone, 15).landed, 1); assert.equal(today(s, noon + 12.1 * H, zone, 15).landed, 0);
  const days = profitByDay(s, noon, zone, 7); assert.equal(days.length, 7); assert.equal(days.at(-1).day, '2026-12-25'); assert.equal(days.at(-1).profit, 1000);
});
test('the board puts late flights first, then landings, then departures', () => {
  const s = { ...start(), flights: [flight(2, 1, { number: 5 }), flight(-1, 3, { number: 2 }), flight(-1, 2, { number: 3 }), flight(-1, 4, { number: 1, lateMinutes: 36 }), flight(1, 1, { number: 4 })] };
  assert.deepEqual(flightBoard(s, noon, 6).map((f) => f.number), [1, 3, 2, 4, 5]); assert.equal(flightBoard(s, noon, 2).length, 2);
});
test('rent is due from the first flight, then every week', () => {
  const s = leaseAircraft(start(), leases.offers[0], 'VH-TST', noon - 40 * H, leases); assert.deepEqual(billsAhead(s, noon, 7, 7), []);
  const flown = { ...s, flights: [flight(-30, 1)] }, [bill] = billsAhead(flown, noon, 7, 7); assert.equal(bill.amount, leases.offers[0].weekly); assert.equal(bill.at, noon - 30 * H + 7 * 24 * H);
  assert.equal(billsAhead(flown, noon + 7 * 24 * H, 7, 7)[0].at, noon - 30 * H + 14 * 24 * H);
});
test('the away report covers only the time away', () => {
  const s = { ...start(), flights: [flight(-20, 1, { profit: 9999 }), flight(-5, 1), flight(-3, 1, { profit: 5000, sold: 90 }), flight(-1, 3, { lateMinutes: 36 })] }, r = whileAway(s, noon - 6 * H, noon, 15);
  assert.equal(r.landed, 2); assert.equal(r.profit, 6000); assert.equal(r.passengers, 170); assert.equal(r.best.profit, 5000); assert.equal(r.worst.lateMinutes, 36);
  assert.equal(whileAway(s, noon - 0.5 * H, noon, 15), null);
});
test('every step on the checklist can be checked', () => {
  const done = stepsDone({ ...start(), flights: [flight(-3, 1, { to: 'AKL' })] }, noon, (c) => (c === 'AKL' ? 'NZ' : 'AU'));
  for (const step of json('data/checklist.json')) assert.equal(typeof done[step.id], 'boolean', step.id); assert.equal(done.abroad, true); assert.equal(done.leased, false);
});

test('bills say when the first and the last payment are due', () => {
  let s = start(); leases.offers.slice(0, 2).forEach((o, i) => { s = leaseAircraft(s, o, `VH-TS${i}`, noon - 240 * H, leases); });
  s = { ...s, flights: [{ ...flight(-30, 1), aircraft: 1 }, { ...flight(-100, 1), aircraft: 2 }] };
  const [bill, ...more] = billsAhead(s, noon, 7, 7); assert.equal(more.length, 0); assert.equal(bill.amount, leases.offers[0].weekly + leases.offers[1].weekly);
  assert.equal(bill.at, noon + (7 * 24 - 100) * H); assert.equal(bill.last, noon + (7 * 24 - 30) * H);
});

// The Finance pages: every dollar is counted once, loans come out even, and running out of money goes one step at a time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { json, world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { fillWeek } from '../sim/timetable.js';
import { advance, startWeek, act, planFor, marketOf, daysSince } from '../sim/live.js';
import { airportOf, routeId } from '../sim/demand.js';
import { DAY } from '../sim/clock.js';
import { moneyOf, periodsOf, profitAndLoss, flightResults, byRoute, perSeat, comingUp, cashAhead, statements, worthOf, billOf } from '../sim/finance.js';
import { takeUsed, giveUp } from '../sim/systems/orders.js';
import { usedOn, usedTerms } from '../sim/aircraft-market.js';
import { borrow, repay, creditOf, rateFor, weeklyFor, owed, payment, debtOf, paymentsLeft, afterPaying, loanHistory } from '../sim/systems/loans.js';

const add = (list, of) => list.reduce((n, x) => n + of(x), 0), start = Date.parse('2026-12-07T00:00:00Z');
const found = (cash = 1e8) => { let s = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, start, { economy: { ...world.economy, startingCash: cash }, version: 1 }), world); world.leases.offers.slice(0, 2).forEach((o, i) => { s = leaseAircraft(s, o, `VH-TS${'AB'[i]}`, start, world.leases); }); return s; };
function fly(save, aircraft, to, trips) {
  const plan = planFor(world, save.fleet.find((a) => a.id === aircraft), save), used = new Set(save.timetables.flatMap((t) => t.legs.map((x) => x.n))), legs = fillWeek(plan, 'MEL', to, used, start).slice(0, trips), market = marketOf(world, 'MEL', to);
  return startWeek(save, { aircraft, legs, fares: { [routeId('MEL', to)]: { ends: ['MEL', to], fares: ['MEL', to].map((c) => Math.round(market.fare(airportOf(world, c), start))) } } }, start, world).save;
}
const save = advance(fly(fly(found(), 1, 'HBA', 4), 2, 'SYD', 6), start + 24 * DAY, world), now = save.advancedTo;
const lend = (s, at, amount, weeks) => act(s, at, world, 'loans', (mine, copy, out) => borrow(world, copy, mine, out, { amount, weeks }));

test('every dollar is on the Finance pages once', () => {
  const started = save.ledger[0].amount; assert.equal(add(moneyOf(world, save), (x) => x.amount), save.cash - started);
  const all = profitAndLoss(world, save, periodsOf(world, save, now, 1, 99)); assert.equal(add(all.change, (x) => x), save.cash - started); assert.equal(add(all.groups, (g) => add(g.totals, (x) => x)), save.cash - started);
  const four = profitAndLoss(world, save, periodsOf(world, save, now, 4, 9)); assert.equal(add(four.operating, (x) => x), add(all.operating, (x) => x)); assert.ok(all.operating.at(-2) > 0);
  const known = world.accounts.groups.flatMap((g) => g.other), kinds = world.accounts.kinds.flatMap((k) => k.bills); assert.equal(new Set(known).size, known.length); assert.equal(new Set(kinds).size, kinds.length); for (const id of [...known, ...kinds]) assert.ok(world.bills.some((b) => b.id === id), id);
});
test('flights and routes add up to the same money, and the shared costs come close to the bills', () => {
  const rows = flightResults(world, save, now, 28), routes = byRoute(rows); assert.equal(rows.length, save.flights.filter((f) => f.landed).length); assert.equal(add(routes, (r) => r.profit), add(rows, (r) => r.profit));
  const week = flightResults(world, save, now, 7), bills = -add(save.ledger.filter((x) => x.kind === 'bill' && x.at > now - 7 * DAY && ['leases', 'airports'].includes(billOf(x))), (x) => x.amount), shared = add(week, (x) => x.leases + x.airports); assert.ok(Math.abs(shared - bills) < bills / 10, `${shared} against ${bills}`);
  const seat = perSeat(rows); assert.ok(seat.earns > seat.costs && seat.needs < seat.load);
});
test('the bills to come are the bills that are paid, and cash is guessed closely', () => {
  const due = comingUp(world, save, now, 9), later = advance(save, now + 9 * DAY, world), paid = later.ledger.filter((x) => x.kind === 'bill' && x.at > now && x.bill !== 'cancelled'); assert.deepEqual(due.map((x) => [x.at, x.bill, x.amount]).sort(), paid.map((x) => [x.at, x.bill, x.amount]).sort());
  const { was, next } = cashAhead(world, save, now, 28, 14); assert.equal(was.at(-1).cash, save.cash); assert.equal(next.length, 14); const then = later.ledger.filter((x) => x.at <= now + 8 * DAY); const real = add(then, (x) => x.amount) - save.cash, guess = next[7].cash - save.cash; assert.ok(Math.abs(real - guess) < real / 4, `${guess} against ${real}`);
});
test('the cash forecast still has today when the clock is before the airline began', () => {
  const save = foundAirline({ name: 'Clock Air', iata: 'CK', icao: 'CLK', home: 'PER', colour: '#07402f' }, start, { economy: world.economy, version: 1 }), { was, next } = cashAhead(world, save, start - 60 * DAY, 28, 14);
  assert.equal(was.length, 1); assert.equal(was[0].cash, save.cash); assert.equal(next.length, 14);
});

test('a loan is paid back exactly, with interest at its own rate', () => {
  const credit = creditOf(world, save, now), amount = 1e6; assert.ok(credit.left > amount); assert.ok(rateFor(world, credit, credit.left) > rateFor(world, credit, amount)); assert.equal(rateFor(world, { limit: 100, debt: 0 }, 100), 0.1);
  assert.equal(weeklyFor(world, 1e6, 0.0627, 104), 10237); const { save: s, answer } = lend(save, now, amount, 26), { loan } = answer; assert.equal(s.cash, save.cash + amount);
  assert.equal(lend(save, now, credit.left + 1, 26).problem, 'limit'); assert.ok(Math.abs(creditOf(world, s, now).limit - credit.limit) <= world.loans.roundTo);
  let left = amount; for (let n = 1; n <= 26; n++) { const p = payment(world, loan, n); left -= p.back; assert.equal(left, p.left); } assert.equal(left, 0);
  const after = advance(s, now + 27 * 7 * DAY, world), of = (bill) => -add(after.ledger.filter((x) => x.bill === bill), (x) => x.amount); assert.equal(of('loan-payments'), amount); assert.equal(of('interest'), add(Array.from({ length: 26 }, (_, i) => payment(world, loan, i + 1).interest), (x) => x)); assert.equal(after.loans.list.length, 0);
  assert.ok(isUsableSave(JSON.parse(JSON.stringify(s)), 1, world));
});
test('paying some back makes payments smaller, and paying it off ends the loan', () => {
  const { save: s } = lend(save, now, 1e6, 52), at = now + 10 * DAY, half = act(s, at, world, 'loans', (mine, copy, out) => repay(world, copy, mine, out, 1, 4e5)), day = daysSince(world, half.save, at), before = owed(world, advance(s, at, world).loans.list[0], day);
  assert.equal(debtOf(world, half.save, day), before - 4e5); assert.ok(half.answer.weekly < s.loans.list[0].weekly); const done = act(half.save, at, world, 'loans', (mine, copy, out) => repay(world, copy, mine, out, 1, 1e9)); assert.equal(done.save.loans.list.length, 0);
  const st = statements(world, done.save, at); assert.equal(st.debt, 0); assert.equal(st.kept, Math.round(st.earned));
});
test('the accounts balance, whatever is owned, owed or sold', () => {
  const { save: s } = lend(save, now, 2e6, 104), at = now + 20 * DAY, later = advance(s, at, world), st = statements(world, later, at); assert.equal(st.assets - st.debt, st.equity); assert.equal(st.kept, Math.round(st.earned)); assert.equal(st.debt, debtOf(world, later, daysSince(world, later, at)));
  // One aircraft bought and kept, one bought and sold again.
  const buy = (bill, amount, ms, more) => ({ at: ms, kind: amount < 0 ? 'spend' : 'income', bill, amount, ...more }), lines = [buy('aircraft-bought', -5e6, start + DAY), buy('aircraft-bought', -3e6, start + DAY), buy('aircraft-sold', 28e5, now, { cost: 3e6, boughtAt: start + DAY })], t = { ...save, cash: save.cash + add(lines, (x) => x.amount), ledger: [...save.ledger, ...lines] }, mine = [{ bill: 'aircraft-bought', cost: 5e6, at: start + DAY, kind: 'aircraft' }];
  const whole = statements(world, t, now, -Infinity, mine); assert.equal(whole.kept, Math.round(whole.earned)); assert.ok(whole.down > 0 && whole.gain < 0); assert.equal(worthOf(world, mine[0], start + 9e4 * DAY), 5e5); assert.ok(!whole.own.some((x) => x.id === 'on-order'));
});
test('a real used aircraft, bought and sold or leased and handed back, still balances', () => {
  const pick = (s, own) => usedOn(world, s, now).filter((x) => x.value < 6e7 && !own.includes(x.id))[0], ask = (s, finance) => { const x = pick(s, []), years = usedTerms(world, x)[0].years; return act(s, now, world, 'orders', (mine, copy, out) => takeUsed(world, copy, out, { id: x.id, finance, years, letters: finance === 'buy' ? 'TBY' : 'TLS' }, now)); };
  let s = save; for (const finance of ['buy', 'lease']) { const done = ask(s, finance); assert.ok(done.answer.plane, JSON.stringify(done)); s = done.save; }
  const check = (x, at) => { const st = statements(world, x, at); assert.equal(st.kept, Math.round(st.earned)); assert.ok(!st.own.some((o) => o.id === 'on-order')); return st; }; assert.ok(check(s, now).own.some((o) => o.id === 'aircraft-bought'));
  const at = now + 30 * DAY; s = advance(s, at, world); check(s, at); for (const id of s.fleet.slice(-2).map((a) => a.id)) s = act(s, at, world, 'orders', (mine, copy, out) => giveUp(world, copy, out, id, at)).save; const st = check(s, at); assert.ok(!st.own.some((o) => o.id === 'aircraft-bought'));
  assert.equal(st.own.find((o) => o.id === 'deposits').amount, add(s.fleet, (a) => a.deposit));
});
test('running out of money takes aircraft first and closes last, the same however it is played', () => {
  const idle = fly(found(), 1, 'HBA', 1), poor = { ...idle, cash: -5e7, ledger: [...idle.ledger, { at: start, kind: 'spend', bill: 'marketing', amount: -5e7 - idle.cash }] }, day = (n) => advance(poor, start + n * DAY, world);
  assert.equal(day(10).fleet.length, 2); assert.equal(day(15).fleet.length, 1); assert.equal(day(15).fleet[0].id, 1); const end = day(40); assert.equal(end.fleet.length, 0); assert.ok(end.loans.closedAt); assert.ok(isUsableSave(JSON.parse(JSON.stringify(end)), 1, world));
  let s = poor; for (let n = 1; n <= 40; n += 3) s = advance(s, start + n * DAY, world); assert.deepEqual(advance(s, start + 40 * DAY, world).ledger, end.ledger);
  const rich = advance({ ...day(10), cash: 1e6 }, start + 40 * DAY, world); assert.equal(rich.loans.shortSince, null); assert.equal(rich.fleet.length, 2);
});

test('what paying early would change is what then happens, and the payments to come add up', () => {
  const taken = lend(save, now, 1e6, 37); assert.ok(!taken.problem); assert.ok(lend(save, now, 1e6, 3).problem); assert.ok(lend(save, now, 1e6, 521).problem); const s = taken.save, [loan] = s.loans.list, day = daysSince(world, s, now), coming = paymentsLeft(world, loan, day);
  assert.equal(coming.length, 37); assert.equal(add(coming, (p) => p.back), 1e6); assert.equal(coming.at(-1).left, 0);
  const said = afterPaying(world, loan, day, 4e5), paid = act(s, now, world, 'loans', (mine, copy, out) => repay(world, copy, mine, out, loan.id, 4e5)).save, [next] = paid.loans.list; assert.equal(next.weekly, said.weekly); assert.ok(said.saves > 0); assert.equal(add(paymentsLeft(world, next, day), (p) => p.interest), add(coming, (p) => p.interest) - said.saves);
  const off = act(paid, now, world, 'loans', (mine, copy, out) => repay(world, copy, mine, out, loan.id, 1e9)).save, [past] = loanHistory(off); assert.equal(past.paid, 1e6); assert.equal(past.open, false); assert.equal(loanHistory(s)[0].open, true);
});

test('the cash chart has round, different amounts up its side, and starts at zero only when it should', async () => {
  const { scaleOf } = await import('../app/money.js'), settings = json('config/settings.json');
  for (const values of [[30e6, 30e6, 29759638], [26.1e6, 31.8e6], [100, 5e6], [-2e6, 3e6], [0, 0], [5e5]]) { const { low, top, marks } = scaleOf(settings, values); assert.ok(low <= Math.min(...values) && top >= Math.max(...values), String(values)); assert.equal(new Set(marks).size, marks.length); assert.ok(marks.length > 1); }
  assert.equal(scaleOf(settings, [100, 5e6]).low, 0); assert.ok(scaleOf(settings, [26.1e6, 31.8e6]).low > 0); assert.ok(scaleOf(settings, [30e6, 29759638]).low <= 27e6);
});

test("today's cash is the airline's cash, and the likely line starts from it, even when the payments add up to something else", () => {
  for (const extra of [0, 5e8]) { const s = { ...save, cash: save.cash + extra }, { was, next } = cashAhead(world, s, now, 28, 14), plain = cashAhead(world, save, now, 28, 14); assert.equal(was.at(-1).cash, s.cash); assert.deepEqual(next.map((d) => d.cash - s.cash), plain.next.map((d) => d.cash - save.cash)); }
});

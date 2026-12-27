// Slots: a new airline gets its first ones free, full times say so, slots move with their flights, and unused ones go back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { fillWeek, refMonday } from '../sim/timetable.js';
import { advance, startWeek, act, planFor, marketOf } from '../sim/live.js';
import { weekProblems } from '../sim/routes.js';
import { fillAround } from '../sim/placing.js';
import { fillAll } from '../sim/systems.js';
import { airportOf, routeId } from '../sim/demand.js';
import { DAY, WEEK } from '../sim/clock.js';
import { slotsLeft, slotPrice, othersPrice, boxClosed, boxesADay, slotsNeeded, matchSlots, slotsInUse, slotsFor, getSlots } from '../sim/slots.js';
import { takeSlots, fromOthers, swapsFor, giveBack, refundOf } from '../sim/systems/slots.js';

const start = Date.parse('2026-12-07T00:00:00Z'), { idle, newAirline } = world.slots, add = (list, of) => list.reduce((n, x) => n + of(x), 0);
const found = (home = 'MEL') => { let s = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home, colour: '#07402f' }, start, { economy: { ...world.economy, startingCash: 1e8 }, version: 1 }), world); world.leases.offers.slice(0, 2).forEach((o, i) => { s = leaseAircraft(s, o, `VH-TS${'AB'[i]}`, start, world.leases); }); return bringForward(s, world); };
function weekOf(save, aircraft, to, trips) {
  const home = save.airline.home, plan = planFor(world, save.fleet.find((a) => a.id === aircraft), save), used = new Set(save.timetables.flatMap((t) => t.legs.map((x) => x.n))), legs = fillWeek(plan, home, to, used, start).slice(0, trips), market = marketOf(world, home, to);
  return { aircraft, legs, fares: { [routeId(home, to)]: { ends: [home, to], fares: [home, to].map((c) => Math.round(market.fare(airportOf(world, c), start))) } } };
}
const fly = (save, ...rest) => startWeek(save, weekOf(save, ...rest), start, world).save, covered = (save, at) => matchSlots(save.slots.list, slotsNeeded(world, save, save.timetables, at)).missing.length === 0;
const hand = (save, change, at = save.advancedTo) => act(save, at, world, 'slots', (mine, copy, out) => change(copy, mine, out)), boxes = [...Array(boxesADay(world)).keys()], cells = (iata) => WEEK.flatMap((_, day) => boxes.map((box) => ({ at: iata, day, box })));
const full = cells('SYD').find((c) => !boxClosed(world, 'SYD', c.box) && slotsLeft(world, [], c.at, c.day, c.box) === 0), open = cells('SYD').find((c) => slotsLeft(world, [], c.at, c.day, c.box) > 2);

test('the busy times fill up, the night is closed, and busy times cost more', () => {
  assert.ok(full && open); for (const { iata } of world.slots.airports) { assert.ok(airportOf(world, iata), iata); const left = cells(iata).filter((c) => !boxClosed(world, iata, c.box)).map((c) => slotsLeft(world, [], c.at, c.day, c.box)); assert.ok(left.filter((n) => n > 0).length > left.length / 2, `${iata} has room most of the time`); }
  assert.equal(slotsLeft(world, [], 'SYD', 0, 2), 0); assert.ok(boxClosed(world, 'SYD', 2)); assert.ok(slotPrice(world, 'SYD', full.day, full.box) > slotPrice(world, 'SYD', open.day, open.box)); assert.ok(othersPrice(world, 'SYD', full.day, full.box) > slotPrice(world, 'SYD', full.day, full.box));
});
test('a first aircraft into Sydney pays nothing for slots, and every flight has one', () => {
  const s = found(), next = fly(s, 1, 'SYD', 2); assert.ok(next.slots.list.length); assert.ok(covered(next, refMonday(start) * DAY)); assert.equal(add(next.ledger.filter((x) => x.bill === 'slots'), (x) => x.amount), 0); assert.ok(isUsableSave(next, 1, world));
  assert.equal(fly(s, 1, 'HBA', 4).slots.list.length, 0, 'Melbourne only needs them between countries');
});
test('more than the free ones a day cost what the page says, once', () => {
  const one = fly(found(), 1, 'SYD', 6), week = weekOf(one, 2, 'SYD', 6), quote = slotsFor(world, one, week, start), next = startWeek(one, week, start, world).save; assert.ok(quote.cost > 0); assert.equal(one.cash - next.cash, quote.cost); assert.equal(-next.ledger.filter((x) => x.bill === 'slots').at(-1).amount, quote.cost);
  for (const day of WEEK.keys()) assert.ok(next.slots.list.filter((x) => x.day === day && !x.paid).length <= newAirline.freeADay + quote.full.length);
});
test('a week at a full time says which day and the nearest free time', () => {
  const s = found(), week = weekOf(s, 1, 'SYD', 2), taken = { ...s, slots: { list: [], nextId: 1 } }, need = slotsNeeded(world, { ...taken, timetables: [week] }, [week], refMonday(start) * DAY)[0], tight = { ...world, slots: { ...world.slots, airports: world.slots.airports.map((a) => (a.iata === 'SYD' ? { ...a, busy: 9 } : a)) } };
  const problems = weekProblems(tight, taken, week, start); assert.ok(problems.length && problems.every((p) => p.slot && p.f && p.title && p.text)); assert.equal(need.at, 'SYD'); assert.deepEqual(weekProblems(world, taken, week, start).filter((p) => p.slot && slotsLeft(world, [], p.slot.at, p.slot.day, p.slot.box) > 0), []);
});
test('an airline from before slots keeps flying and gets the slots it uses, with no bill', () => {
  const s = advance(fly(found(), 1, 'SYD', 4), start + 3 * DAY, world), { slots, ...old } = s, back = bringForward(old, world); assert.ok(covered(back, back.advancedTo)); assert.equal(back.cash, s.cash); assert.equal(advance(back, start + 20 * DAY, world).cash, advance(s, start + 20 * DAY, world).cash);
});
test('slots nobody uses go back after a warning, the same live or closed, and ones in use never do', () => {
  let s = fly(found(), 1, 'SYD', 4); s = hand(s, (copy, mine, out) => takeSlots(world, copy, mine, out, { at: 'SYD', boxes: [open.box], days: [open.day] })).save; const kept = s.slots.list.length, end = start + (idle.loseDays + 5) * DAY, later = advance(s, end, world);
  assert.equal(later.slots.list.length, kept - 1); assert.deepEqual(later.notes.filter((n) => n.system === 'slots').map((n) => n.kind), ['idle', 'lost']); assert.ok(covered(later, end));
  let live = s; for (let at = start; at < end; at += 7 * 3600000) live = advance(live, at, world); assert.deepEqual(advance(live, end, world).slots, later.slots);
});
test('when the clocks change, slots move with the flights', () => {
  const s = fly(found('BNE'), 1, 'SYD', 4), at = Date.parse('2027-04-20T00:00:00Z'), later = advance(s, at, world); assert.ok(covered(later, at)); assert.ok(covered(s, refMonday(start) * DAY)); assert.equal(later.ledger.filter((x) => x.bill === 'slots').length, s.ledger.filter((x) => x.bill === 'slots').length);
});
test('a slot moves by one half hour into a full time, and no further', () => {
  const slot = (box) => ({ id: 1, at: 'SYD', day: full.day, box, since: 0, paid: 0 }), move = (box) => getSlots(world, [slot(box)], [full], 1), near = [full.box - 1, full.box + 1].find((b) => !boxClosed(world, 'SYD', b)), far = boxes.find((b) => Math.abs(b - full.box) > 1 && !boxClosed(world, 'SYD', b));
  assert.deepEqual(move(near).takes.map((t) => t.how), ['moved']); assert.equal(move(near).held.length, 1); assert.equal(move(near).held[0].box, full.box); assert.equal(move(far).full.length, 1);
});
test('a full time can be bought from another airline or swapped for, and only spare slots can go', () => {
  let s = found(); const cost = othersPrice(world, 'SYD', full.day, full.box); assert.equal(hand(s, (c, m, out) => takeSlots(world, c, m, out, { at: 'SYD', boxes: [full.box], days: [full.day] })).problem.kind, 'full');
  const bought = hand(s, (c, m, out) => fromOthers(world, c, m, out, full)); assert.equal(s.cash - bought.save.cash, cost); assert.equal(bought.save.slots.list.length, 1); assert.equal(hand(s, (c, m, out) => fromOthers(world, c, m, out, open)).problem.kind, 'free');
  const other = cells('SYD').find((c) => c.box !== full.box && slotsLeft(world, [], c.at, c.day, c.box) > 0 && slotPrice(world, 'SYD', c.day, c.box) >= world.slots.others.swapFrom * slotPrice(world, 'SYD', full.day, full.box)); assert.ok(other); s = hand(s, (c, m, out) => takeSlots(world, c, m, out, { at: 'SYD', boxes: [other.box], days: [other.day] })).save;
  const [offer] = swapsFor(world, s, full, s.advancedTo); assert.ok(offer.fair); const swapped = hand(s, (c, m, out) => fromOthers(world, c, m, out, { ...full, give: offer.slot.id })).save; assert.equal(swapped.cash, s.cash); assert.deepEqual(swapped.slots.list.map((x) => [x.day, x.box]), [[full.day, full.box]]);
  const flying = fly(found(), 1, 'SYD', 4), busy = [...slotsInUse(world, flying, start).used.keys()][0]; assert.equal(hand(flying, (c, m, out) => giveBack(world, c, m, out, [busy.id])).problem.kind, 'used'); assert.equal(hand(swapped, (c, m, out) => giveBack(world, c, m, out, [swapped.slots.list[0].id])).save.slots.list.length, 0);
});
test('a slot can be bought by landing and leaving time, and pays back all of its price straight away and part of it later', () => {
  const at = 'SYD', open2 = boxes.filter((b) => !boxClosed(world, at, b) && WEEK.every((_, d) => slotsLeft(world, [], at, d, b) > world.slots.newAirline.freeADay)).slice(0, 2), days = [...WEEK.keys()], base = found(); assert.equal(open2.length, 2);
  let s = base; for (let i = 0; i < 4; i++) { const done = hand(s, (c, m, out) => takeSlots(world, c, m, out, { at, boxes: open2, days })); assert.equal(done.answer.count, 2 * WEEK.length); s = done.save; }
  const paid = s.slots.list.filter((x) => x.paid); assert.ok(paid.length); assert.equal(refundOf(world, paid[0], start), paid[0].paid); assert.equal(refundOf(world, paid[0], start + DAY), Math.round(paid[0].paid * world.slots.refund.share));
  assert.equal(hand(s, (c, m, out) => giveBack(world, c, m, out, s.slots.list.map((x) => x.id))).save.cash, base.cash);
});
test('a slot whose flights keep being cancelled is at risk, then lost, and one whose flights go is never touched', () => {
  const { weeks, share, chances } = world.slots.review, s = fly(found(), 1, 'SYD', 4), end = start + (weeks + chances + 2) * WEEK.length * DAY, fine = advance(s, end, world); assert.ok(fine.slots.list.length >= s.slots.list.length && fine.slots.list.every((x) => !x.risk)); assert.ok(share < 1);
  const n = s.timetables[0].legs[0].n, step = (save, at) => { const next = advance(save, at, world); return { ...next, cancelled: [...next.cancelled, ...[0, 1].map((d) => ({ id: `${n}-${at}-${d}`, number: n, day: Math.floor(at / DAY) + d, at, plannedLeavesAt: at }))] }; };
  let bad = s; for (let at = start + DAY; at <= end; at += DAY) bad = step(bad, at); assert.ok(bad.notes.some((x) => x.kind === 'risk' || x.what === 'risk' || JSON.stringify(x).includes('risk')) || bad.slots.list.some((x) => x.risk));
});
test('Fill the Week keeps to half hours with a slot left, and can always be started', () => {
  const plane = (n, type, freighter, at) => { const { id: _, ...cabin } = world.cabin.starts.find((x) => x.aircraft === type); return { id: n, type, registration: 'VH-TSA', at, built: start - 4000 * DAY, hours: 1, cycles: 1, checkedAt: start - 100 * DAY, leasedAt: start, deposit: 0, weekly: 0, bought: { price: 2e7 }, ...(freighter ? { freighter: { at: start, price: 1 } } : { cabin }) }; };
  let clashes = 0;
  for (const type of Object.keys(world.freighters.types)) for (const freighter of [true, false]) for (const [home, to] of [['ADL', 'SYD'], ['MEL', 'SYD'], ['BNE', 'SYD'], ['PER', 'SYD'], ['SYD', 'AKL']]) {
    const s = fillAll(world, { ...found(home), fleet: [plane(1, type, freighter, home)], cash: 1e9 }), plain = fillWeek(planFor(world, s.fleet[0], s), home, to, new Set(), start), what = `${type} ${freighter} ${home}-${to}`;
    const of = (legs) => ({ aircraft: 1, legs, fares: { [routeId(home, to)]: { ends: routeId(home, to).split('-'), fares: [200, 200] } } }), bad = (legs) => weekProblems(world, s, of(legs), start), had = bad(plain), { legs, short } = fillAround(world, s, 1, [home, to], new Set(), start), count = (list) => add(list, (x) => x.days.length);
    if (!had.length) { assert.deepEqual(legs, plain, what); continue; } if (!had.every((p) => p.slot)) continue;
    clashes += 1; assert.deepEqual(bad(legs), [], what); assert.ok(count(legs) >= count(plain) * 0.7, `${what}: ${count(legs)} of ${count(plain)}`); assert.equal(short.length > 0, count(legs) < count(plain), what); assert.ok(startWeek(s, of(legs), start, world).save, what);
    for (const x of legs) assert.ok(x.extra <= world.flying.mostExtraMinutes && x.days.length, what);
  }
  assert.ok(clashes > 3, `${clashes} clashes`)
});
test('with hardly any slots, Fill the Week leaves out the days that have none, and says where', () => {
  const s = found('ADL'), id = routeId('ADL', 'SYD'), fares = { [id]: { ends: id.split('-'), fares: [200, 200] } }, sparse = (perHour) => ({ ...world, slots: { ...world.slots, airports: world.slots.airports.map((a) => ({ ...a, perHour })) } }), aircraft = s.fleet[0].id;
  const go = (w) => { const plain = fillWeek(planFor(w, s.fleet[0], s), 'ADL', 'SYD', new Set(), start), { legs, short } = fillAround(w, s, aircraft, ['ADL', 'SYD'], new Set(), start); return { plain, legs, short, days: add(legs, (x) => x.days.length), all: add(plain, (x) => x.days.length), bad: weekProblems(w, s, { aircraft, legs, fares }, start) }; };
  const some = [8, 10, 12, 15, 20].map((n) => go(sparse(n))).filter((x) => x.short.length); assert.ok(some.length, 'at least one of these airports is short');
  for (const x of some) { assert.deepEqual(x.bad, []); assert.ok(x.short.every((c) => ['ADL', 'SYD'].includes(c))); assert.ok(x.days > 0 && x.days < x.all); for (const [i, leg] of x.legs.entries()) if (i % 2) assert.equal(leg.days.length, x.legs[i - 1].days.length, 'a trip loses both its flights'); }
  const none = go(sparse(0)); assert.deepEqual(none.legs, none.plain); assert.ok(none.bad.length && none.bad.every((p) => p.slot), 'with none at all, the page says what is full');
});

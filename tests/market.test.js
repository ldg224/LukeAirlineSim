// The Used Market after The Great Reset: the first aircraft, who gets what, what it costs, and selling your own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import './slow-pace.js';
import { cutShort } from '../sim/shorter.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { advance, act, airlineFares, planFor, startWeek } from '../sim/live.js';
import { fillWeek } from '../sim/timetable.js';
import { inOldPaint } from '../sim/fleet.js';
import { historyOf, paintJob, paintNow, paintWaits, stopPainting } from '../sim/fleet-work.js';
import { fitCabin } from '../sim/systems/seats.js';
import { usedOn, usedTerms, leavingOf, newQuote, levelNow, marketOf } from '../sim/aircraft-market.js';
import { find } from '../sim/cabin.js';
import { YOU, bringBack, cantTake, closeOf, closesOn, gapOf, goesFor, handOver, levelOf, levelOfOffer, listed, listingOf, newAt, newRent, orderNew as orderFor, priceLike, pricesOf, rentAgain, settle, takeListed, waitFor } from '../sim/market.js';
import { cantSell, closingSoon, keepIt, leaveLater, makeOffer, recordFrom, round, sellOne, takeNow, today } from '../sim/systems/market.js';
import { giveUp, orderNew } from '../sim/systems/orders.js';

const DAY = 24 * 60 * 60 * 1000, START = Date.UTC(2027, 0, 4), after = { ...world, living: { ...world.living, on: true } }, rules = world.market;
// A new airline with nobody else flying, so each rule can be looked at by itself. meet gives it other airlines, for the tests that hand one of them an aircraft.
const alone = (save) => (save.living ? { ...save, living: { ...save.living, airlines: {}, gone: world.airlines.airlines.map(({ id }) => ({ id })) } } : save);
const begin = (home = 'MEL', w = after) => alone(bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home, colour: '#07402f' }, START, w), w));
const meet = (save, ...ids) => { for (const id of ids) save.living.airlines[id] = { since: save.living.began, cash: 0, planes: [], routes: {}, last: 0, poor: 0 }; return save; };
const rich = (save) => ({ ...save, cash: 1e9 }), later = (save, days) => advance(save, START + days * DAY, world), at = (days) => START + days * DAY;
const take = (save, now, ask) => act(save, now, world, 'market', (mine, copy, out) => takeNow(world, copy, out, ask, now));
// A pair of hands for changing a copy of a save by itself, with what it paid and told.
const hands = (save) => { const seen = { paid: [], got: [], told: [] }; return { seen, canPay: (n) => n <= save.cash, pay: (bill, n) => { save.cash -= n; seen.paid.push([bill, n]); }, receive: (bill, n) => { save.cash += n; seen.got.push([bill, n]); }, tell: (kind, note) => seen.told.push({ kind, ...note }), chosen() {} }; };

test('a new world starts with the same aircraft for sale every time, each with a past', () => {
  const save = begin(), list = listed(world, save); assert.equal(list.length, world.reset.aircraft.length); assert.deepEqual(list, begin().market.list); assert.ok(isUsableSave(save, save.version, world));
  for (const x of world.reset.aircraft) { assert.ok(world.aircraftTypes.types.some((t) => t.id === x.type && !t.left)); assert.equal(find(world.cabin.starts, x.cabin).aircraft, x.type); assert.ok(world.airports.some((a) => a.iata === x.at)); assert.ok(world.oldAirlines.airlines.some((a) => a.id === x.was)); }
  assert.equal(new Set(list.map((x) => x.registration)).size, list.length);
  const living = new Set(world.airlines.airlines.map((a) => a.id)); assert.ok(world.oldAirlines.airlines.every((a) => !living.has(a.id)));
});
test('an airline from before the reset keeps the market it had', () => {
  const save = begin('MEL', world); assert.equal(save.market, undefined); assert.ok(usedOn(world, save, START).length > world.reset.aircraft.length); assert.ok(usedTerms(world, usedOn(world, save, START)[0]).length > 1); assert.equal(levelNow(world, save), null); assert.equal(later(save, 9).market, undefined);
});
test('every new airline finds aircraft that suit its home held for it, and they wait for the player', () => {
  for (const home of ['MEL', 'NAN', 'GUM', 'DRW', 'AKL']) { const held = begin(home).market.list.filter((x) => x.held?.airline === YOU); assert.equal(held.length, rules.held.count, home); }
  assert.ok(later(begin(), 6).market.list.some((x) => x.held?.airline === YOU));
  const save = meet(structuredClone(begin()), 'someone'), day = save.living.began + 1, made = bringBack(world, save, { airline: 'someone', home: 'SIN', day }); assert.equal(made.length, rules.held.count); assert.ok(made.every((x) => x.held.airline === 'someone')); assert.equal(save.market.short, save.market.list.length - world.reset.aircraft.length);
  const [first] = made; assert.equal(cantTake(world, save, first, YOU, day), 'held'); assert.equal(takeListed(world, save, { id: first.id, airline: 'someone', day }).aircraft, first); assert.ok(!save.market.list.some((x) => x.held?.airline === 'someone'));
  assert.equal(takeListed(world, save, { id: made[1].id, airline: 'someone', day }).problem, 'offers');
});
test('in the first week you may take one, as listed, and it keeps its registration, colours, cabin and past', () => {
  const save = begin(), x = save.market.list.find((y) => !y.engines.first), done = take(save, at(0), { id: x.id, kind: 'lease' }), [plane] = done.save.fleet;
  assert.equal(plane.registration, x.registration); assert.equal(plane.weekly, x.weekly); assert.equal(plane.deposit, x.weekly * rules.rent.depositWeeks); assert.equal(plane.wears, x.livery); assert.deepEqual(plane.past, x.past); assert.equal(plane.came, x.came); assert.equal(plane.engineBuilt, x.engines.built);
  assert.equal(save.cash - done.save.cash, plane.deposit); assert.ok(!listingOf(done.save, x.id)); assert.ok(!done.save.market.list.some((y) => y.held)); assert.equal(take(done.save, at(1), { id: done.save.market.list[0].id, kind: 'lease' }).problem.kind, 'offers');
  const back = recordFrom(world, done.save, plane, at(0)); assert.equal(back.livery, x.livery); assert.deepEqual(back.past, x.past); assert.equal(back.engines.built, x.engines.built); assert.equal(back.engines.first, false);
  const bought = take(rich(save), at(0), { id: x.id, kind: 'buy' }).save.fleet[0]; assert.equal(bought.bought.price, x.value); assert.equal(bought.weekly, 0); assert.ok(bought.cabin.cabins.length);
});
test('after that it goes to the best offer, and what nobody wants can be taken as listed', () => {
  let save = rich(later(begin(), 8)); const [x, y] = save.market.list.filter((z) => !z.held), now = at(8); assert.equal(take(save, now, { id: x.id, kind: 'lease' }).problem.kind, 'offers');
  const offer = (s, ask) => act(s, now, world, 'market', (mine, copy, out) => makeOffer(world, copy, out, ask, now)); assert.deepEqual(offer(save, { id: x.id, kind: 'lease', amount: x.weekly - 1 }).problem, { kind: 'low', least: x.weekly });
  save = offer(save, { id: x.id, kind: 'lease', amount: x.weekly + 1000 }).save; save = offer(save, { id: x.id, kind: 'lease', amount: x.weekly + 2000 }).save; assert.equal(save.market.offers.length, 1);
  const closes = closeOf(world, save, x, today(world, save, now)); assert.ok(closesOn(world, closes)); save = advance(save, now + (closes - today(world, save, now) + 1) * DAY, world);
  assert.equal(save.fleet[0].registration, x.registration); assert.equal(save.fleet[0].weekly, x.weekly + 2000); assert.deepEqual(save.market.offers, []); assert.ok(save.notes.some((m) => m.kind === 'won')); assert.ok(listingOf(save, y.id).free); assert.equal(take(save, save.advancedTo, { id: y.id, kind: 'lease' }).problem.kind, 'waits'); assert.equal(take({ ...save, market: { ...save.market, had: {} } }, save.advancedTo, { id: y.id, kind: 'lease' }).save.fleet.length, 2); assert.ok(isUsableSave(save, save.version, world));
});
test('an airline that could win two gets the one it offered most for beside a new aircraft, however little the other was listed for', () => {
  const save = meet(structuredClone(later(begin(), 8)), 'a'); save.market.list.forEach((x) => { x.held = null; }); const [x, y] = save.market.list; x.type = y.type; x.weekly = Math.round(y.weekly / 10);
  const ask = (w, s, l) => (l === x ? [{ airline: 'a', weekly: x.weekly * 3 }] : l === y ? [{ airline: 'a', weekly: Math.round(y.weekly * 1.5) }] : []), all = settle(world, save, save.living.began + 10, () => true, ask), won = (l) => all.find((r) => r.listing === l).winner?.airline ?? null; assert.equal(won(y), 'a'); assert.equal(won(x), null);
});
test('the highest offer wins, an airline wins one a round, and a price counts as a year of a higher rent', () => {
  const save = meet(structuredClone(later(begin(), 8)), 'a', 'b', 'c'); save.market.list.forEach((x) => { x.held = null; }); const [x, y, z] = save.market.list, day = save.living.began + 10; save.market.offers = [{ listing: z.id, kind: 'buy', amount: priceLike(world, z, z.weekly * 2) }];
  const ask = (w, s, l) => (l === x ? [{ airline: 'a', weekly: x.weekly * 3 }, { airline: 'b', weekly: x.weekly * 2 }] : l === y ? [{ airline: 'a', weekly: y.weekly * 2 }, { airline: 'b', weekly: y.weekly * 1.5 }, { airline: 'c', weekly: y.weekly - 100 }] : l === z ? [{ airline: 'c', weekly: z.weekly * 1.9 }] : []);
  const who = (can) => { const all = settle(world, save, day, can, ask); return [x, y, z].map((l) => all.find((r) => r.listing === l).winner?.airline ?? null); };
  assert.deepEqual(who(() => true), ['a', 'b', YOU]); assert.deepEqual(who(() => false), ['a', 'b', 'c']); assert.ok(Math.abs(levelOfOffer(world, z, save.market.offers[0]) - 2) < 0.01);
  assert.equal(settle(world, save, day, () => true, ask).find((r) => r.listing === y).offers.length, 2);
  const cash = save.cash = 1e9, out = hands(save); round(world, save, START + 10 * DAY, day, out, ask); assert.equal(save.fleet[0].bought.price, cash - save.cash); assert.equal(save.market.results.length, 3); assert.equal(levelOf(world, save), 1);
  assert.ok([x, y, z].every((l) => !listingOf(save, l.id)));
});
test('aircraft come back a few at a time, wait four weeks, and stop while enough are for sale', () => {
  let save = begin(), came = new Set(); const first = new Set(save.market.list.map((x) => x.id));
  for (let day = 1; day <= 90; day++) { save = later(save, day); const list = save.market.list; for (const x of list) if (!first.has(x.id)) came.add(x.id); if (day > rules.daysForSale + 1) assert.ok(list.length <= rules.back.stopAt); assert.ok(list.every((x) => x.held || save.living.began + day - x.day <= rules.daysForSale + 1)); if (day < rules.firstWeek.days) assert.equal(came.size, 0); }
  const fresh = save.market.list.find((x) => x.because.id === 'back'); assert.equal(fresh.livery, null); assert.ok(came.size > 0); assert.equal(new Set(save.market.list.map((x) => x.registration)).size, save.market.list.length);
  // With room for all of them, a week brings what it should.
  const open = { ...world, market: { ...rules, back: { ...rules.back, stopAt: 1000 } } }; let wide = begin(); const { next } = wide.market; for (let day = 1; day <= 49; day++) wide = advance(wide, at(day), open); assert.ok(Math.abs(wide.market.next - next - 6 * rules.back.aWeek) <= 2);
});
test('your own goes on the same list, can\'t fly while it is there, and is sold to whoever offers most', () => {
  const x = begin().market.list[0]; let save = take(rich(begin()), at(0), { id: x.id, kind: 'buy' }).save; const [plane] = save.fleet; assert.equal(cantSell(world, save, plane), null);
  save = meet(structuredClone(later(save, 8)), world.airlines.airlines[0].id); const now = at(8), { listing } = sellOne(world, save, plane.id, now); assert.equal(cantSell(world, save, save.fleet[0]), 'selling'); assert.equal(listing.value <= plane.bought.price, true); assert.equal(cantTake(world, save, listing, YOU, today(world, save, now)), 'yours');
  const kept = structuredClone(save); keepIt(kept, plane.id); assert.equal(cantSell(world, kept, kept.fleet[0]), null);
  const day = today(world, save, now) + 3, out = hands(save), before = save.cash; round(world, save, at(11), day, out, (w, s, l) => (l.id === listing.id ? [{ airline: world.airlines.airlines[0].id, weekly: listing.weekly * 2 }] : []));
  const price = priceLike(world, listing, listing.weekly * 2); assert.equal(save.fleet.length, 0); assert.equal(save.cash - before, price - Math.round(price * rules.sellerFee)); assert.ok(out.seen.told.some((m) => m.kind === 'sold'));
  // Nobody wants it: it comes back to the player.
  const alone = structuredClone(kept); sellOne(world, alone, plane.id, now); const end = advance(alone, at(8 + rules.daysForSale + 2), world); assert.equal(end.fleet.length, 1); assert.ok(end.notes.some((m) => m.kind === 'unsold'));
});
test('one you hand back is there for everybody, with you in its past', () => {
  const save = take(begin(), at(0), { id: begin().market.list[0].id, kind: 'lease' }).save, [plane] = save.fleet, end = act(save, at(1), world, 'orders', (mine, copy, out) => giveUp(world, copy, out, plane.id, at(1))).save;
  assert.equal(end.fleet.length, 0); const x = end.market.list.find((y) => y.registration === plane.registration); assert.equal(x.past.at(-1).airline, YOU); assert.equal(x.livery, plane.wears); assert.equal(x.because.id, 'gave-up');
});
test('new aircraft come by the same rule for every airline, a few at once and then one at a time, and cost more while used ones are dear', () => {
  const save = rich(begin()), type = 'a320neo', design = world.cabin.starts.find((s) => s.aircraft === type), ask = { type, count: 5, finance: 'lease', design, engines: marketOf(world, type).engines[0], letters: 'AAA' }, day = save.living.began;
  const done = act(save, at(0), world, 'orders', (mine, copy, out) => orderNew(world, copy, out, ask, at(0))), { readyAtOnce } = world.orders, gap = gapOf(world, type); assert.equal(done.problem, undefined); assert.equal(done.save.fleet.length, readyAtOnce); assert.deepEqual(done.save.orders.waiting.map((w) => Math.round((w.dueAt - at(0)) / DAY / gap)), [1, 2]);
  const copy = structuredClone(done.save), dues = Array.from({ length: 5 }, () => orderFor(world, copy, { airline: 'someone', type, day }).dueDay - day); assert.deepEqual(dues, [0, 0, 0, Math.ceil(gap), Math.ceil(2 * gap)]); assert.ok(waitFor(world, copy, 'someone', type, day) > 0); assert.equal(waitFor(world, copy, 'another', type, day), 0); assert.equal(gapOf(world, type) * 24, world.orders.thenEveryHours.narrow);
  const one = { ...ask, count: 1 }, usual = newQuote(world, { ...one, level: 1 }), dear = newQuote(world, { ...one, level: 2 }), bought = (level) => newQuote(world, { ...one, finance: 'buy', level }).each; assert.equal(usual.each, marketOf(world, type).newPrice); assert.ok(Math.abs(dear.weekly - 2 * usual.weekly) <= 100); assert.ok(bought(2) > bought(1) && bought(2) < 2 * bought(1));
  const mine = later(done.save, 8).fleet; assert.equal(mine.length, 5); assert.equal(mine[0].lease.yearly, true); assert.equal(mine[0].wears, undefined);
});
test('a rent is set again after a year, and never goes up', () => {
  const x = begin().market.list[0]; let save = take(rich(begin()), at(0), { id: x.id, kind: 'lease' }).save; save = structuredClone(save); save.fleet[0].weekly = x.weekly * 3; const { until } = save.fleet[0].lease;
  const next = advance(save, until + 2 * DAY, world), [plane] = next.fleet; assert.ok(plane.weekly < x.weekly * 1.5); assert.ok(plane.lease.until > until); assert.ok(next.notes.some((m) => m.kind === 'rent-set'));
  assert.equal(rentAgain(world, next, recordFrom(world, next, plane, until), 100, until), 100);
});
test('an aircraft keeps its old paint until a new cabin, a medium or big check, or a few minutes of its own', () => {
  const save = take(begin(), at(0), { id: begin().market.list.find((y) => y.type === 'dash8-300').id, kind: 'lease' }).save, [plane] = save.fleet, was = structuredClone(save); assert.ok(inOldPaint(plane));
  const done = act(save, at(1), world, 'market', (m, copy, out) => paintNow(world, copy, out, plane.id, at(1))), [after_] = done.save.fleet; assert.equal(done.problem, undefined); assert.ok(!inOldPaint(after_)); assert.equal(after_.readyAt, at(1) + rules.repaint.minutes * 60 * 1000); assert.equal(done.save.cash, advance(was, at(1), world).cash);
  assert.equal(paintJob(world, done.save, after_, at(1)).why, 'same'); assert.equal(act(done.save, at(1), world, 'market', (m, copy, out) => paintNow(world, copy, out, plane.id, at(1))).problem.kind, 'same'); assert.ok(historyOf(world, done.save, after_).list.some((x) => x.kind === 'painted')); assert.ok(historyOf(world, done.save, after_).list.some((x) => x.kind === 'before'));
  const other = world.cabin.starts.find((s) => s.aircraft === 'dash8-300' && s.id !== plane.came) ?? { ...world.cabin.starts.find((s) => s.aircraft === 'dash8-300') }, { id: _, ...design } = structuredClone(other), fitted = act(rich(save), at(1), world, 'seats', (m, copy, out) => fitCabin(world, copy, out, plane.id, design, at(1)));
  if (!fitted.problem) assert.ok(!inOldPaint(fitted.save.fleet[0]));
  assert.ok(isUsableSave(done.save, done.save.version, world));
});
test('a rent ties you for its first year only, and an aircraft in the air leaves at the first midnight after it lands', () => {
  let save = structuredClone(take(begin(), at(0), { id: begin().market.list.find((y) => y.type === 'dash8-300').id, kind: 'lease' }).save); const [plane] = save.fleet, now = at(0);
  assert.equal(leavingOf(world, save, plane, now).fee, world.orders.breakWeeks * plane.weekly); assert.equal(leavingOf(world, save, plane, now + 366 * DAY).fee, 0); assert.equal(leavingOf(world, save, plane, now + 366 * DAY).amount, plane.deposit);
  plane.at = 'MEL'; const ends = ['HBA', 'MEL'], legs = fillWeek(planFor(world, plane, save), 'MEL', 'HBA', new Set(), now), week = startWeek(save, { aircraft: plane.id, legs, fares: { 'HBA-MEL': { ends, fares: airlineFares(world, save, ends, now) } } }, now, world); assert.equal(week.problem, undefined); save = week.save;
  let t = now + 2 * DAY; while (!(save = advance(save, t, world)).flights.some((f) => f.left && !f.landed)) t += 10 * 60 * 1000;
  assert.equal(act(save, t, world, 'orders', (m, copy, out) => giveUp(world, copy, out, plane.id, t)).problem.kind, 'flying');
  const { save: going, problem, answer } = act(rich(save), t, world, 'market', (m, copy, out) => leaveLater(world, copy, out, plane.id, t)); assert.equal(problem, undefined); assert.ok(answer.landsAt > t); assert.ok(!going.flights.some((f) => f.seats && !f.known && !f.left)); assert.ok(going.cancelled.some((f) => f.why === rules.goesBack.why)); assert.equal(cantSell(world, going, { ...going.fleet[0], bought: { price: 1 } }), 'leaving');
  const gone = advance(going, answer.landsAt + DAY, world); assert.equal(gone.fleet.length, 0); assert.ok(!gone.flights.some((f) => !f.landed)); assert.ok(gone.notes.some((n) => n.kind === 'left' && n.registration === plane.registration)); assert.ok(gone.market.list.some((x) => x.registration === plane.registration && x.because.id === 'gave-up'));
});
test('the Dashboard hears of your offers and your aircraft for sale that close soon', () => {
  const later_ = structuredClone(rich(later(begin(), 9))), x = later_.market.list.find((y) => !y.free && !y.by && !y.held), h = hands(later_); assert.deepEqual(closingSoon(world, later_, later_.advancedTo), []);
  assert.equal(makeOffer(world, later_, h, { id: x.id, kind: 'lease', amount: x.weekly }, later_.advancedTo).problem, undefined); const [soon] = closingSoon(world, later_, later_.advancedTo, rules.daysForSale); assert.equal(soon.listing.id, x.id); assert.equal(soon.offer.amount, x.weekly); assert.ok(soon.closes > later_.advancedTo); assert.deepEqual(closingSoon(world, begin('MEL', world), START), []);
});
test('one dear old aircraft doesn\'t make every new one dear, and what the last winners paid shows for young and old alike', () => {
  const save = structuredClone(begin()), asNew = (type) => newQuote(world, { type, count: 1, finance: 'lease', level: 1 }).weekly, win = (type, listed_, amount) => ({ type, listed: listed_, level: amount / listed_, winner: { airline: 'a', kind: 'lease', amount } });
  assert.equal(levelOf(world, save), 1); const dash = save.market.list.find((x) => x.type === 'dash8-300'), jet = save.market.list.find((x) => x.type === 'a320-200'); assert.equal(goesFor(world, save, dash), dash.weekly);
  save.market.results = [win('a320-200', 40000, 3 * asNew('a320-200')), win('b737-800', 30000, 3 * asNew('b737-800')), win('e190', 500, 3 * asNew('e190'))]; assert.ok(Math.abs(levelOf(world, save) - 3) < 1e-9);
  assert.ok(Math.abs(newRent(world, save, 'a320neo') - 3 * asNew('a320neo')) <= 200); for (const x of [dash, jet]) assert.ok(Math.abs(goesFor(world, save, x) - 3 * asNew(x.type)) <= 200); assert.equal(rentAgain(world, save, jet, 1e9, START), goesFor(world, save, jet));
  save.market.results = [win('dash8-300', dash.weekly, dash.weekly)]; assert.equal(levelOf(world, save), 1); assert.ok(goesFor(world, save, jet) >= jet.weekly);
});
test('an airline that joins finds its first aircraft while the player is flying, and the player\'s routes make no difference to them', () => {
  let save = structuredClone(take(begin(), at(0), { id: begin().market.list.find((y) => y.type === 'dash8-300').id, kind: 'lease' }).save); const [plane] = save.fleet, still = structuredClone(save); plane.at = 'MEL';
  const ends = ['HBA', 'MEL'], week = startWeek(save, { aircraft: plane.id, legs: fillWeek(planFor(world, plane, save), 'MEL', 'HBA', new Set(), at(0)), fares: { 'HBA-MEL': { ends, fares: airlineFares(world, save, ends, at(0)) } } }, at(0), world); assert.equal(week.problem, undefined);
  const joins = (s) => bringBack(world, meet(structuredClone(s), 'someone'), { airline: 'someone', home: 'MEL', day: save.living.began + 4 }).map((x) => x.type); assert.equal(joins(week.save).length, rules.held.count); assert.deepEqual(joins(week.save), joins(still));
});
test('a used aircraft is never listed for as much as a new one, and costs less the older it is', () => {
  const { yearDays } = world.orders, at = START; for (const { id, newPrice, engines } of world.aircraftMarket.types) {
    let last = newAt(after, id, newPrice, 1).price; for (const years of [1 / 100, 1, 2, 5, 10, 20]) { const built = at - years * yearDays * DAY, { value } = pricesOf(after, { type: id, built, checkedAt: built, engines: { make: engines[0], built } }, at); assert.ok(value < last, `${id} after ${years} years: ${value} beside ${last}`); last = value; }
  }
});

test('after a used aircraft everyone waits before the next, the player too, but not for the first one or one that is held', () => {
  const { restDays } = world.market.rounds, save = structuredClone(begin()), day = save.living.began + world.market.firstWeek.days + 3, [x, y, held] = save.market.list.filter((z) => !z.held); held.held = { airline: YOU, until: day + 9 }; x.free = y.free = true;
  assert.equal(cantTake(after, save, x, YOU, day), null); assert.equal(cantTake(after, { ...save, market: { ...save.market, had: { [YOU]: day } } }, held, YOU, day), null); handOver(after, save, x, YOU, day); assert.equal(save.market.had[YOU], day);
  for (const [d, no] of [[day, 'waits'], [day + restDays - 1, 'waits'], [day + restDays, null]]) assert.equal(cantTake(after, save, y, YOU, d), no); assert.equal(cantTake(after, save, y, 'bluegum', day), null);
  save.market.offers = [{ listing: y.id, kind: 'lease', amount: 1e9 }]; const round = (d) => settle(after, save, d, () => true, (_, __, z) => (z === y ? [{ airline: 'bluegum', weekly: z.weekly }] : [])).find((z) => z.listing === y);
  assert.equal(round(day + 1).winner.airline, 'bluegum'); assert.equal(round(day + restDays).winner.airline, YOU); save.market.had = { bluegum: day }; assert.equal(round(day + 1).winner.airline, YOU);
});
test('the player can offer again as soon as the offers close after the wait, and taking one as listed takes back the offers it stops', () => {
  const { restDays } = world.market.rounds, save = rich(structuredClone(later(begin(), 8))), now = at(8), day = today(after, save, now), [x, z] = save.market.list.filter((w) => !w.held && !w.free); z.free = true; const closes = closeOf(after, save, x, day);
  save.market.had = { [YOU]: closes - restDays }; assert.equal(cantTake(after, save, x, YOU, day), 'offers'); save.market.had = { [YOU]: closes - restDays + 1 }; assert.equal(cantTake(after, save, x, YOU, day), 'waits'); assert.equal(settle(after, save, closes, () => true, () => []).some((r) => r.winner), false); delete save.market.had;
  const offered = act(save, now, after, 'market', (mine, copy, out) => makeOffer(after, copy, out, { id: x.id, kind: 'lease', amount: x.weekly }, now)).save; assert.equal(offered.market.offers.length, 1); assert.deepEqual(take(offered, now, { id: z.id, kind: 'lease' }).save.market.offers, []);
});
test('a painting can be called off until it starts, and long work in an older save is cut short', () => {
  const save = take(begin(), at(0), { id: begin().market.list.find((y) => y.type === 'dash8-300').id, kind: 'lease' }).save, [plane] = save.fleet, { wears } = plane, now = at(1), painted = act(save, now, world, 'market', (m, copy, out) => paintNow(world, copy, out, plane.id, now)).save;
  const [mine] = painted.fleet; assert.ok(!paintWaits(mine, now)); assert.equal(act(painted, now, world, 'market', (m, copy, out) => stopPainting(copy, out, plane.id, now)).problem.kind, 'started');
  const waits = structuredClone(painted); waits.fleet[0].toPaint.startsAt = now + 60 * 60 * 1000; waits.fleet[0].readyAt = waits.fleet[0].painting = now + 65 * 60 * 1000; const back = act(waits, now, world, 'market', (m, copy, out) => stopPainting(copy, out, plane.id, now)).save.fleet[0]; assert.equal(back.wears, wears); assert.ok(inOldPaint(back) && back.readyAt === now && !back.painting);
  const old = structuredClone(painted); old.fleet[0].readyAt = old.fleet[0].painting = now + 2 * DAY; delete old.fleet[0].toPaint; const r = old.maintenance.planes[plane.id]; r.job = { kind: 'medium', place: 'call-out', name: 'x', iata: plane.at, cost: 1, startsAt: now - DAY, until: now + 6 * DAY, resumesAt: now + 6 * DAY };
  assert.ok(isUsableSave(old, old.version, world)); const next = advance(old, now + 60 * 60 * 1000, world); const { until } = next.maintenance.planes[plane.id].job; assert.ok(until > now && until < now + 6 * DAY); assert.equal(next.fleet[0].readyAt, until, 'still in its check'); const end = now + 7 * DAY; assert.deepEqual(advance(next, end, world), advance(old, end, world));
  // Orders from when all airlines shared one line with the makers follow today's rule, and are never later than promised.
  const early = structuredClone(painted), type = 'a320neo', { day } = early.living; delete early.market.lines; early.market.makers = Array.from({ length: 5 }, () => ({ airline: 'someone', type, dueDay: day + 20, weekly: 1 })); cutShort(world, early); assert.deepEqual(early.market.makers.map((m) => m.dueDay - day), [0, 0, 0, 1, 1]); assert.equal(early.market.lines.someone[type], day + 5 * gapOf(world, type));
});

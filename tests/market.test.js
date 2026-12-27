// The Used Market after The Great Reset: the first aircraft, who gets what, what it costs, and selling your own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { advance, act } from '../sim/live.js';
import { usedOn, usedTerms, newQuote, levelNow, marketOf } from '../sim/aircraft-market.js';
import { find } from '../sim/cabin.js';
import { YOU, bringBack, cantTake, closeOf, closesOn, levelOf, levelOfOffer, listed, listingOf, newRent, orderNew as orderFor, priceLike, rentAgain, settle, takeListed, waitFor } from '../sim/market.js';
import { cantSell, keepIt, makeOffer, recordFrom, round, sellOne, takeNow, today } from '../sim/systems/market.js';
import { giveUp, orderNew } from '../sim/systems/orders.js';

const DAY = 24 * 60 * 60 * 1000, START = Date.UTC(2027, 0, 4), after = { ...world, living: { ...world.living, on: true } }, rules = world.market;
// Nobody else is flying here, so that each rule can be looked at by itself. What the other airlines do with the market is in living.test.js.
const alone = (save) => (save.living ? { ...save, living: { ...save.living, airlines: {}, gone: world.airlines.airlines.map(({ id }) => ({ id })) } } : save);
// Airlines that can be given an aircraft, for a rule that ends with one.
const meet = (save, ...ids) => { for (const id of ids) save.living.airlines[id] = { since: save.living.began, cash: 0, planes: [], routes: {}, last: 0, poor: 0 }; return save; };
const begin = (home = 'MEL', w = after) => alone(bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home, colour: '#07402f' }, START, w), w));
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
  assert.equal(save.fleet[0].registration, x.registration); assert.equal(save.fleet[0].weekly, x.weekly + 2000); assert.deepEqual(save.market.offers, []); assert.ok(save.notes.some((m) => m.kind === 'won')); assert.ok(listingOf(save, y.id).free); assert.equal(take(save, save.advancedTo, { id: y.id, kind: 'lease' }).save.fleet.length, 2); assert.ok(isUsableSave(save, save.version, world));
});
test('the highest offer beside the listed rent wins, an airline wins one a round, and a price counts as a year of a higher rent', () => {
  const save = meet(structuredClone(later(begin(), 8)), 'a', 'b', 'c'); save.market.list.forEach((x) => { x.held = null; }); const [x, y, z] = save.market.list, day = save.living.began + 10; save.market.offers = [{ listing: z.id, kind: 'buy', amount: priceLike(world, z, z.weekly * 2) }];
  const ask = (w, s, l) => (l === x ? [{ airline: 'a', weekly: x.weekly * 3 }, { airline: 'b', weekly: x.weekly * 2 }] : l === y ? [{ airline: 'a', weekly: y.weekly * 2 }, { airline: 'b', weekly: y.weekly * 1.5 }, { airline: 'c', weekly: y.weekly - 100 }] : l === z ? [{ airline: 'c', weekly: z.weekly * 1.9 }] : []);
  const who = (can) => { const all = settle(world, save, day, can, ask); return [x, y, z].map((l) => all.find((r) => r.listing === l).winner?.airline ?? null); };
  assert.deepEqual(who(() => true), ['a', 'b', YOU]); assert.deepEqual(who(() => false), ['a', 'b', 'c']); assert.ok(Math.abs(levelOfOffer(world, z, save.market.offers[0]) - 2) < 0.01);
  assert.equal(settle(world, save, day, () => true, ask).find((r) => r.listing === y).offers.length, 2);
  const cash = save.cash = 1e9, out = hands(save); round(world, save, START + 10 * DAY, day, out, ask); assert.equal(save.fleet[0].bought.price, cash - save.cash); assert.equal(save.market.results.length, 3); assert.equal(levelOf(world, save), 2); assert.equal(newRent(world, save, 'a320neo') > newRent(world, begin(), 'a320neo'), true);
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
test('new aircraft come in one line for every airline, five on order each, and cost more while used ones are dear', () => {
  const save = rich(begin()), type = 'a320neo', design = world.cabin.starts.find((s) => s.aircraft === type), ask = { type, count: 2, finance: 'lease', design, engines: marketOf(world, type).engines[0], letters: 'AAA' }, day = save.living.began;
  const done = act(save, at(0), world, 'orders', (mine, copy, out) => orderNew(world, copy, out, ask, at(0))); assert.equal(done.save.orders.waiting.length, 2); assert.ok(done.save.orders.waiting.every((w) => w.dueAt >= at(rules.makers.afterDays - 1)));
  assert.equal(act(done.save, at(0), world, 'orders', (mine, copy, out) => orderNew(world, copy, out, { ...ask, count: rules.makers.mostOnOrder - 1, letters: 'BAA' }, at(0))).problem.kind, 'most');
  const copy = structuredClone(done.save), wait = waitFor(world, copy, type, day); for (let n = 0; n < rules.makers.mostOnOrder; n++) assert.ok(orderFor(world, copy, { airline: 'someone', type, day }).dueDay >= day + wait); assert.equal(orderFor(world, copy, { airline: 'someone', type, day }).problem, 'most'); assert.ok(waitFor(world, copy, type, day) > wait);
  const usual = newQuote(world, { ...ask, level: 1 }), dear = newQuote(world, { ...ask, level: 2 }), bought = (level) => newQuote(world, { ...ask, finance: 'buy', level }).each; assert.equal(usual.each, marketOf(world, type).newPrice); assert.ok(Math.abs(dear.weekly - 2 * usual.weekly) <= 100); assert.ok(bought(2) > bought(1) && bought(2) < 2 * bought(1));
  const mine = later(done.save, rules.makers.afterDays + 8).fleet; assert.equal(mine.length, 2); assert.equal(mine[0].lease.yearly, true); assert.equal(mine[0].wears, undefined);
});
test('a rent is set again after a year, and never goes up', () => {
  const x = begin().market.list[0]; let save = take(rich(begin()), at(0), { id: x.id, kind: 'lease' }).save; save = structuredClone(save); save.fleet[0].weekly = x.weekly * 3; const { until } = save.fleet[0].lease;
  const next = advance(save, until + 2 * DAY, world), [plane] = next.fleet; assert.ok(plane.weekly < x.weekly * 1.5); assert.ok(plane.lease.until > until); assert.ok(next.notes.some((m) => m.kind === 'rent-set'));
  assert.equal(rentAgain(world, next, recordFrom(world, next, plane, until), 100, until), 100);
});

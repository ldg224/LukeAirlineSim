// Ordering, leasing, buying and giving up aircraft.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { fillAll } from '../sim/systems.js';
import { act, advance, planFor } from '../sim/live.js';
import { aircraftToTry, placesFrom } from '../sim/routes.js';
import { craftOf, typeOf } from '../sim/fleet.js';
import { deliveriesOf, leaseEnd, leavingOf, newQuote, stateOf, stillHere, stillMade, typesNow, usedOn, usedTerms, valueOf, rentOf, yearMs } from '../sim/aircraft-market.js';
import { distanceKm } from '../sim/geo.js';
import { leaseAircraft } from './first-four.js';
import { orderNew, refitUsed, takeUsed, takeSeveral, giveUp, nextLetters } from '../sim/systems/orders.js';
import { fitCabin } from '../sim/systems/seats.js';
const HOUR = 60 * 60 * 1000, DAY = 24 * HOUR, now = Date.UTC(2026, 11, 28, 2), types = world.aircraftTypes.types;
const start = (cash = 5e8) => fillAll(world, bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, now, { economy: { ...world.economy, startingCash: cash }, version: 1 }), world));
const design = (type) => world.cabin.starts.find((s) => s.aircraft === type), made = [...new Set(world.cabin.starts.map((s) => s.aircraft))].filter((id) => stillMade(types.find((t) => t.id === id)));
const order = (save, more = {}) => { const type = more.type ?? made[0], ask = { type, count: 1, finance: 'lease', years: 8, design: design(type), engines: 'Test', letters: nextLetters(world, save), ...more }; return act(save, now, world, 'orders', (_, copy, out) => orderNew(world, copy, out, ask, now)); };
const paid = (a, b) => b.ledger.slice(a.ledger.length).reduce((sum, x) => sum + x.amount, 0);

test('every type has a price, and older or worn aircraft are worth less', () => {
  assert.deepEqual(world.aircraftMarket.types.map((t) => t.id).sort(), types.map((t) => t.id).sort());
  for (const { id } of types) { let last = Infinity; for (const years of [0, 1, 3, 8, 15, 25]) { const v = valueOf(world, id, years, 0.8); assert.ok(v > 0 && v < last, `${id} at ${years}`); last = v; } assert.ok(valueOf(world, id, 9, 0.9) > valueOf(world, id, 9, 0.5)); }
});
test('rents are close to the published ones', () => {
  // US$270,000 a month for a new A220-300 (Acumen, 2025), and the first listing, a three year old one.
  const type = 'a220-300', fresh = rentOf(world, type, valueOf(world, type, 0), 0), real = (270000 / 0.6519) * 12 / 52.18; assert.ok(Math.abs(fresh / real - 1) < 0.15, `${fresh} against ${real}`);
});
test('a leased order pays its deposit and cabin, arrives at home and can fly', () => {
  const before = start(), { save, answer } = order(before), [plane] = save.fleet, craft = craftOf(world, plane);
  assert.equal(save.fleet.length, 1); assert.equal(plane.at, 'MEL'); assert.equal(paid(before, save), -answer.quote.dueNow); assert.equal(save.cash, before.cash - answer.quote.dueNow); assert.equal(plane.weekly, answer.quote.weekly);
  assert.equal(typeOf(world, plane), made[0]); assert.ok(craft.seats > 0 && craft.fuelKgPerKm > 0 && craft.maxTakeOffTonnes > 0 && craft.cabins.length); assert.ok(planFor(world, plane, save)); assert.ok(isUsableSave(JSON.parse(JSON.stringify(save)), 1, world));
});
test('the first few come at once and the rest are handed over one at a time, live or while the game is closed', () => {
  const before = start(), { save } = order(before, { count: 5 }), { readyAtOnce } = world.orders; assert.equal(save.fleet.length, readyAtOnce); assert.equal(save.orders.waiting.length, 5 - readyAtOnce);
  assert.equal(new Set([...save.fleet, ...save.orders.waiting].map((a) => a.registration)).size, 5); assert.ok(isUsableSave(JSON.parse(JSON.stringify(save)), 1, world));
  const later = now + 40 * DAY, once = advance(save, later, world); let live = save; for (let at = now; at < later; at += DAY / 3) live = advance(live, at, world); live = advance(live, later, world);
  assert.equal(once.fleet.length, 5); assert.deepEqual(live.fleet, once.fleet); assert.equal(once.cash, save.cash); assert.equal(once.notes.filter((n) => n.kind === 'delivered').length, 5 - readyAtOnce);
  const { days } = deliveriesOf(world, save, made[0], 2, now); assert.ok(days[0] > save.orders.waiting.at(-1).dueAt);
});
test('buying costs more now and nothing later, and three or more are cheaper', () => {
  const one = newQuote(world, { type: made[0], count: 1, finance: 'buy', years: 0, design: design(made[0]) }), three = newQuote(world, { type: made[0], count: 3, finance: 'buy', years: 0, design: design(made[0]) });
  assert.ok(three.each < one.each); assert.equal(one.weekly, 0); const { save } = order(start(), { finance: 'buy' }), [plane] = save.fleet; assert.equal(plane.weekly, 0); assert.ok(plane.bought.price > 0); assert.equal(craftOf(world, plane).seats > 0, true);
  const lease = (years) => newQuote(world, { type: made[0], count: 1, finance: 'lease', years, design: design(made[0]) }).weekly; assert.ok(lease(1) > lease(5) && lease(5) > lease(15));
});
test('seats in storage go into new aircraft first, once each, and only what is bought is paid for', () => {
  const plain = order(start(), { count: 2 }), used = design(made[0]).cabins[0].seat, need = plain.answer.quote.cabins[0].seats.find((s) => s.seat === used).need, price = world.cabin.seats.find((s) => s.id === used).price, spare = world.cabin.seats.find((s) => !design(made[0]).cabins.some((c) => c.seat === s.id)).id;
  // Enough for the first aircraft and five seats of the second. A seat it doesn't use stays where it is.
  const before = start(); before.seats.store = [{ seat: used, count: need + 5 }, { seat: spare, count: 3 }]; const { save, answer } = order(before, { count: 2 });
  assert.equal(answer.quote.saved, price * (need + 5)); assert.equal(answer.quote.stored, need + 5); assert.equal(plain.answer.quote.dueNow - answer.quote.dueNow, price * (need + 5)); assert.equal(paid(before, save), -answer.quote.dueNow);
  assert.deepEqual(save.seats.store, [{ seat: spare, count: 3 }]); assert.equal(before.seats.store.length, 2);
  const poor = start(1000); poor.seats.store = [{ seat: used, count: 9 }]; assert.deepEqual(order(poor).save.seats.store, poor.seats.store);
});
test('an order that can’t be paid for, or makes no sense, changes nothing', () => {
  const poor = start(1000), wrong = [[poor, {}, 'cash'], [start(), { count: 0 }, 'order'], [start(), { count: 1.5 }, 'order'], [start(), { years: 99 }, 'order'], [start(), { letters: '1' }, 'letters'], [start(), { type: types.find((t) => t.noLongerMade).id }, 'order']];
  for (const [save, more, kind] of wrong) { const done = order(save, more); assert.equal(done.problem.kind, kind); assert.equal(done.save, save); }
});
test('the used market is the same for the same airline and day, moves on, and every aircraft in it can be taken', () => {
  const save = start(), list = usedOn(world, save, now), ids = new Set(list.map((x) => x.id)); assert.equal(ids.size, list.length); assert.deepEqual(usedOn(world, start(), now), list);
  const later = usedOn(world, save, now + 30 * DAY); assert.ok(later.some((x) => !ids.has(x.id)) && later.some((x) => ids.has(x.id)));
  for (const x of list) { assert.ok(x.value > 0 && x.weekly > 0 && x.condition > 0 && x.condition <= 1 && x.years > 0 && x.hours > 0 && x.cycles > 0, x.id); assert.ok(world.airports.some((a) => a.iata === x.at)); assert.ok(x.until === null || x.until > now); }
  const terms = usedTerms(world, list[0]); assert.ok(terms[0].weekly > terms.at(-1).weekly && terms[0].deposit < terms.at(-1).deposit);
});
test('a used aircraft can be leased or bought, then it is off the market', () => {
  for (const finance of ['lease', 'buy']) for (const x of [usedOn(world, start(), now)[0], usedOn(world, start(), now).at(-1)]) {
    const before = start(1e10), { save, answer, problem } = act(before, now, world, 'orders', (_, copy, out) => takeUsed(world, copy, out, { id: x.id, finance, years: 5, letters: 'TSA' }, now)); assert.equal(problem, undefined);
    const plane = save.fleet[0]; assert.equal(plane.at, x.at); assert.equal(answer.plane.registration, 'VH-TSA'); assert.equal(save.cash, before.cash - (finance === 'buy' ? x.value : usedTerms(world, x).at(-1).deposit)); assert.ok(!usedOn(world, save, now).some((u) => u.id === x.id));
    assert.ok(craftOf(world, plane).seats > 0); assert.ok(isUsableSave(JSON.parse(JSON.stringify(save)), 1, world)); assert.ok(Math.abs(stateOf(world, plane, now).years - x.years) < 0.01);
  }
});
test('another cabin fitted to a used aircraft as it is taken costs and takes what a refit the moment after would', () => {
  for (const finance of ['lease', 'buy']) {
    const before = start(1e10), x = usedOn(world, before, now).find((u) => world.cabin.starts.some((s) => s.aircraft === u.type && s.id !== u.came)), design = { ...world.cabin.starts.find((s) => s.aircraft === x.type && s.id !== x.came), id: 1 }, ask = { id: x.id, finance, years: 5, letters: 'TSA' };
    const take = (save, more) => act(save, now, world, 'orders', (_, copy, out) => takeUsed(world, copy, out, { ...ask, ...more }, now)), one = take(before, { design }), plain = take(before, {}).save, two = act(plain, now, world, 'seats', (_, copy, out) => fitCabin(world, copy, out, copy.fleet[0].id, design, now));
    assert.equal(one.problem, undefined); assert.equal(two.problem, undefined); assert.deepEqual(one.save.fleet[0], two.save.fleet[0]); assert.deepEqual(one.save.seats, two.save.seats); assert.equal(one.save.cash, two.save.cash);
    const told = refitUsed(world, before, x, finance, design, now); assert.equal(plain.cash - one.save.cash, told.total); assert.equal(one.save.fleet[0].readyAt, told.readyAt); assert.equal(finance === 'buy', one.save.seats.store.length > 0, 'only the seats of a bought one are the player’s to keep');
    // With money for the aircraft and not for the cabin, nothing is taken and nothing is paid.
    const poor = { ...before, cash: before.cash - plain.cash + told.total - 1 }, none = take(poor, { design }); assert.deepEqual(none.problem, { kind: 'cash', short: 1 }); assert.equal(none.save, poor);
    const wrong = { ...world.cabin.starts.find((s) => s.aircraft !== x.type), id: 1 }; assert.deepEqual(take(before, { design: wrong }).problem, { kind: 'cabin' });
  }
});
test('giving one up: a bought one is sold for less than it cost, a leased one costs a fee until its lease is over', () => {
  const quit = (save, at) => act(save, at, world, 'orders', (_, copy, out) => giveUp(world, copy, out, copy.fleet[0].id, at));
  const bought = order(start(), { finance: 'buy' }).save, sold = quit(bought, now); assert.equal(sold.save.fleet.length, 0); const got = sold.save.cash - bought.cash; assert.ok(got > 0 && got < bought.fleet[0].bought.price);
  const leased = order(start(), { years: 1 }).save, plane = leased.fleet[0], early = leavingOf(world, leased, plane, now); assert.ok(early.fee > 0); assert.equal(quit(leased, now).save.cash - leased.cash, early.amount);
  const over = now + yearMs(world) + DAY, late = quit(leased, over); assert.equal(late.save.fleet.length, 0); assert.equal(late.answer.leaving.fee, 0); assert.equal(late.answer.leaving.amount, plane.deposit);
  assert.ok(advance(leased, over, world).notes.some((n) => n.kind === 'lease-over'));
});
test('a dearer aircraft never costs less to lease than a cheaper one in its family', () => {
  const types = world.aircraftTypes.types.filter((t) => !t.noLongerMade).map((t) => ({ family: t.family, ...newQuote(world, { type: t.id, count: 1, finance: 'lease', years: world.orders.leaseNew.usual }) }));
  for (const a of types) for (const b of types) if (a.family === b.family && a.price > b.price) assert.ok(a.weekly >= b.weekly, `${a.family} ${a.price}`);
});
test('winglets and extra tanks can come with an order, are paid for once each, and stay on the aircraft', () => {
  const { tanks } = world.equipment, type = made.find((id) => tanks.types[id]), most = tanks.types[type].most, before = start(), plain = order(before, { type, count: 4 }), { save, answer } = order(before, { type, count: 4, tanks: most });
  assert.equal(answer.quote.equipment, tanks.price * most); assert.equal(answer.quote.dueNow - plain.answer.quote.dueNow, tanks.price * most * 4); assert.equal(paid(before, save), -answer.quote.dueNow);
  assert.ok([...save.fleet, ...save.orders.waiting].every((p) => p.tanks === most)); assert.ok(craftOf(world, save.fleet[0]).rangeKm > craftOf(world, plain.save.fleet[0]).rangeKm); assert.ok(isUsableSave(JSON.parse(JSON.stringify(save)), 1, world));
  assert.ok(advance(save, now + 40 * DAY, world).fleet.every((p) => p.tanks === most));
  for (const more of [{ type, tanks: most + 1 }, { type, tanks: -1 }, { type, winglets: true }]) assert.equal(order(before, more).problem.kind, 'order');
});
test('several used aircraft are taken together, or none of them', () => {
  const list = usedOn(world, start(), now), few = list.slice(-3), ids = few.map((x) => x.id), take = (before, more = {}) => act(before, now, world, 'orders', (_, copy, out) => takeSeveral(world, copy, out, { ids, finance: 'lease', years: 3, ...more }, now));
  const before = start(), { save } = take(before), due = few.reduce((n, x) => n + usedTerms(world, x).find((t) => t.years === 3).deposit, 0); assert.equal(save.fleet.length, 3); assert.equal(before.cash - save.cash, due); assert.equal(new Set(save.fleet.map((a) => a.registration)).size, 3); assert.ok(isUsableSave(JSON.parse(JSON.stringify(save)), 1, world));
  const poor = start(due - 1); for (const [from, more] of [[poor, {}], [before, { ids: [ids[0], ids[0]] }], [before, { ids: [] }], [before, { years: 99 }], [before, { ids: list.slice(0, world.orders.used.mostAtOnce + 1).map((x) => x.id) }]]) { const done = take(from, more); assert.ok(done.problem); assert.equal(done.save, from); }
});
test('a type that has left the game is never offered, no airline flies it, and one already owned still opens and flies', () => {
  const gone = world.aircraftTypes.types.filter((t) => t.left).map((t) => t.id); assert.ok(gone.length); assert.ok(typesNow(world).every((t) => !gone.includes(t.id)));
  for (const a of world.airlines.airlines) assert.ok(!a.types.some((t) => gone.includes(t)), a.id);
  for (const seed of ['one', 'two', 'three']) assert.ok(usedOn(world, { ...start(), seed }, now).every((x) => !gone.includes(x.type)));
  const save = start(), type = gone.find((t) => world.cabin.starts.some((s) => s.aircraft === t)), cabin = structuredClone(world.cabin.starts.find((s) => s.aircraft === type)); delete cabin.id; save.fleet.push({ id: save.nextAircraftId++, type, built: now, checkedAt: now, leasedAt: now, hours: 0, cycles: 0, at: 'MEL', registration: 'VH-OLD', engines: world.aircraftMarket.types.find((t) => t.id === type).engines[0], cabin, weekly: 0, deposit: 0, bought: { price: 1 } });
  const listed = (s) => world.aircraftTypes.types.filter(stillHere(world, s)).map((t) => t.id); assert.deepEqual(listed(start()), typesNow(world).map((t) => t.id)); assert.deepEqual(listed(save).filter((t) => gone.includes(t)), [type], 'one you still have stays on the lists, and only that one');
  assert.ok(isUsableSave(JSON.parse(JSON.stringify(save)), 1, world)); assert.ok(planFor(world, save.fleet.at(-1), save).craft.seats > 0);
});
test('aircraft bought at the lowest price for a big order can\'t be sold on for a profit, now or later', () => {
  const count = world.orders.mostAtOnce; for (const type of made) { const { each } = newQuote(world, { type, count, finance: 'buy', years: 0, design: design(type) }), bare = start(), plane = { id: 1, type, leasedAt: now, built: now, checkedAt: now, hours: 0, cycles: 0, bought: { price: each } }; for (const years of [0, 1, 3]) assert.ok(leavingOf(world, { ...bare, fleet: [plane] }, plane, now + years * yearMs(world)).amount < each, `${type} after ${years}`); }
});
test('an airline with only an aircraft from the market and no routes still sees where it can fly', () => {
  const { save } = order(start()), [plane] = save.fleet, ready = { ...save, fleet: [{ ...plane, at: 'MEL' }] }; assert.equal(plane.offer, undefined); assert.equal(save.routes.length, 0);
  const [mine, ...rest] = aircraftToTry(world, ready); assert.equal(rest.length, 0); assert.equal(mine.id, String(plane.id)); assert.ok(mine.name.startsWith(plane.registration));
  const places = placesFrom(world, ready, mine.craft, 'MEL', 5); assert.ok(places.length); assert.ok(places.every(({ a }) => mine.plan.trip('MEL', a.iata).ms > 0));
  assert.equal(aircraftToTry(world, { ...ready, fleet: [] }).length, world.founding.firstTypes.length);
});
test('the first four aircraft are off the market, and an older airline that has one keeps it on the same terms', () => {
  const before = start(), [offer] = world.leases.offers, ids = world.leases.offers.map((o) => o.id), older = bringForward(leaseAircraft(before, offer, 'VH-OLD', now, world.leases), world), [plane] = older.fleet, month = now + 30 * DAY;
  for (const save of [before, older]) for (const at of [now, now + 90 * DAY]) assert.ok(usedOn(world, save, at).every((x) => !ids.includes(x.id) && x.type && x.came));
  assert.equal(act(before, now, world, 'orders', (_, copy, out) => takeUsed(world, copy, out, { id: offer.id, finance: 'lease', years: 5, letters: 'NEW' }, now)).problem.kind, 'gone');
  assert.ok(isUsableSave(JSON.parse(JSON.stringify(older)), 1, world)); assert.equal(plane.weekly, offer.weekly); assert.equal(leaseEnd(world, plane), now + offer.years * yearMs(world)); assert.equal(craftOf(world, plane).seats, offer.seats);
  const back = act(advance(older, month, world), month, world, 'orders', (_, copy, out) => giveUp(world, copy, out, plane.id, month)); assert.equal(back.problem, undefined); assert.equal(back.save.fleet.length, 0); assert.ok(usedOn(world, back.save, month).every((x) => x.id !== offer.id));
});
test('a new airline finds cheap aircraft near home on the ordinary market', () => {
  const at = (iata) => world.airports.find((a) => a.iata === iata), all = usedOn(world, start(), now), cheap = all.filter((x) => distanceKm(at('MEL'), at(x.at), world.astronomy) <= 2000 && x.weekly * world.leases.depositWeeks < world.economy.startingCash / 10);
  assert.ok(cheap.length >= 5, `${cheap.length}`); for (const type of world.founding.firstTypes) assert.ok(all.some((x) => x.type === type), type);
});
test('small aircraft are an hour apart, one-aisle jets two, big ones three and the biggest four, and each is handed over at its own time', () => {
  const { thenEveryHours: every, readyAtOnce } = world.orders, start_ = start(), apart = (type) => deliveriesOf(world, start_, type, 1, now).gapHours; assert.deepEqual(['atr72-600', 'e195-e2', 'a320neo', 'b787-9', 'a350-900', 'b777-300er', 'b747-400', 'a380-800'].map(apart), [1, 1, 2, 3, 3, 4, 4, 4]);
  const { days } = deliveriesOf(world, start_, 'a320neo', 6, now); assert.deepEqual(days.map((d) => (d - now) / HOUR), [0, 0, 0, 2, 4, 6]);
  const { save } = order(start_, { count: 5 }), gap = apart(made[0]) * HOUR; assert.equal(advance(save, now + gap - 1, world).fleet.length, readyAtOnce); const one = advance(save, now + gap, world); assert.equal(one.fleet.length, readyAtOnce + 1); assert.equal(one.fleet.at(-1).leasedAt, now + gap); assert.equal(one.notes.at(-1).at, now + gap); assert.ok(one.seats.planes[one.fleet.at(-1).id], 'every part of the airline hears that it joined');
  assert.equal(advance(one, now + 2 * gap, world).orders.waiting.length, 0); assert.ok(Object.values(every).every((h) => h >= 1));
});
test('aircraft ordered under the old times come as if the maker started now, and an order made since keeps its times', () => {
  const { save } = order(start(), { count: 6 }), type = made[0], gap = deliveriesOf(world, save, type, 1, now).gapHours * HOUR, old = structuredClone(save); old.orders.waiting.forEach((w, i) => { w.dueAt = now + (i + 1) * 3 * DAY; }); old.orders.line[type] = now + 18 * DAY;
  const before = old.orders.waiting.map((w) => w.registration), next = advance(old, now + 1, world); assert.deepEqual(next.orders.waiting.map((w) => w.dueAt - now), [gap, 2 * gap, 3 * gap]); assert.deepEqual(next.orders.waiting.map((w) => w.registration), before); assert.equal(next.orders.line[type], save.orders.line[type]);
  const late = advance(next, now + gap + 5, world); assert.deepEqual(late.orders.waiting.map((w) => w.dueAt), next.orders.waiting.slice(1).map((w) => w.dueAt)); assert.deepEqual(advance(save, now + 1, world).orders, save.orders);
});

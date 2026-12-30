// One contract for a whole network: one kind of aircraft, one number of flights for all the routes together, and the airline that flies chooses where they go.
import test from 'node:test'; import assert from 'node:assert/strict'; import { world as raw } from './load.js'; import { startWeek, takeListing } from './players-help.js'; import { makeStore } from './store-help.js';
import { bringForward, foundAirline, isUsableSave } from '../sim/airline.js'; import { act, advance } from '../sim/live.js'; import { DAY, HOUR, WEEK, mondayOf } from '../sim/clock.js'; import { onlyThoseIn } from '../sim/living.js'; import { worldFor } from '../sim/faces.js'; import { cardOf, meet, metBy, readCard } from '../sim/players.js';
import { othersOn, yourFlights } from '../sim/living-skies.js'; import { routeCalled } from '../sim/living-costs.js'; import { noticesFrom, wordsFor } from '../sim/systems.js'; import { busyness, timetableAt } from '../sim/boards.js'; import { worthOf } from '../sim/contract-worth.js';
import { learn } from '../sim/systems/agreements.js'; import { feeOf, mondayAt, overOf, percentOf, readTerms, startsFrom, typesFor, usualFee, weekOf } from '../sim/agreements.js'; import { contractsOf, givenTo, plannedFor } from '../sim/contract-flights.js'; import { makeAgreements } from '../app/online/agreements.js';

const base = onlyThoseIn({ ...raw, version: 1, living: { ...raw.living, on: true }, players: { ...raw.players, on: true }, agreements: { ...raw.agreements, on: true } }), rules = base.agreements, T = Date.parse(base.market.shared.from) + 5 * DAY, OP = 'a-17', CA = 'b-18', REF = 'a-0.1', [SYD, HBA] = [['MEL', 'SYD'], ['MEL', 'HBA']], IDS = ['MEL-SYD', 'HBA-MEL'];
const at = (save) => worldFor(base, save), founded = (name, iata, home, me) => { const w = worldFor(base, null), s = bringForward(foundAirline({ name, iata, icao: `${iata[0]}XQ`, home, colour: '#07402f' }, T, w), w); s.living.me = me; return s; }, fly = (save, until) => advance(save, until, at(save));
// The operator, with an aircraft for each place it flies to, twice a day.
const operator = (...places) => { let s = founded('Ay Air', 'A1', 'MEL', OP); for (const to of places) s = startWeek(base, takeListing(base, s, s.advancedTo + HOUR), to, 100); return s; };
const starts = mondayOf(Math.floor(T / DAY)) + 2 * WEEK.length, first = operator('SYD'), kind = cardOf(at(first), first, first.advancedTo).planes[0].type, seats = 100, day = (n) => mondayAt(base, starts) + n * DAY + 3 * HOUR;
const routes = [SYD, HBA].map((route) => ({ route, fee: percentOf(usualFee(base, { route, type: kind, seats }), 100) })), missed = percentOf(feeOf({ routes }), 20), TERMS = { routes, least: 3, flier: 'from', type: kind, seats, flights: 21, missed, starts, weeks: 4, opens: 5, shuts: 23 };
const record = (terms = {}) => { const t = { ...TERMS, ...terms }; return { ref: REF, slot: 'a-0', version: 'v', state: 'signed', from: OP, to: CA, made: T + HOUR, until: T + 5 * DAY, over: overOf(base, t), answered: T + 2 * HOUR, terms: t }; };
const hears = (save, list) => { const w = at(save), done = act(save, save.advancedTo, w, 'agreements', (mine, copy, out) => learn(w, mine, out, list, save.living.me)); assert.equal(done.problem, undefined); return done.save; };
const cardFrom = (save, sent) => readCard(base, save.living.me, JSON.parse(JSON.stringify(sent ?? cardOf(at(save), save, save.advancedTo))));
const sees = (save, ...cards) => { const there = worldFor(base, metBy(base, save, cards)), done = act(save, save.advancedTo, there, 'living', (_, copy, out) => meet(there, copy, out, cards, { id: save.living.me, stamp: String(save.advancedTo) })); assert.equal(done.problem, undefined); return done.save; };
const both = (terms, places = ['SYD', 'HBA']) => { const a = record(terms), op = hears(operator(...places), [a]), ca = hears(founded('Bee Air', 'B1', 'BNE', CA), [a]); return { op, ca: sees(ca, cardFrom(op)) }; };
const play = ({ op, ca }, until) => { for (let d = -10; d <= until; d++) { if (day(d) > op.advancedTo) op = fly(op, day(d)); if (day(d) > ca.advancedTo) ca = fly(sees(ca, cardFrom(op)), day(d)); op = sees(op, cardFrom(ca)); ca = sees(ca, cardFrom(op)); } return { op, ca }; };
const settled = (save) => save.agreements.settled[REF] ?? [], partners = (save) => save.ledger.filter((x) => x.agreement).reduce((n, x) => n + x.amount, 0), fees = (save) => Object.values(save.books).reduce((n, x) => n + (x.partners ?? 0), 0), only = (save) => contractsOf(at(save), save)[0], add = (list) => list.reduce((n, x) => n + x, 0);

test('the terms of a network are read back as they were written, and wrong ones aren’t', () => {
  assert.deepEqual(readTerms(base, { ...TERMS, extra: 1 }), TERMS); assert.equal(weekOf(TERMS), Math.round(42 * feeOf(TERMS)));
  const [a, b] = routes; for (const x of [{ routes: [a] }, { routes: [] }, { routes: 'x' }, { routes: null }, { routes: [a, null] }, { routes: [a, a] }, { routes: [a, { ...a, route: ['SYD', 'MEL'] }] }, { routes: [a, { ...b, fee: 0 }] }, { routes: [a, { ...b, fee: 1.5 }] }, { routes: [a, { ...b, route: ['MEL', 'XXX'] }] }, { routes: [a, { ...b, route: ['MEL', 'LHR'] }] }, { least: 2 }, { least: undefined }, { least: 7, flights: 7 }, { flights: 13 }, { missed: a.fee * 9 }, { route: SYD }, { fee: 500 }]) assert.equal(readTerms(base, { ...TERMS, ...x }), null, JSON.stringify(x));
  assert.equal(readTerms(base, { ...TERMS, routes: [a, b], least: 7, flights: 14 }).least, 7);
});
test('the biggest network still fits in what the store takes', () => {
  const near = base.airports.map((x) => x.iata).filter((x) => x !== 'MEL' && typesFor(base, ['MEL', x]).some((t) => t.id === kind)), { mostRoutes } = rules.terms.network, all = near.slice(0, mostRoutes + 1).map((x) => ({ route: ['MEL', x], fee: rules.terms.mostFee })); assert.ok(all.length > mostRoutes);
  const full = { ...TERMS, flights: 28, routes: all.slice(0, mostRoutes) }; assert.ok(readTerms(base, full)); assert.ok(JSON.stringify(full).length < rules.mostLetters / 2); assert.equal(readTerms(base, { ...TERMS, flights: 112, routes: all }), null);
});
test('both sides come to the same for every week, each route at its own price', () => {
  const { op, ca } = play(both(), 32), [x, y] = [settled(op), settled(ca)]; assert.equal(x.length, 4); const same = (list) => list.map(({ week, flown, missed: m, fees: f, missedFees, by }) => ({ week, flown, m, f, missedFees, by })); assert.deepEqual(same(x), same(y));
  for (const w of x) { assert.equal(w.flown + w.missed, 42); assert.equal(add(w.by), w.flown); assert.ok(w.by.every((n) => n >= 4), JSON.stringify(w)); assert.equal(w.fees, w.by[0] * routes[0].fee + w.by[1] * routes[1].fee); assert.ok(w.flown > 32, JSON.stringify(w)); }
  assert.equal(fees(op), add(x.map((w) => w.fees)), 'each flight paid its own route’s price'); assert.equal(partners(op), 0 - add(x.map((w) => w.missedFees))); assert.equal(partners(ca), add(y.map((w) => w.sales - w.fees + w.missedFees))); assert.ok(y.every((w) => w.people > 0));
  for (const s of [op, ca]) assert.ok(isUsableSave(JSON.parse(JSON.stringify(s)), 1, at(s)));
});
test('no more are the contract’s than were agreed over all the routes, and the rest are the operator’s own', () => {
  const { op } = both(), after = fly(op, day(8)), week = after.flights.filter((f) => f.day >= starts && f.day < starts + 7 && f.landed); for (const out of [true, false]) assert.ok(week.filter((f) => f.contract && (f.from === 'MEL') === out).length <= 21); assert.ok(week.filter((f) => !f.contract && f.sold > 0).length > 8);
  assert.deepEqual(plannedFor(at(op), op, only(op)).ways, [21, 21]); assert.equal(plannedFor(at(op), op, only(op)).kind, null);
});
test('flights can move between the routes, but one that gets fewer than its least costs the penalty', () => {
  const planned = (terms, places) => { const { op } = both(terms, places); return plannedFor(at(op), op, only(op)); };
  assert.deepEqual(planned({ flights: 14, least: 0 }, ['SYD']), { ways: [14, 14], routes: [[14, 14], [0, 0]], need: 14, kind: null }); assert.deepEqual(planned({ flights: 14, least: 0 }, ['HBA']).routes, [[0, 0], [14, 14]]);
  assert.deepEqual(planned({ flights: 14, least: 3 }, ['SYD']), { ways: [11, 11], routes: [[11, 11], [0, 0]], need: 14, kind: 'least' });
  const { op, ca } = play(both({ flights: 14, least: 3 }, ['SYD']), 9), [x] = settled(op); assert.ok(x.missed >= 6); assert.equal(x.by[1], 0); assert.deepEqual([x.flown, x.missedFees], [settled(ca)[0].flown, settled(ca)[0].missedFees]); const n = noticesFrom(at(op), op, day(1)).find((z) => z.title.startsWith('Too Few Flights')); assert.match(n.text, /Some routes have too few/);
});
test('an operator who was away has the same weeks, however the days are cut up', () => {
  const start = both(), once = fly(start.op, day(12)); let steps = start.op; for (let t = start.op.advancedTo; t < day(12); t += 7 * HOUR) steps = fly(steps, t); steps = fly(steps, day(12)); assert.equal(once.cash, steps.cash); assert.deepEqual(once.agreements, steps.agreements);
});
test('everybody sees the carrier on every route, and each flight once', () => {
  const { op, ca } = play(both(), 3), third = sees(fly(founded('Cee Air', 'C1', 'BNE', 'c-19'), day(3)), cardFrom(op), cardFrom(ca)), w = at(third), given = givenTo(ca, only(ca)); assert.equal(add(given), 42); assert.ok(given.every((n) => n >= 6)); assert.deepEqual(given, plannedFor(at(op), op, only(op)).routes.map(add));
  for (const [i, id] of IDS.entries()) { const r = routeCalled(base, id); assert.equal(third.living.airlines[CA].routes[id].flights, given[i], id); assert.equal(third.living.airlines[OP].routes[id]?.flights ?? 0, 28 - given[i], id); assert.equal(yourFlights(at(ca), ca, ca.living.day).get(r.n).flights, given[i]); assert.equal(othersOn(at(op), op, r, 'you', op.living.day).flights, given[i], `${id} for the operator`); assert.equal(othersOn(w, third, r, 'you', third.living.day).flights, 28, id); }
  const x = busyness(at(ca), ca, ca.living.day).get('MEL').airlines.get(null); assert.equal(x.flights, 21); assert.equal(x.places.size, 2); const mine = timetableAt(at(ca), ca, 'MEL', ca.living.day); assert.ok(['SYD', 'HBA'].every((iata) => mine.some((f) => f.from === iata || f.to === iata)));
});
test('a card can’t claim more than was agreed, or routes that don’t add up', () => {
  const start = both(), op = fly(start.op, day(9)), card = cardOf(at(op), op, op.advancedTo), lie = (week) => settled(fly(sees(fly(start.ca, day(9)), cardFrom(op, { ...card, contracts: [{ ref: REF, weeks: [{ week: 0, ...week }] }] })), day(10)));
  for (const week of [{ flown: 5000, by: [2500, 2500] }, { flown: 42 }, { flown: 42, by: [42] }, { flown: 42, by: [40, 40] }, { flown: 40, by: [41, -1] }, { flown: 42, by: 'x' }]) assert.deepEqual(lie(week), [], JSON.stringify(week)); assert.deepEqual(lie({ flown: 40, by: [20, 20] })[0].by, [20, 20]);
});
test('it is offered and signed online, and none of its routes can be in another contract the same way round', async () => {
  const store = makeStore(T), real = globalThis.fetch; globalThis.fetch = store.fetch; try {
    const [a, b] = ['a', 'b'].map((uid) => makeAgreements({ world: base, cloud: store.device(uid), now: () => store.at })), t = { ...TERMS, starts: startsFrom(base, T)[0] }, one = { route: HBA, fee: routes[1].fee, flier: 'from', type: kind, seats, flights: 14, missed: 0, starts: t.starts, weeks: 4, opens: 5, shuts: 23 };
    assert.deepEqual(await a.offer(OP, CA, t), {}); assert.equal((await a.offer(OP, CA, one)).problem.kind, 'waiting'); await b.look(); const [got] = b.of(CA); assert.deepEqual(got.terms, t); assert.deepEqual(await b.sign(CA, got.ref), {}); assert.equal((await a.offer(OP, CA, one)).problem.kind, 'have'); assert.deepEqual(await a.offer(OP, CA, { ...one, flier: 'to' }), {});
    let ca = founded('Bee Air', 'B1', 'BNE', CA); ca = hears(ca, [{ ...got, state: 'offered' }]); const note = ca.notes.find((n) => n.system === 'agreements'); assert.match(wordsFor(at(ca), ca, note, {}).text, /and 1 more route/); assert.ok(isUsableSave(JSON.parse(JSON.stringify(ca)), 1, at(ca)));
  } finally { globalThis.fetch = real; }
});
test('what a network is worth is between what its routes are worth', () => {
  const { flights } = TERMS, each = routes.map((x) => worthOf(base, { type: kind, seats, flights, ...x }, T)), all = worthOf(base, TERMS, T), [low, high] = [Math.min(...each.map((x) => x.cost)), Math.max(...each.map((x) => x.cost))]; assert.ok(all.cost >= low && all.cost <= high); assert.ok(all.full > 0.3 && all.full < 1);
});

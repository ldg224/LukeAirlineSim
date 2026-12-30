// An open contract: signed before the airline that flies owns an aircraft or has a route. It names airports and a range of seats, and any route from those airports counts once it is flown.
import test from 'node:test'; import assert from 'node:assert/strict'; import { world as raw } from './load.js'; import { startWeek, takeListing } from './players-help.js';
import { bringForward, foundAirline, isUsableSave } from '../sim/airline.js'; import { act, advance } from '../sim/live.js'; import { DAY, HOUR, WEEK, mondayOf } from '../sim/clock.js'; import { onlyThoseIn } from '../sim/living.js'; import { worldFor } from '../sim/faces.js'; import { cardOf, meet, metBy, readCard } from '../sim/players.js';
import { wordsFor, noticesFrom } from '../sim/systems.js'; import { weekByRoute } from '../sim/routes.js'; import { worthOf } from '../sim/contract-worth.js'; import { learn } from '../sim/systems/agreements.js'; import { exampleOf, mondayAt, offerProblem, openFee, overOf, percentOf, readTerms, startsFrom, takesRoute, weekOf } from '../sim/agreements.js'; import { contractsOf, givenTo, plannedFor, typesUnder } from '../sim/contract-flights.js';

const base = onlyThoseIn({ ...raw, version: 1, living: { ...raw.living, on: true }, players: { ...raw.players, on: true }, agreements: { ...raw.agreements, on: true } }), T = Date.parse(base.market.shared.from) + 5 * DAY, OP = 'a-17', CA = 'b-18', REF = 'a-0.1';
const at = (save) => worldFor(base, save), founded = (name, iata, home, me) => { const w = worldFor(base, null), s = bringForward(foundAirline({ name, iata, icao: `${iata[0]}XQ`, home, colour: '#07402f' }, T, w), w); s.living.me = me; return s; }, fly = (save, until) => advance(save, until, at(save));
const starts = mondayOf(Math.floor(T / DAY)) + 3 * WEEK.length, day = (n) => mondayAt(base, starts) + n * DAY + 3 * HOUR, half = { airports: ['MEL'], flier: 'from', seats: 90, upTo: 150, mostKm: 1200, pay: 115, flights: 21, starts, weeks: 4, opens: 5, shuts: 23 }, TERMS = { ...half, missed: percentOf(exampleOf(base, half).fee, 20) };
const record = (terms = {}) => { const t = { ...TERMS, ...terms }; return { ref: REF, slot: 'a-0', version: 'v', state: 'signed', from: OP, to: CA, made: T + HOUR, until: T + 5 * DAY, over: overOf(base, t), answered: T + 2 * HOUR, terms: t }; };
const hears = (save, list) => { const w = at(save), done = act(save, save.advancedTo, w, 'agreements', (mine, copy, out) => learn(w, mine, out, list, save.living.me)); assert.equal(done.problem, undefined); return done.save; };
const cardFrom = (save, sent) => readCard(base, save.living.me, JSON.parse(JSON.stringify(sent ?? cardOf(at(save), save, save.advancedTo))));
const sees = (save, ...cards) => { const there = worldFor(base, metBy(base, save, cards)), done = act(save, save.advancedTo, there, 'living', (_, copy, out) => meet(there, copy, out, cards, { id: save.living.me, stamp: String(save.advancedTo) })); assert.equal(done.problem, undefined); return done.save; };
const both = (terms) => { const a = record(terms), op = hears(founded('Ay Air', 'A1', 'MEL', OP), [a]), ca = hears(founded('Bee Air', 'B1', 'BNE', CA), [a]); return { op, ca: sees(ca, cardFrom(op)) }; };
// Both play, and on some days the operator does something: { day: job }.
const play = ({ op, ca }, until, jobs = {}, from = -19) => { for (let d = from; d <= until; d++) { if (day(d) > op.advancedTo) op = fly(op, day(d)); if (jobs[d]) op = jobs[d](op); if (day(d) > ca.advancedTo) ca = fly(sees(ca, cardFrom(op)), day(d)); op = sees(op, cardFrom(ca)); ca = sees(ca, cardFrom(op)); } return { op, ca }; };
const buy = (...places) => (s) => { for (const to of places) s = startWeek(base, takeListing(base, s, s.advancedTo + HOUR), to, 100); return s; };
const settled = (save) => save.agreements.settled[REF] ?? [], partners = (save) => save.ledger.filter((x) => x.agreement).reduce((n, x) => n + x.amount, 0), fees = (save) => Object.values(save.books).reduce((n, x) => n + (x.partners ?? 0), 0), only = (save) => contractsOf(at(save), save)[0], add = (list) => list.reduce((n, x) => n + x, 0);

test('the terms are read back as they were written, and wrong ones aren’t', () => {
  assert.deepEqual(readTerms(base, { ...TERMS, extra: 1 }), TERMS);
  for (const x of [{ airports: [] }, { airports: 'MEL' }, { airports: null }, { airports: ['MEL', 'MEL'] }, { airports: ['XXX'] }, { airports: ['MEL', 'SYD', 'BNE', 'PER', 'ADL'] }, { seats: 91 }, { upTo: 50 }, { upTo: 500 }, { mostKm: 99999 }, { pay: 10 }, { pay: 999 }, { flights: 13 }, { missed: -1 }, { missed: 1e9 }, { starts: starts + 1 }, { flier: 'me' }, { opens: 0 }, { weeks: 5 }]) assert.equal(readTerms(base, { ...TERMS, ...x }), null, JSON.stringify(x));
});
test('every range that can be chosen has an example, or says there is none', () => {
  const { seatsFrom, seatsTo, mostKm } = base.agreements.terms.open; let some = 0; for (const seats of seatsFrom) for (const upTo of seatsTo.filter((n) => n > seats)) for (const km of mostKm) { const t = { ...TERMS, seats, upTo, mostKm: km }, x = exampleOf(base, t); if (!x) continue; some += 1; assert.ok(x.fee > 0 && x.seats >= seats && x.seats <= upTo && takesRoute(base, t, x.route.toSorted().join('-'))); assert.equal(weekOf(t, base), 2 * t.flights * x.fee); }
  for (const { iata } of base.airports) for (const [seats, upTo] of [[30, 80], [90, 150]]) { const t = { ...TERMS, airports: [iata], seats, upTo }, x = exampleOf(base, t); if (x) assert.ok(Number.isFinite(worthOf(base, { ...x, flights: 21 }, T).left), iata); } assert.ok(some > 60, some);
});
test('an airline without aircraft or routes can sign, get ready, and be paid from the first day', () => {
  const start = both(); assert.equal(start.op.fleet.length, 0); assert.equal(start.op.routes.length, 0); assert.deepEqual(only(start.op).routes, []); assert.deepEqual(plannedFor(at(start.op), start.op, only(start.op)).ways, [0, 0]);
  const { op, ca } = play(start, 32, { '-5': buy('SYD', 'HBA') }), [x, y] = [settled(op), settled(ca)], same = (list) => list.map(({ week, flown, missed, fees: f, missedFees, made }) => ({ week, flown, missed, f, missedFees, made })); assert.equal(x.length, 4); assert.deepEqual(same(x), same(y));
  for (const w of x) { assert.equal(w.flown + w.missed, 42); assert.equal(add(w.made.map(([,, n]) => n)), w.flown); assert.equal(w.fees, add(w.made.map(([id, type, n]) => n * openFee(base, TERMS, id, type)))); assert.deepEqual(new Set(w.made.map(([id]) => id)), new Set(['MEL-SYD', 'HBA-MEL'])); } assert.ok(x[1].flown > 34, JSON.stringify(x[1]));
  assert.equal(fees(op), add(x.map((w) => w.fees))); assert.equal(partners(op), 0 - add(x.map((w) => w.missedFees))); assert.equal(partners(ca), add(y.map((w) => w.sales - w.fees + w.missedFees))); assert.ok(y.every((w) => w.people > 0 && w.sales > 0));
  assert.ok(op.flights.filter((f) => f.landed && f.day < starts).every((f) => !f.contract)); for (const s of [op, ca]) assert.ok(isUsableSave(JSON.parse(JSON.stringify(s)), 1, at(s)));
});
test('a route opened while it runs joins by itself, in both games', () => {
  const { op, ca } = play(both(), 16, { '-5': buy('SYD'), 5: buy('HBA') }), [first, second] = settled(op); assert.ok(first.missed > 3); assert.ok(second.flown > first.flown); assert.ok(second.made.some(([id]) => id === 'HBA-MEL')); assert.deepEqual(settled(ca).map((w) => w.made), settled(op).map((w) => w.made));
  assert.deepEqual(givenTo(ca, only(ca)), plannedFor(at(op), op, only(op)).routes.map(add)); assert.deepEqual(typesUnder(at(ca), ca, only(ca)), typesUnder(at(op), op, only(op))); assert.equal(typesUnder(at(op), op, only(op)).length, 1);
  const w = weekByRoute(at(op), op, op.advancedTo).find((x) => x.route.id === 'MEL-SYD').week; assert.ok(w.made.partners > 0 && Number.isFinite(w.profit));
});
test('nothing flown costs the penalty, and the player is warned a week before', () => {
  const { op, ca } = play(both(), 9), all = 42 * TERMS.missed; assert.equal(partners(op), -all); assert.equal(partners(ca), all); assert.deepEqual(settled(op).map((w) => w.made), [[]]); const said = noticesFrom(at(op), op, day(1)).find((n) => n.title.startsWith('Too Few Flights')); assert.match(said.text, /from Melbourne/); assert.doesNotMatch(said.text, /undefined/);
});
test('the wrong size, a route that is too long and one from elsewhere earn nothing', () => {
  for (const terms of [{ seats: 30, upTo: 80 }, { mostKm: 400 }, { airports: ['PER'] }]) { const { op } = both(terms), after = fly(buy('SYD')(fly(op, day(-5))), day(3)); assert.ok(after.flights.some((f) => f.landed)); assert.ok(after.flights.every((f) => !f.contract), JSON.stringify(terms)); }
});
test('catching up in one go or in steps gives the same airline', () => {
  const ready = buy('SYD', 'HBA')(fly(both().op, day(-5))), once = fly(ready, day(12)); let steps = ready; for (let t = ready.advancedTo; t < day(12); t += 7 * HOUR) steps = fly(steps, t); steps = fly(steps, day(12)); assert.equal(once.cash, steps.cash); assert.deepEqual(once.agreements, steps.agreements);
});
test('with two airports, a route between them counts there and back alike', () => { const { op } = both({ airports: ['SYD', 'MEL'], flights: 14 }), after = buy('SYD')(fly(op, day(-5))), p = plannedFor(at(after), after, only(after)); assert.deepEqual(p.ways, [14, 14]); assert.equal(p.kind, null); });
test('a card can’t claim more than was agreed, a route it doesn’t allow, or numbers that don’t add up', () => {
  const start = both(), op = fly(buy('SYD')(fly(start.op, day(-5))), day(9)), card = cardOf(at(op), op, op.advancedTo), type = card.planes[0].type, lie = (week) => settled(fly(sees(fly(start.ca, day(9)), cardFrom(op, { ...card, contracts: [{ ref: REF, weeks: [{ week: 0, ...week }] }] })), day(10)));
  for (const week of [{ flown: 43, made: [['MEL-SYD', type, 43]] }, { flown: 10 }, { flown: 10, made: [['MEL-SYD', type, 9]] }, { flown: 10, made: [['BNE-SYD', type, 10]] }, { flown: 10, made: [['MEL-PER', type, 10]] }, { flown: 10, made: [['MEL-SYD', 'x', 10]] }, { flown: 10, made: [['MEL-SYD', 'b77w', 10]] }, { flown: 10, made: [['MEL-SYD', type, 20], ['HBA-MEL', type, -10]] }]) assert.deepEqual(lie(week), [], JSON.stringify(week)); assert.equal(lie({ flown: 10, made: [['MEL-SYD', type, 10]] })[0].fees, 10 * openFee(base, TERMS, 'MEL-SYD', type));
});
test('it can’t overlap another contract from the same airports, and its message names the airport', () => {
  const [first] = startsFrom(base, T), t = { ...TERMS, starts: first }, offered = { ...record({ starts: first }), state: 'offered', answered: undefined, until: T + 5 * DAY }, one = (route) => ({ route, flier: 'from', type: 'dash8-400', seats: 70, flights: 14, fee: 5000, missed: 0, starts: first, weeks: 4, opens: 5, shuts: 23 }), problem = (terms, list = [offered]) => offerProblem(base, list, OP, CA, terms, T);
  assert.equal(problem(t, []), null); assert.equal(problem(t), 'waiting'); assert.equal(problem(one(['MEL', 'HBA'])), 'waiting'); assert.equal(problem(one(['SYD', 'BNE'])), null); assert.equal(problem({ ...one(['MEL', 'HBA']), flier: 'to' }), null);
  const ca = hears(founded('Bee Air', 'B1', 'BNE', CA), [offered]), note = ca.notes.find((n) => n.system === 'agreements'); assert.match(wordsFor(at(ca), ca, note, {}).text, /routes from Melbourne/); assert.ok(isUsableSave(JSON.parse(JSON.stringify(ca)), 1, at(ca)));
});

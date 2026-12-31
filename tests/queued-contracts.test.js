// Contract flights in a week that waits for its start date: the operator's page counts them, and the carrier sees and sells them as soon as the week is saved, on the right dates only.
import test from 'node:test'; import assert from 'node:assert/strict'; import { world as raw } from './load.js'; import { takeListing } from './players-help.js'; import { week } from './made-up.js';
import { bringForward, foundAirline, isUsableSave } from '../sim/airline.js'; import { act, advance, startWeek, startDates } from '../sim/live.js'; import { DAY, HOUR, WEEK, localAt, mondayOf } from '../sim/clock.js'; import { onlyThoseIn } from '../sim/living.js'; import { worldFor } from '../sim/faces.js'; import { cardOf, meet, metBy, readCard, reallyFlown } from '../sim/players.js';
import { noticesFrom } from '../sim/systems.js'; import { busyness } from '../sim/boards.js'; import { othersOn, hiredWeek } from '../sim/living-skies.js'; import { routeCalled } from '../sim/living-costs.js'; import { learn } from '../sim/systems/agreements.js'; import { exampleOf, mondayAt, overOf, percentOf } from '../sim/agreements.js'; import { contractsOf, givenLater, givenTo, hiredLegs, plannedFor, plansFor, typesUnder, waysOf } from '../sim/contract-flights.js';

const base = onlyThoseIn({ ...raw, version: 1, living: { ...raw.living, on: true }, players: { ...raw.players, on: true }, agreements: { ...raw.agreements, on: true } }), T = Date.parse(base.market.shared.from) + 5 * DAY, OP = 'a-17', CA = 'b-18', REF = 'a-0.1';
const at = (save) => worldFor(base, save), founded = (name, iata, home, me) => { const w = worldFor(base, null), s = bringForward(foundAirline({ name, iata, icao: `${iata[0]}XQ`, home, colour: '#07402f' }, T, w), w); s.living.me = me; return s; }, fly = (save, until) => (until > save.advancedTo ? advance(save, until, at(save)) : save);
const starts = mondayOf(Math.floor(T / DAY)) + 2 * WEEK.length, day = (n) => mondayAt(base, starts) + n * DAY + 3 * HOUR, half = { airports: ['MEL'], flier: 'from', seats: 90, upTo: 150, mostKm: 1200, pay: 115, flights: 14, starts, weeks: 4, opens: 5, shuts: 23 }, TERMS = { ...half, missed: percentOf(exampleOf(base, half).fee, 20) };
const record = (terms = {}) => { const t = { ...TERMS, ...terms }; return { ref: REF, slot: 'a-0', version: 'v', state: 'signed', from: OP, to: CA, made: T + HOUR, until: T + 5 * DAY, over: overOf(base, t), answered: T + 2 * HOUR, terms: t }; };
const hears = (save, list) => { const w = at(save), done = act(save, save.advancedTo, w, 'agreements', (mine, copy, out) => learn(w, mine, out, list, save.living.me)); assert.equal(done.problem, undefined); return done.save; };
const cardFrom = (save, change = (x) => x) => readCard(base, save.living.me, change(JSON.parse(JSON.stringify(cardOf(at(save), save, save.advancedTo)))));
const sees = (save, ...cards) => { const there = worldFor(base, metBy(base, save, cards)), done = act(save, save.advancedTo, there, 'living', (_, copy, out) => meet(there, copy, out, cards, { id: save.living.me, stamp: String(save.advancedTo) })); assert.equal(done.problem, undefined); return done.save; };
// The operator has so many aircraft at Melbourne, and the carrier flies from Brisbane.
const both = (terms, planes = 1) => { const a = record(terms); let op = founded('Ay Air', 'A1', 'MEL', OP); for (let i = 0; i < planes; i++) op = takeListing(base, op, op.advancedTo + HOUR); return { op: hears(op, [a]), ca: hears(founded('Bee Air', 'B1', 'BNE', CA), [a]) }; };
// A week for one aircraft, from the start date nearest a day, or from now on.
const plan = (save, plane, to, trips, from = null, days = WEEK) => { const id = save.fleet[plane].id, w = week(save, id, 'MEL', to, save.advancedTo, { trips, spare: 20 }), when = from === null ? undefined : startDates(at(save), save, save.advancedTo).find((ms) => localAt(ms, 'Australia/Melbourne').day === from); assert.ok(from === null || when, 'a date that can be chosen'); const done = startWeek(save, { ...w, legs: w.legs.map((x) => ({ ...x, days: x.days.filter((d) => days.includes(d)) })), ...(when && { from: when }) }, save.advancedTo, at(save)); assert.equal(done.problem, undefined, JSON.stringify(done.problem)); return done.save; };
const only = (save) => contractsOf(at(save), save)[0], sold = (ca, d) => { const c = only(ca); return waysOf(c).flatMap(([from, to]) => hiredLegs(ca, c, from, to, d)).map((x) => x.leg.n).sort(); }, flown = (op, d) => op.flights.filter((f) => f.contract === REF && f.day === d).map((f) => f.number).sort();
// On every day that is on sale, the carrier has exactly the flights that the operator flies for it.
const agree = (op, ca, from, until, text = '') => { let n = 0; for (let d = from; d <= until; d++) { assert.deepEqual(d >= only(ca).first && d < only(ca).last ? sold(ca, d) : [], flown(op, d), `${text} day ${d - starts}`); n += flown(op, d).length; } return n; };
const settled = (save) => save.agreements.settled[REF] ?? [];

test('a queued week counts on the operator’s page, with the date it starts', () => {
  let { op } = both(); op = fly(op, day(-6)); op = plan(op, 0, 'SYD', 2, starts - 1); assert.equal(op.timetables.length, 0); assert.equal(op.queued.length, 1); const c = only(op), plans = plansFor(at(op), op, c);
  assert.deepEqual(plans.map((x) => x.ways), [[0, 0], [14, 14]]); assert.equal(plans[0].at, undefined); assert.equal(plans[1].at, op.queued[0].cut); assert.equal(plans[1].kind, null); assert.deepEqual(plannedFor(at(op), op, c).ways, [0, 0], 'what flies now'); assert.equal(typesUnder(at(op), op, c).length, 1);
  assert.ok(!noticesFrom(at(op), op, day(-2)).some((n) => n.title.startsWith('Too Few Flights')), 'it is all there by the first day');
  const few = both({ flights: 28 }); op = plan(fly(few.op, day(-6)), 0, 'SYD', 2, starts - 1); assert.match(noticesFrom(at(op), op, day(-2)).find((n) => n.title.startsWith('Too Few Flights')).text, /will have 14 out and 14 back once a new week starts/);
});
test('the carrier sees and sells a queued week as soon as it is saved, from the first day of both', () => {
  let { op, ca } = both(); op = fly(op, day(-6)); const before = cardFrom(op); assert.equal(before.planes[0].next, undefined); op = plan(op, 0, 'SYD', 2, starts - 1); const card = cardFrom(op); ca = sees(fly(ca, day(-6)), card);
  assert.deepEqual(only(ca).routes.map((x) => x.id), ['MEL-SYD']); assert.equal(sold(ca, starts).length, 4); assert.equal(agree(op, ca, starts - 5, starts + 3), 16); const c = only(ca); assert.ok(waysOf(c).every(([a, b]) => !hiredLegs(ca, c, a, b, starts - 2).length), 'nothing before it starts');
  assert.deepEqual(givenTo(ca, c), [0]); assert.deepEqual(givenLater(ca, c), [{ day: starts, routes: [28] }]); assert.equal(Object.keys(ca.agreements.numbers[REF]).length, 4, 'its own numbers are ready'); assert.ok(isUsableSave(JSON.parse(JSON.stringify(ca)), 1, at(ca)));
  const seen = reallyFlown(at(ca), ca, starts, starts, OP); assert.equal(seen.length, 4); assert.ok(seen.every((f) => f.for === CA && f.ref === REF));
  // What others say of a normal week is what flies now.
  assert.deepEqual(card.planes[0].legs, []); for (const key of ['week', 'routes']) assert.deepEqual(card[key], before[key], key); assert.deepEqual(card.face, before.face); assert.deepEqual(hiredWeek(at(ca), ca, starts), []); assert.equal(othersOn(at(ca), ca, routeCalled(base, 'MEL-SYD'), 'you', ca.living.day).flights, 0);
  const none = sees(fly(both().ca, day(-6)), before); assert.deepEqual(busyness(at(ca), ca, ca.living.day), busyness(at(none), none, none.living.day));
});
test('both come to the same for each week, from the first one', () => {
  let { op, ca } = both(); op = plan(fly(op, day(-6)), 0, 'SYD', 2, starts - 1); for (let d = -6; d <= 16; d++) { op = fly(op, day(d)); ca = fly(sees(ca, cardFrom(op)), day(d)); ca = sees(ca, cardFrom(op)); agree(op, ca, starts + Math.max(d, 0), starts + d + 8, `on ${d}`); }
  assert.equal(settled(op).length, 2); assert.deepEqual(settled(ca).map((w) => [w.flown, w.fees]), settled(op).map((w) => [w.flown, w.fees])); assert.equal(settled(op)[0].flown, 28); assert.ok(settled(ca)[0].people > 0 && settled(ca)[0].sales > 0);
  // The carrier sold the same days when it only knew the week from before it began.
  assert.equal(Object.values(ca.agreements.sold[REF]).reduce((n, x) => n + x.flights, 0), 16 * 4);
});
test('the first flights are sold though the operator hasn’t played since the week was saved', () => {
  let { op, ca } = both(); op = plan(fly(op, day(-6)), 0, 'SYD', 2, starts - 1); const card = cardFrom(op), old = cardFrom(op, (x) => { for (const p of x.planes) delete p.next; return x; }), after = (x) => fly(sees(fly(ca, day(-6)), x), day(3)), days = Object.values(after(card).agreements.sold[REF]);
  assert.deepEqual(days.map((x) => x.flights), [4, 4, 4]); assert.ok(days.every((x) => x.people > 0)); assert.equal(Object.keys(after(old).agreements.sold[REF] ?? {}).length, 0, 'without it nothing was sold');
});
for (const [name, first, second] of [['another route', 'SYD', 'HBA'], ['the same route at other times', 'SYD', 'SYD']]) for (const change of [7, 10]) test(`an aircraft that goes to ${name} on day ${change}: each week on its own dates, never both`, () => {
  let { op, ca } = both({ flights: 21 }); op = plan(fly(op, day(-9)), 0, first, 2); for (let d = -9; d <= 23; d++) {
    op = fly(op, day(d)); if (d === 2) { op = plan(op, 0, second, 1, starts + change); const [now, then] = plansFor(at(op), op, only(op)); assert.deepEqual([now.ways, then.ways, then.at], [[14, 14], [7, 7], op.queued[0].cut]); }
    ca = fly(sees(ca, cardFrom(op)), day(d)); ca = sees(ca, cardFrom(op)); agree(op, ca, starts + Math.max(d, 0), starts + d + 8, `on ${d}`);
    if (d === 3) { for (let x = 3; x <= 11; x++) assert.equal(sold(ca, starts + x).length, x < change ? 4 : 2, `day ${x}`); assert.equal(givenTo(ca, only(ca)).reduce((n, x) => n + x, 0), 28); assert.equal(givenLater(ca, only(ca)).at(-1).routes.reduce((n, x) => n + x, 0), 14); for (const monday of [starts, starts + 7]) assert.equal(hiredWeek(at(ca), ca, monday).reduce((n, x) => n + x.flights, 0), 28, 'a normal week is still what flies now'); }
  }
  assert.equal(settled(op).length, 3); assert.deepEqual(settled(ca).map((w) => w.flown), settled(op).map((w) => w.flown)); const by = ca.agreements.sold[REF]; for (const w of settled(op)) assert.equal(Object.entries(by).filter(([d]) => Math.floor((d - starts) / 7) === w.week).reduce((n, [, x]) => n + x.flights, 0), w.flown, `week ${w.week}`);
});
test('an aircraft that is to stop flying is only sold until then', () => {
  let { op, ca } = both(); op = fly(plan(fly(op, day(-9)), 0, 'SYD', 2), day(2)); const cut = startDates(at(op), op, op.advancedTo).find((ms) => localAt(ms, 'Australia/Melbourne').day === starts + 8), done = startWeek(op, { aircraft: op.fleet[0].id, legs: [], fares: {}, from: cut }, op.advancedTo, at(op)); assert.equal(done.problem, undefined); op = done.save; ca = sees(fly(ca, day(2)), cardFrom(op));
  assert.equal(sold(ca, starts + 7).length, 4); assert.equal(sold(ca, starts + 8).length, 0); assert.equal(sold(ca, starts + 20).length, 0); agree(op, ca, starts + 3, starts + 11); assert.deepEqual(plansFor(at(op), op, only(op)).at(-1).ways, [0, 0]); assert.match(noticesFrom(at(op), op, op.advancedTo).find((n) => n.title.startsWith('Too Few Flights')).text, /will have 0 out/);
});
test('when one aircraft’s queued week takes the places of another’s flights, the carrier has only the number agreed', () => {
  let { op, ca } = both({}, 2); op = fly(plan(fly(op, day(-9)), 0, 'SYD', 2), day(2)); op = plan(op, 1, 'HBA', 2, starts + 7); ca = sees(fly(ca, day(2)), cardFrom(op)); agree(op, ca, starts + 3, starts + 11);
  const c = only(ca), n = [...Array(7).keys()].reduce((sum, i) => sum + sold(ca, starts + 14 + i).length, 0); assert.equal(n, 2 * TERMS.flights); assert.ok(givenLater(ca, c).at(-1).routes.every((x) => x > 0));
});
test('a contract that starts after the queued week: the flights are the operator’s own until then', () => {
  let { op, ca } = both({ starts: starts + 7 }); op = plan(fly(op, day(-1)), 0, 'SYD', 2, starts + 2); ca = sees(fly(ca, day(-1)), cardFrom(op)); const c = only(ca), on = (d) => waysOf(c).flatMap(([a, b]) => sees(ca, cardFrom(op)) && hiredLegs(ca, c, a, b, d)).length;
  assert.equal(on(starts + 7), 4); assert.deepEqual(givenLater(ca, c).at(0), { day: starts + 7, routes: [28] }); assert.deepEqual(plansFor(at(op), op, only(op)).map((x) => x.ways), [[0, 0], [14, 14]]);
  for (let d = -1; d <= 16; d++) { op = fly(op, day(d)); ca = fly(sees(ca, cardFrom(op)), day(d)); ca = sees(ca, cardFrom(op)); agree(op, ca, starts + Math.max(d, 0), starts + d + 8, `on ${d}`); }
  const early = op.flights.filter((f) => f.day >= starts + 2 && f.day < starts + 7); assert.ok(early.length && early.every((f) => !f.contract && f.seats)); assert.ok(Object.keys(ca.agreements.sold[REF]).every((d) => d >= starts + 7)); assert.equal(settled(op)[0].flown, 28); assert.deepEqual(settled(ca).map((w) => w.flown), settled(op).map((w) => w.flown));
});
test('a card without it, from an older game, and one with nonsense in it still work', () => {
  let { op, ca } = both(); op = plan(fly(op, day(-6)), 0, 'SYD', 2, starts - 1); ca = fly(ca, day(-6)); const put = (next) => cardFrom(op, (card) => { for (const p of card.planes) if (next === undefined) delete p.next; else p.next = next; return card; });
  assert.deepEqual(sold(sees(ca, put(undefined)), starts), []); const good = cardOf(at(op), op, op.advancedTo).planes[0].next.at(-1);
  for (const next of ['x', [null], [{ day: 'x' }], [{ ...good, day: good.day + 1 }], [{ ...good, legs: 'x' }], [{ ...good, legs: [{ ...good.legs[0], from: 'XXX' }] }], [{ ...good, legs: good.legs.map(({ hired, ...x }) => x) }], Array(500).fill({ ...good, day: -7 })]) { const card = put(next); assert.ok(card, 'the airline is still there'); assert.deepEqual(sold(sees(ca, card), starts), [], JSON.stringify(next).slice(0, 80)); }
  assert.ok(put(Array(500).fill(good)).planes[0].next.length <= base.players.card.changes);
});

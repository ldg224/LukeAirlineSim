// One player's airline flying for another's: who sells the seats, who is paid, and that both sides come to the same for every week, however long either of them was away.
import test from 'node:test'; import assert from 'node:assert/strict'; import { world as raw } from './load.js'; import { startWeek, takeListing } from './players-help.js';
import { bringForward, foundAirline, isUsableSave } from '../sim/airline.js'; import { act, advance, hiredSales } from '../sim/live.js'; import { DAY, HOUR, WEEK, localAt, mondayOf } from '../sim/clock.js'; import { onlyThoseIn } from '../sim/living.js'; import { worldFor } from '../sim/faces.js'; import { cardOf, meet, metBy, readCard } from '../sim/players.js';
import { othersOn, yourFlights } from '../sim/living-skies.js'; import { routeCalled } from '../sim/living-costs.js'; import { playerWeek } from '../sim/world.js'; import { weekByRoute } from '../sim/routes.js'; import { noticesFrom } from '../sim/systems.js';
import { playRound, score } from '../sim/ladder.js'; import { busyness } from '../sim/boards.js'; import { worthOf } from '../sim/contract-worth.js';
import { learn, setFare } from '../sim/systems/agreements.js'; import { mondayAt, overOf, percentOf, usualFee } from '../sim/agreements.js'; import { contractsOf, plannedFor } from '../sim/contract-flights.js';

const base = onlyThoseIn({ ...raw, version: 1, living: { ...raw.living, on: true }, players: { ...raw.players, on: true }, agreements: { ...raw.agreements, on: true } }), T = Date.parse(base.market.shared.from) + 5 * DAY, OP = 'a-17', CA = 'b-18', ROUTE = ['MEL', 'SYD'], ID = 'MEL-SYD';
const at = (save) => worldFor(base, save), founded = (name, iata, home, to, me) => { const w = worldFor(base, null); let s = bringForward(foundAirline({ name, iata, icao: `${iata[0]}XQ`, home, colour: '#07402f' }, T, w), w); s = startWeek(base, takeListing(base, s, T + HOUR), to, 100); s.living.me = me; return s; };
const starts = mondayOf(Math.floor(T / DAY)) + 2 * WEEK.length, type = base.aircraftTypes.types.find((t) => t.id === founded('Ay Air', 'A1', 'MEL', 'SYD', OP).fleet[0].type) ?? null, first = founded('Ay Air', 'A1', 'MEL', 'SYD', OP), kind = type?.id ?? cardOf(at(first), first, first.advancedTo).planes[0].type;
const fee = percentOf(usualFee(base, { route: ROUTE, type: kind, seats: 100 }), 100), TERMS = { route: ROUTE, flier: 'from', type: kind, seats: 100, flights: 14, fee, missed: percentOf(fee, 20), starts, weeks: 4, opens: 5, shuts: 23 };
const record = (terms = {}, more = {}) => { const t = { ...TERMS, ...terms }; return { ref: 'a-0.1', slot: 'a-0', version: 'v', state: 'signed', from: OP, to: CA, made: T + HOUR, until: T + 5 * DAY, over: overOf(base, t), answered: T + 2 * HOUR, terms: t, ...more }; };
const hears = (save, list) => { const w = at(save), done = act(save, save.advancedTo, w, 'agreements', (mine, copy, out) => learn(w, mine, out, list, save.living.me)); assert.equal(done.problem, undefined); return done.save; };
const cardFrom = (save, sent) => readCard(base, save.living.me, JSON.parse(JSON.stringify(sent ?? cardOf(at(save), save, save.advancedTo))));
const sees = (save, ...cards) => { const there = worldFor(base, metBy(base, save, cards)), done = act(save, save.advancedTo, there, 'living', (_, copy, out) => meet(there, copy, out, cards, { id: save.living.me, stamp: String(save.advancedTo) })); assert.equal(done.problem, undefined); return done.save; };
const fly = (save, until) => advance(save, until, at(save)), day = (n) => mondayAt(base, starts) + n * DAY + 3 * HOUR, partners = (save) => save.ledger.filter((x) => x.agreement).reduce((n, x) => n + x.amount, 0), fees = (save) => Object.values(save.books).reduce((n, day) => n + (day.partners ?? 0), 0), settled = (save) => save.agreements.settled['a-0.1'] ?? [];
const both = (terms, more) => { const a = record(terms, more); let op = hears(founded('Ay Air', 'A1', 'MEL', 'SYD', OP), [a]), ca = hears(founded('Bee Air', 'B1', 'SYD', 'BNE', CA), [a]); return { op, ca: sees(ca, cardFrom(op)), a }; };
// Both play, looking at each other every so many days.
const play = ({ op, ca }, until, step = 1) => { for (let d = -10; d <= until; d += step) { if (day(d) > op.advancedTo) op = fly(op, day(d)); if (day(d) > ca.advancedTo) ca = fly(sees(ca, cardFrom(op)), day(d)); op = sees(op, cardFrom(ca)); ca = sees(ca, cardFrom(op)); } return { op, ca }; };

test('before the first day the operator sells its own seats, and from then on none', () => {
  const { op } = both(), after = fly(op, day(3)), on = after.flights.filter((f) => f.route === ID && f.seats + (f.contract ? 1 : 0)); assert.ok(on.some((f) => f.day < starts) && on.some((f) => f.day >= starts));
  for (const f of on) { assert.equal(Boolean(f.contract), f.day >= starts, `${f.id}`); if (f.contract) { assert.equal(f.seats, 0); assert.equal(f.sold, 0); if (f.landed) { assert.equal(f.money.partners, fee); assert.ok(!f.money.tickets && !f.money.freight); assert.ok(-f.money.ground < 1000, 'no freight to handle'); } } else if (f.landed) assert.ok(f.sold > 0 && !f.money.partners); }
  assert.ok(isUsableSave(JSON.parse(JSON.stringify(after)), 1, at(after)));
});
test('both sides come to the same for every week, and each week is paid once', () => {
  const { op, ca } = play(both(), 32), [x, y] = [settled(op), settled(ca)]; assert.equal(x.length, 4); assert.deepEqual(x.map(({ week, flown, missed, fees: f, missedFees }) => ({ week, flown, missed, f, missedFees })), y.map(({ week, flown, missed, fees: f, missedFees }) => ({ week, flown, missed, f, missedFees })));
  for (const w of x) { assert.equal(w.flown + w.missed, 28); assert.ok(w.flown > 20, JSON.stringify(w)); } for (const w of y) assert.ok(w.people > 0 && w.sales > 0, JSON.stringify(w));
  const flown = x.reduce((n, w) => n + w.flown, 0), missed = x.reduce((n, w) => n + w.missed, 0); assert.equal(fees(op), flown * fee, 'the operator is paid for what it flew'); assert.equal(partners(op), 0 - missed * TERMS.missed); assert.equal(partners(ca), y.reduce((n, w) => n + w.sales, 0) - flown * fee + missed * TERMS.missed);
  const later = fly(ca, day(60)); assert.equal(partners(later), partners(ca)); assert.ok(isUsableSave(JSON.parse(JSON.stringify(ca)), 1, at(ca)));
});
for (const away of [8, 30]) test(`a carrier who was away for ${away} days pays the same for each flight`, () => {
  const start = both(), often = play(start, 32); let ca = start.ca; for (let d = -10 + away; d < 32 + away; d += away) { const until = Math.min(d, 32); if (day(until) > ca.advancedTo) ca = fly(sees(ca, cardFrom(often.op)), day(until)); } ca = fly(ca, day(33));
  assert.deepEqual(settled(ca).map(({ week, flown, fees: f, missedFees }) => [week, flown, f, missedFees]), settled(often.op).map(({ week, flown, fees: f, missedFees }) => [week, flown, f, missedFees]));
});
test('an operator who was away has the same weeks as one who looked in every day', () => { const start = both(), often = play(start, 32).op, once = fly(start.op, day(32)); assert.deepEqual(settled(once).map((w) => w.week), [0, 1, 2, 3]); assert.deepEqual(settled(once), settled(often)); });
test('the carrier waits while the operator’s card says nothing of a week, and is paid nothing twice from a backup', () => {
  const start = both(), ca = fly(start.ca, day(9)); assert.deepEqual(settled(ca), []); assert.equal(partners(ca), 0); const op = fly(start.op, day(9)), next = fly(sees(ca, cardFrom(op)), day(10)); assert.equal(settled(next).length, 1);
  const back = JSON.parse(JSON.stringify(next)), again = fly(sees(back, cardFrom(op)), day(11)); assert.equal(settled(again).length, 1); assert.equal(partners(again), partners(next)); const old = fly(sees(JSON.parse(JSON.stringify(ca)), cardFrom(op)), day(10)); assert.equal(partners(old), partners(next), 'an older backup comes to the same');
});
test('a contract nobody flies costs the operator and brings the carrier the penalty', () => {
  const { op, ca } = play(both({ route: ['MEL', 'ADL'] }), 9), all = 28 * TERMS.missed; assert.deepEqual(settled(op).map((w) => w.flown), [0]); assert.equal(partners(op), -all); assert.equal(partners(ca), all); assert.deepEqual(plannedFor(at(op), op, contractsOf(at(op), op)[0]).ways, [0, 0]); assert.ok(noticesFrom(at(op), op, day(1)).some((n) => n.title.startsWith('Too Few Flights')));
});
test('flights past the number agreed are the operator’s own', () => { const { op } = both({ flights: 7 }), after = fly(op, day(8)), week = after.flights.filter((f) => f.route === ID && f.day >= starts && f.day < starts + 7 && f.landed); assert.equal(week.filter((f) => f.contract && f.from === 'MEL').length, 7); assert.ok(week.filter((f) => !f.contract && f.seats && f.sold).length > 5); });
test('the wrong aircraft or the wrong hours earn nothing', () => {
  const small = base.aircraftTypes.types.find((t) => t.id !== kind && t.typicalSeats > 60 && t.typicalSeats < 110).id; for (const [terms, why] of [[{ type: small, seats: 60 }, 'type'], [{ opens: 5, shuts: 5 }, 'hours']]) { const { op } = both(terms), after = fly(op, day(3)); assert.ok(after.flights.every((f) => !f.contract)); assert.equal(plannedFor(at(after), after, contractsOf(at(after), after)[0]).kind, why); }
});
test('notice ends it on a Monday: seats go back on sale and nothing more is paid', () => {
  let { op, ca } = play(both(), 2); const over = record({}, { notice: day(2), by: CA }); op = hears(op, [over]); ca = hears(ca, [over]); const c = contractsOf(at(op), op)[0]; assert.equal(c.last, starts + 14); ({ op, ca } = play({ op, ca }, 25)); assert.equal(settled(op).length, 2); assert.equal(settled(ca).length, 2);
  assert.ok(op.flights.filter((f) => f.route === ID && f.day >= starts + 14).every((f) => !f.contract)); assert.ok(op.flights.some((f) => f.route === ID && f.day >= starts + 15 && f.landed && f.sold > 0));
});
test('an operator that is gone: nobody pays anything for weeks it never told of', () => { const start = both(), ca = fly(sees(fly(start.ca, day(3))), day(9)); assert.equal(partners(ca), 0); assert.deepEqual(settled(ca).map((w) => [w.flown, w.missed]), [[0, 0]]); });
test('a card can’t claim more than was agreed, or a contract of somebody else’s', () => {
  const start = both(), op = fly(start.op, day(9)), card = cardOf(at(op), op, op.advancedTo), lie = (contracts) => fly(sees(fly(start.ca, day(9)), cardFrom(op, { ...card, contracts })), day(10)); const ca = lie([{ ref: 'a-0.1', weeks: [{ week: 0, flown: 5000 }, { week: 3, flown: 28 }] }]); assert.deepEqual(settled(ca).map((w) => [w.week, w.flown, w.fees]), [[0, 28, 28 * fee]]);
  for (const contracts of ['x', [{ ref: '<b>', weeks: [{ week: 0, flown: 5 }] }], [{ ref: 'z-0.1', weeks: [{ week: 0, flown: 5 }] }], [{ ref: 'a-0.1', weeks: [{ week: 0, flown: -5 }] }]]) assert.deepEqual(settled(lie(contracts)), [], JSON.stringify(contracts));
});
test('everybody else sees one airline on the route: the one that sells the seats', () => {
  const { op, ca } = play(both(), 3), r = routeCalled(base, ID), third = sees(fly(founded('Cee Air', 'C1', 'BNE', 'SYD', 'c-19'), day(3)), cardFrom(op), cardFrom(ca)); assert.ok(third.living.airlines[CA].routes[ID], JSON.stringify(Object.keys(third.living.airlines[CA].routes))); assert.equal(third.living.airlines[OP].routes[ID], undefined);
  const w = at(third), all = othersOn(w, third, r, 'you', third.living.day), mine = yourFlights(at(ca), ca, ca.living.day).get(r.n); assert.equal(all.flights, 28); assert.equal(mine.flights, 28); assert.ok(Math.abs(all.pull - mine.pull) < 0.1 * mine.pull, `${all.pull} ${mine.pull}`); assert.equal(othersOn(at(ca), ca, r, 'you', ca.living.day).flights, 0, 'the carrier doesn’t compete with its own seats'); assert.equal(yourFlights(at(op), op, op.living.day).get(r.n), undefined);
  assert.equal(othersOn(at(op), op, r, 'you', op.living.day).flights, 28, 'the operator sees the carrier there');
});
test('passengers and full flights are the carrier’s, and being on time counts for the operator', () => {
  const { op, ca } = play(both(), 8), [x, y] = [playerWeek(at(op), op, op.advancedTo), playerWeek(at(ca), ca, ca.advancedTo)]; const alone = fly(founded('Bee Air', 'B1', 'SYD', 'BNE', CA), day(8)); assert.ok(y.passengers > playerWeek(at(alone), alone, alone.advancedTo).passengers + 500); assert.ok(!x.passengers); assert.equal(x.filled, null);
  assert.ok(op.living.table.at(-1).places.find((p) => p.airline === 'you').people < ca.living.table.at(-1).places.find((p) => p.airline === 'you').people);
});
test('a dearer fare sells fewer seats, and the carrier’s own flights share the same people', () => {
  const { ca } = play(both(), 2), people = (save) => hiredSales(at(save), save, [ROUTE], starts + 3).reduce((n, x) => n + x.people, 0), dear = structuredClone(ca); dear.agreements.fares = { [ID]: 200 }; assert.ok(people(ca) > 0); assert.ok(people(dear) < people(ca)); assert.equal(hiredSales(at(ca), ca, [ROUTE], starts + 3).length, 4);
});
test('the forecast of a contract route is the fees less what the flights cost', () => { const { op } = play(both(), 3), week = weekByRoute(at(op), op, op.advancedTo).find((x) => x.route.id === ID).week; assert.equal(week.sold, 0); assert.equal(week.made.partners, 28 * fee); assert.equal(week.flights, 28); assert.ok(Number.isFinite(week.profit) && week.sums.fuel > 0); });
test('an airport counts each flight once, under the airline that sells its seats', () => {
  const { op, ca } = play(both(), 3), at_ = (save) => busyness(at(save), save, save.living.day).get('MEL'), [x, y] = [at_(op), at_(ca)]; assert.equal(x.flights, 14); assert.deepEqual([...x.airlines.keys()], [CA]); assert.equal(y.flights, 14); assert.deepEqual([...y.airlines.keys()], [null]); assert.equal(x.seats, y.seats);
});
test('the estimate of what a flight costs is close to what one costs', () => {
  const { op } = play(both(), 3), f = op.flights.filter((x) => x.contract && x.landed).at(-1), own = -Object.values(f.money).filter((v) => v < 0).reduce((n, v) => n + v, 0), guess = worthOf(base, { ...TERMS, seats: 137 }, op.advancedTo); assert.ok(Math.abs(guess.cost - own) < 0.1 * own, `${guess.cost} ${own}`); assert.ok(worthOf(base, { ...TERMS, seats: 137, fee: 2 * fee }, op.advancedTo).left > guess.left); assert.ok(guess.full > 0.3 && guess.full < 1);
});
test('a fare for others’ flights stays inside its limits', () => { const { ca } = both(), set = (v) => act(ca, ca.advancedTo, at(ca), 'agreements', (mine, copy, out) => setFare(at(ca), mine, out, ID, v)); assert.equal(set(150).save.agreements.fares[ID], 150); for (const v of [10, 900, NaN, '150x']) assert.equal(set(v).problem?.kind, 'fare', String(v)); });
test('a bigger number of days at once gives the same airline', () => { const start = both(), once = fly(start.op, day(12)); let steps = start.op; for (let t = start.op.advancedTo; t < day(12); t += 7 * HOUR) steps = fly(steps, t); steps = fly(steps, day(12)); assert.equal(once.cash, steps.cash); assert.deepEqual(once.agreements, steps.agreements); });
test('with some flights missed, the operator pays the penalty the carrier gets', () => {
  const { op, ca } = play(both({ flights: 21 }), 9), [x] = settled(op), [y] = settled(ca); assert.ok(x.flown > 20 && x.missed >= 14, JSON.stringify(x)); assert.equal(x.missed, y.missed); assert.equal(partners(op), -x.missed * TERMS.missed); assert.equal(partners(ca), y.sales - x.flown * fee + x.missed * TERMS.missed);
});
test('an airline that only flies for others still earns points for being on time, and for nothing else', () => {
  const row = (airline, people, more) => ({ airline, people, values: { onTime: 90, happy: 4, full: 80, growth: 5 }, ...more }), got = (more) => score(base, [row('you', 0, more), row(CA, 5000)], 1)[0].earned; assert.deepEqual(got({ away: 3836 }), { ...got({}), onTime: base.ladder.points[0] }); assert.equal(Object.values(got({ away: 50 })).reduce((n, x) => n + x, 0), 0);
  const { op } = play(both(), 8), w = at(op), day = starts + 7, rows = playRound(w, op, day, 1), me = rows.find((x) => x.airline === 'you'); assert.equal(me.people, 0); assert.equal(me.away, 28 * 137); assert.equal(me.values.full, null); assert.ok(me.values.onTime > 0);
  const card = cardFrom(op, { ...cardOf(w, op, op.advancedTo), rounds: [{ season: 1, round: 1, people: 0, values: me.values, away: 3836 }, { season: 1, round: 2, people: 0, values: me.values, away: 'x' }], sent: { '1.1': 5, '1.2': 5 } }); assert.deepEqual(card.rounds.map((x) => x.away), [3836, undefined]);
});

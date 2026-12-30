// People who change planes between an airline's own flights and the ones another player flies for it under a contract.
import test from 'node:test'; import assert from 'node:assert/strict'; import { world as raw } from './load.js'; import { takeListing } from './players-help.js'; import { week } from './made-up.js';
import { bringForward, foundAirline, isUsableSave } from '../sim/airline.js'; import { act, advance, startWeek, hiredOn, hiredSales, tripsWith } from '../sim/live.js'; import { DAY, HOUR, WEEK, mondayOf } from '../sim/clock.js'; import { onlyThoseIn } from '../sim/living.js'; import { worldFor } from '../sim/faces.js'; import { cardOf, meet, metBy, readCard } from '../sim/players.js';
import { airportOf, headCharges } from '../sim/demand.js'; import { fareInTrip } from '../sim/connections.js'; import { learn } from '../sim/systems/agreements.js'; import { mondayAt, overOf, percentOf, usualFee } from '../sim/agreements.js'; import { meetings, weekByRoute } from '../sim/routes.js'; import { tripsFor } from '../sim/trips.js'; import { contractsOf } from '../sim/contract-flights.js';

const base = onlyThoseIn({ ...raw, version: 1, living: { ...raw.living, on: true }, players: { ...raw.players, on: true }, agreements: { ...raw.agreements, on: true } }), alone = { ...base, connections: { ...base.connections, mostFlights: 1 } };
const T = Date.parse(base.market.shared.from) + 5 * DAY, OP = 'a-17', CA = 'b-18', REF = 'a-0.1', starts = mondayOf(Math.floor(T / DAY)) + 2 * WEEK.length, day = (n) => mondayAt(base, starts) + n * DAY + 3 * HOUR, add = (list, of = (x) => x) => list.reduce((n, x) => n + of(x), 0);
// One pair of games in one world. The carrier flies from Melbourne to Bali, and the operator from Bali to Surabaya for it.
function games(w0) {
  const at = (save) => worldFor(w0, save), founded = (name, iata, home, me) => { const w = worldFor(w0, null), s = bringForward(foundAirline({ name, iata, icao: `${iata[0]}XQ`, home, colour: '#07402f' }, T, w), w); s.living.me = me; return s; }, fly = (save, until) => advance(save, until, at(save));
  const flying = (s, ...places) => { for (const to of places) { s = takeListing(w0, s, s.advancedTo + HOUR); const now = s.advancedTo + HOUR, next = startWeek(s, week(s, s.nextAircraftId - 1, s.airline.home, to, now, { trips: to === 'SUB' ? 4 : 1, times: 1.4, spare: 20 }), now, at(s)); assert.equal(next.problem, undefined, JSON.stringify(next.problem)); s = next.save; } return s; };
  const cardFrom = (save) => readCard(w0, save.living.me, JSON.parse(JSON.stringify(cardOf(at(save), save, save.advancedTo)))), hears = (save, list) => { const w = at(save), done = act(save, save.advancedTo, w, 'agreements', (mine, copy, out) => learn(w, mine, out, list, save.living.me)); assert.equal(done.problem, undefined); return done.save; };
  const sees = (save, ...cards) => { const there = worldFor(w0, metBy(w0, save, cards)), done = act(save, save.advancedTo, there, 'living', (_, copy, out) => meet(there, copy, out, cards, { id: save.living.me, stamp: String(save.advancedTo) })); assert.equal(done.problem, undefined); return done.save; };
  const both = (own = ['DPS'], percent = base.agreements.fare.most, network = null) => {
    let op = network ? flying(founded('Ay Air', 'A1', 'MEL', OP), ...network) : flying(founded('Ay Air', 'A1', 'DPS', OP), 'SUB'), ca = flying(founded('Bee Air', 'B1', 'MEL', CA), ...own); const type = cardOf(at(op), op, op.advancedTo).planes[0].type, priced = (route) => ({ route, fee: percentOf(usualFee(w0, { route, type, seats: 100 }), 100) }), { fee } = priced(['DPS', 'SUB']), terms = { ...(network ? { routes: network.map((to) => priced(['MEL', to])), least: 0 } : priced(['DPS', 'SUB'])), flier: 'from', type, seats: 100, flights: 28, missed: percentOf(fee, 20), starts, weeks: 4, opens: 5, shuts: 23 };
    const a = { ref: REF, slot: 'a-0', version: 'v', state: 'signed', from: OP, to: CA, made: T + HOUR, until: T + 5 * DAY, over: overOf(w0, terms), answered: T + 2 * HOUR, terms }; op = hears(op, [a]); ca = hears(ca, [a]); ca.agreements.fares = { 'DPS-SUB': percent, 'HBA-MEL': percent, 'MEL-OOL': percent }; return { op, ca: sees(ca, cardFrom(op)), terms };
  };
  const play = ({ op, ca, terms }, until) => { for (let d = -10; d <= until; d++) { if (day(d) > op.advancedTo) op = fly(op, day(d)); if (day(d) > ca.advancedTo) ca = fly(sees(ca, cardFrom(op)), day(d)); op = sees(op, cardFrom(ca)); ca = sees(ca, cardFrom(op)); } return { op, ca, terms }; };
  return { at, fly, sees, cardFrom, both, play };
}
const G = games(base), begun = G.both(), done = G.play(begun, 16), plainGames = games(alone), plain = plainGames.play(plainGames.both(), 16), { ca, op, terms } = done, w = G.at(ca), settled = (save) => save.agreements.settled[REF] ?? [], ROUTE = [['DPS', 'SUB']];
const landed = (save) => save.flights.filter((f) => f.landed && f.seats && f.day >= starts && f.day < starts + 14);

test('people go from the airline’s own flight on to the contract’s, and from the contract’s on to its own', () => {
  const ways = new Set(); for (const f of ca.flights.filter((x) => x.seats && !x.left)) for (const { way, people } of tripsWith(w, ca, f)) { assert.ok(people > 0); ways.add(way.map((x) => `${x.from}${x.hired ? ' for us' : ''}`).join()); }
  assert.ok(ways.has('MEL,DPS for us'), [...ways].join('; ')); assert.ok(ways.has('SUB for us,DPS'), [...ways].join('; ')); assert.ok(add(landed(ca), (f) => f.joined ?? 0) > 0); assert.equal(add(landed(plain.ca), (f) => f.joined ?? 0), 0);
});
test('no seat is sold twice: people who change only get what nobody else took', () => {
  let changed = 0, checked = 0; for (let d = starts + 1; d < starts + 20; d++) { const sold = hiredSales(w, ca, ROUTE, d), before = hiredSales(G.at(ca), ca, ROUTE, d); assert.deepEqual(sold, before); for (const x of sold) { checked++; assert.ok(x.joined >= 0 && x.people <= x.seats + 1e-9, JSON.stringify(x)); changed += x.joined; } } assert.ok(checked > 20 && changed > 0);
  for (const f of ca.flights) if (f.seats) assert.ok(f.sold <= f.seats, f.id);
  // Without anybody changing planes, the same flights sell the same seats to the same people. The rest is what they pay for their part of a trip.
  const none = { ...w, connections: alone.connections }; for (let d = starts + 7; d < starts + 14; d++) { const [a, b] = [w, none].map((x) => hiredSales(x, ca, ROUTE, d)); a.forEach((x, i) => { assert.equal(b[i].joined, 0); assert.ok(Math.abs(x.people - x.joined - b[i].people) < 1e-9); assert.ok(x.sales >= b[i].sales - 1e-9); }); }
});
test('a contract flight that is nearly full takes fewer people who change, and a full one none', () => {
  const asking = (percent) => { const s = structuredClone(ca); s.agreements.fares = { 'DPS-SUB': percent }; return hiredSales(G.at(s), s, ROUTE, starts + 9); }; let some = 0, few = 0, none = 0;
  for (let p = 50; p <= 200; p += 5) for (const x of asking(p)) { assert.ok(x.people <= x.seats + 1e-9, JSON.stringify(x)); if (x.people > x.seats - 1e-6) { if (x.joined > 1e-6) few++; else none++; } else if (x.joined > 0) some++; }
  assert.ok(some && few && none, `${some} ${few} ${none}`);
});
test('as many people get off one flight as get on the next, and each flight is paid its own part once', () => {
  const all = new Map(); for (const f of ca.flights.filter((x) => x.seats && !x.left && x.day >= starts + 18 && x.day <= starts + 20)) { for (const t of tripsWith(w, ca, f)) for (const x of t.way) if (x.hired) all.set(x.id, (all.get(x.id) ?? 0) + t.people); }
  let same = 0; for (let d = starts + 18; d <= starts + 20; d++) for (const [from, to] of [['DPS', 'SUB'], ['SUB', 'DPS']]) { const flights = hiredOn(w, ca, from, to, d), sold = hiredSales(w, ca, ROUTE, d).filter((x) => x.from === from); flights.forEach((f, i) => { const met = tripsMet(f); if (!met) return; assert.ok(Math.abs(sold[i].joined - met) < 0.02, `${sold[i].joined} ${met}`); same++; }); } assert.ok(same);
  function tripsMet(f) { return all.get(f.id); }
  for (const d of [starts + 9]) for (const x of hiredSales(w, ca, ROUTE, d)) if (x.joined) { const f = hiredOn(w, ca, x.from, x.to, d)[0], none = hiredSales({ ...w, connections: alone.connections }, ca, ROUTE, d).find((y) => y.from === x.from), one = x.sales - none.sales; assert.ok(Math.abs(one / x.joined - fareInTrip(w, f, f.cabins.at(-1).fare)) < 1e-6); }
});
test('both games agree on every week, and the airline that flies gets its set price and nothing more', () => {
  const [x, y] = [settled(op), settled(ca)], same = (list) => list.map(({ week, flown, missed, fees, missedFees }) => ({ week, flown, missed, fees, missedFees })); assert.equal(x.length, 2); assert.deepEqual(same(x), same(y)); for (const z of x) assert.equal(z.fees, z.flown * terms.fee);
  assert.deepEqual(x, settled(plain.op)); assert.equal(op.cash, plain.op.cash); assert.deepEqual(op.books, plain.op.books); assert.ok(op.flights.filter((f) => f.contract).every((f) => !f.sold && !f.join && !f.joined));
  y.forEach((z, i) => { const before = settled(plain.ca)[i]; assert.ok(z.people > before.people, `${z.people} ${before.people}`); assert.ok(z.sales > before.sales); }); assert.equal(add(ca.ledger.filter((l) => l.agreement), (l) => l.amount), add(y, (z) => z.sales - z.fees + z.missedFees)); assert.ok(ca.cash > plain.ca.cash);
  // What the carrier says on its card is what the operator sees.
  assert.deepEqual(op.living.airlines[CA].weeks, G.cardFrom(ca).weeks);
});
test('what airports charge for each passenger comes off for the ones who change too', () => {
  const next = G.fly(ca, day(17)), d = Number(Object.keys(next.agreements.sold[REF]).at(-1)), sold = hiredSales(G.at(next), next, ROUTE, d), kept = next.agreements.sold[REF][d]; assert.ok(Math.abs(kept.people - add(sold, (x) => x.people)) < 1e-6); assert.ok(Math.abs(kept.sales - add(sold, (x) => x.sales - x.people * headCharges(w, airportOf(w, x.from), false, d * DAY))) < 1e-6);
});
test('it comes to the same however the days are cut up, and the save still opens', () => {
  const once = G.fly(ca, day(19)); let steps = ca; for (let t = ca.advancedTo; t < day(19); t += 7 * HOUR) steps = G.fly(steps, t); steps = G.fly(steps, day(19)); assert.equal(once.cash, steps.cash); assert.deepEqual(once.agreements, steps.agreements); assert.deepEqual(once.flights, steps.flights); assert.ok(isUsableSave(JSON.parse(JSON.stringify(once)), 1, w));
});
test('when the operator moves its flights, the airline that sells them sells its own again', () => {
  const card = G.cardFrom(op), gone = { ...card, planes: card.planes.map((p) => ({ ...p, legs: [] })) }, joined = (s) => add(s.flights.filter((f) => !f.left), (f) => f.join?.want ?? 0); assert.ok(joined(ca) > 0); const lost = G.sees(ca, gone); assert.equal(joined(lost), 0); assert.ok(lost.flights.filter((f) => f.seats && !f.left).every((f) => (f.had ?? 0) <= f.held && f.held <= f.seats)); assert.ok(Math.abs(joined(G.sees(lost, card)) - joined(ca)) < 0.5);
});
test('an airline without flights of its own there sells no trips with a change, and one that only sells still works', () => {
  const far = G.play(G.both(['HBA']), 3); assert.ok(far.ca.flights.every((f) => !f.join?.want)); for (const x of hiredSales(G.at(far.ca), far.ca, ROUTE, starts + 1)) assert.equal(x.joined, 0); const none = G.play(G.both([]), 9); assert.ok(settled(none.ca)[0].people > 0);
});
test('an airline without any aircraft can sell trips from one contract flight to another, each part paid once', () => {
  const net = G.play(G.both([], 200, ['HBA', 'OOL']), 9), at = G.at(net.ca), routes = [['MEL', 'HBA'], ['MEL', 'OOL']], sum = (from, to, sold) => add(sold.filter((x) => x.from === from && x.to === to), (x) => x.joined);
  // They change overnight, so days are taken together.
  const week = Array.from({ length: 5 }, (_, i) => hiredSales(at, net.ca, routes, starts + 7 + i)).flat(), [first, then] = [sum('OOL', 'MEL', week), sum('MEL', 'HBA', week)]; assert.ok(first > 0); assert.ok(Math.abs(first - then) < first / 4, `${first} ${then}`); assert.ok(week.every((x) => x.people <= x.seats + 1e-9)); const [x, y] = [settled(net.op)[0], settled(net.ca)[0]]; assert.deepEqual([x.flown, x.fees], [y.flown, y.fees]); assert.equal(net.ca.fleet.length, 0);
});
test('the forecast, the flight number’s page and Flight Search have the same trips', () => {
  const now = ca.advancedTo, n = ca.timetables[0].legs.find((x) => x.from === 'MEL').n, back = ca.timetables[0].legs.find((x) => x.to === 'MEL').n, after = meetings(w, ca, n, now).after.filter((x) => x.ref), before = meetings(w, ca, back, now).before.filter((x) => x.ref); assert.ok(after.some((x) => x.to === 'SUB' && x.people > 0 && x.ref === REF)); assert.ok(before.some((x) => x.from === 'SUB' && x.people > 0)); for (const x of [...after, ...before]) assert.ok(Object.values(ca.agreements.numbers[REF]).includes(x.n));
  assert.ok(weekByRoute(w, ca, now).some((x) => x.week.changing > 0)); assert.deepEqual(meetings(G.at(op), op, op.timetables[0].legs[0].n, op.advancedTo), { before: [], after: [] });
  const found = [1, 2, 3].flatMap((d) => tripsFor(w, ca, { from: 'MEL', to: 'SUB', day: starts + 16 + d, cabin: 'any', people: 1, sort: 'best', full: true }, now).list).filter((x) => !x.airline && x.legs.length > 1); assert.ok(found.length); for (const x of found) { assert.ok(x.legs[1].ref === REF && x.fare > 0 && Number.isInteger(x.left) && x.left >= 0, JSON.stringify(x)); }
  assert.equal(contractsOf(w, ca).length, 1);
});

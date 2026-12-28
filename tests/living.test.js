// The airlines that run themselves after The Great Reset.
import test from 'node:test';
import assert from 'node:assert/strict';
import { json, world } from './load.js';
import './slow-pace.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { airlinesAt, airlinesIn, airlinesOn, fleetOf, flightsOn, networkOf, weekOf } from '../sim/airlines.js';
import { DAY, WEEK } from '../sim/clock.js';
import { airportOf, isGuess, rivalFlights, routeId } from '../sim/demand.js';
import { act, advance, marketAt, marketOf, marketToday, planFor, startWeek } from '../sim/live.js';
import { takeNow } from '../sim/systems/market.js';
import { fillWeek } from '../sim/timetable.js';
import { airlinesNow, isLiving, onlyThoseIn, planesOf } from '../sim/living.js'; import { comingBack } from '../sim/living.js';
import { giveWeek, firstFare, letGo, sitDown } from '../sim/living-mind.js';
import { YOU, listed, startOfDay } from '../sim/market.js';
import { kindOf, reaches, routeCalled, routesOf } from '../sim/living-costs.js';
import { aboutAirline, backOn, badBoss, isMonday, mayFly, othersOn, routeOfTrip, skiesOf, tripHours } from '../sim/living-skies.js';
import { paintsOf } from '../sim/living-paint.js';
import { movesOn, planesAt, slotsTaken, tableOf, timesAt } from '../sim/living-views.js';
import { limitNow, limitRoom, limitedOn, settleSlots, slotCost } from '../sim/living-limits.js';
import { boxRoom, boxesADay, slotPrice, slotsLeft } from '../sim/slots.js';
import { marketsFrom, pickMarkets, whoFlies } from '../sim/markets.js';
import { placesFrom } from '../sim/routes.js';
import { wantedAWeek } from '../sim/cargo.js';
import { gatesAt, holderOf, rentOf } from '../sim/gates.js';
import { gatesWeek } from '../sim/living-gates.js';
import { newSister } from '../sim/systems/sisters.js';
import { rivals } from '../sim/systems/rivals.js';
import { shopsOf } from '../sim/maintenance.js';
import { bestWeek } from '../sim/first-aircraft.js';
import { usedOn } from '../sim/aircraft-market.js';
import { worldFor } from '../sim/faces.js';
import { limitFor, usedBy } from '../sim/rights.js';
import { pack, unpack } from '../app/pack.js';

const START = Date.UTC(2027, 0, 4), all = { ...world, living: { ...world.living, on: true } }, after = worldFor(onlyThoseIn(all), null), sent = (x) => JSON.parse(JSON.stringify(x));
const begin = (w) => bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, START, w), w), on = (weeks) => START + weeks * WEEK.length * DAY;
// Nine weeks of the new world, with the player only watching. Every test looks at the same ones.
const first = begin(after), later = advance(first, on(9), after), ids = airlinesNow(after, later), { living } = later;

test('a new airline starts after The Great Reset', () => { assert.equal(json('data/living.json').on, true); });
test('one setting decides the world a new airline starts in, and an airline stays in the world it started in', () => {
  const now = begin(world); assert.ok(!isLiving(now)); assert.ok(isLiving(first)); assert.ok(isUsableSave(first, first.version, world)); assert.ok(isUsableSave(sent(later), later.version, world));
  assert.ok(!isLiving(bringForward(now, after))); assert.ok(isLiving(bringForward(first, world)));
});
test('before the reset every airline is flying, and on its first day only those near the player are there, with money and nothing else', () => {
  assert.deepEqual(airlinesNow(world, begin(world)), airlinesIn(world).map((x) => x.id)); const there = Object.values(first.living.airlines), near = airlinesIn(after).filter((x) => !world.demand.overseas.asia.includes(x.nations[0]));
  assert.deepEqual(airlinesNow(after, first), near.map((x) => x.id)); assert.ok(there.every((x) => x.cash === world.economy.startingCash && !x.planes.length && !Object.keys(x.routes).length));
});
test('the world is the same whether the game was open or closed, and saved and opened again on the way', () => {
  let open = sent(first); for (let day = 1; day <= 3 * WEEK.length; day += 1) { const before = sent(open.living), next = advance(open, START + day * DAY + 1000, after); assert.deepEqual(sent(open.living), before, 'what was there before is never changed'); open = day % 4 ? next : bringForward(unpack(pack(next, 1)), after); }
  assert.deepEqual(sent(open.living), sent(advance(first, START + 3 * WEEK.length * DAY + 1000, after).living));
});
test('another airline has another world', () => { const other = bringForward({ ...foundAirline({ name: 'Other Air', iata: 'O7', icao: 'OTH', home: 'MEL', colour: '#07402f' }, START, after) }, after); assert.notDeepEqual(sent(advance(other, on(2), after).living.airlines), sent(advance(first, on(2), after).living.airlines)); });

test('every airline flies only what the player could: in reach, where it may, and no longer than a day', () => {
  let flying = 0;
  for (const id of ids) for (const plane of planesOf(after, later, id)) {
    const kind = kindOf(world, plane), me = aboutAirline(after, id), trips = plane.trips.map((t) => ({ ...t, r: routeOfTrip(world, plane, t) })), hours = trips.reduce((sum, t) => sum + t.perDay * tripHours(world, kind, t.r, me.style), 0); if (!trips.length) continue; flying += 1;
    for (const { r } of trips) { assert.ok(reaches(world, kind, r), `${plane.type} reaches ${r.id}`); assert.ok(mayFly(world, me, r), `${id} may fly ${r.id}`); }
    assert.ok(hours <= world.living.day.hours[kind.body] || (trips.length === 1 && trips[0].perDay === 1 && hours <= world.living.day.longestHours), `${plane.registration} is busy for ${hours} hours`);
  }
  assert.ok(flying > 40);
});
test('in the first week everyone takes one aircraft at most, at its listed rent, and leaves the ones held for the player', () => {
  const week = advance(first, on(1) - DAY, after), had = new Map(listed(after, first).map((x) => [x.registration, x])), taken = airlinesNow(after, week).flatMap((id) => { const planes = planesOf(after, week, id); assert.ok(planes.length <= 1, id); return planes; });
  assert.equal(taken.length, airlinesNow(after, week).length); for (const x of taken.filter((y) => had.has(y.registration))) { const was = had.get(x.registration); assert.ok(!was.held); assert.equal(x.weekly, was.weekly); assert.equal(x.livery, was.livery); assert.equal(x.deposit, was.weekly * world.leases.depositWeeks); }
  assert.ok(listed(after, week).some((x) => x.held?.airline === YOU));
});
test('airlines win aircraft with offers and order new ones, a few at a time, and nobody has an aircraft twice', () => {
  const all = ids.flatMap((id) => planesOf(after, later, id)); assert.equal(new Set([...all, ...listed(after, later)].map((x) => x.registration)).size, all.length + listed(after, later).length);
  assert.ok(all.some((x) => x.built > START)); assert.ok(later.market.results.length > 10);
});
test('giving an aircraft back costs an airline what it would cost the player, and it goes on the Used Market with its past', () => {
  for (const [weeks, pays] of [[40, world.orders.breakWeeks], [5, 5], [0, 0]]) {
    const save = sent(later), id = ids.find((x) => planesOf(after, save, x).some((p) => p.trips.length)), mine = save.living.airlines[id], plane = mine.planes.find((p) => p.trips.length), day = living.day, gone = plane.trips.map((t) => routeOfTrip(world, plane, t).id); plane.until = day + weeks * WEEK.length; const week = structuredClone(save), before = week.living.airlines[id]; giveWeek(after, week, id, before.planes.find((p) => p.registration === plane.registration), { base: plane.base, trips: [] }, day, 'losing-money');
    letGo(after, save, id, plane, day, { id: 'losing-money', facts: {} }); assert.equal(mine.cash, before.cash + plane.deposit - pays * plane.weekly); assert.ok(!mine.planes.includes(plane)); const there = listed(after, save).find((x) => x.registration === plane.registration); assert.equal(there.past.at(-1).airline, id); assert.equal(there.because.id, 'losing-money'); assert.equal(there.at, plane.base);
    for (const route of gone) assert.equal(Boolean(mine.routes[route]), Boolean(skiesOf(world, save).on.get(routeCalled(world, route).n)?.has(id)), route);
  }
});
test('a rent is set again after a year and never goes up, and an aircraft that is too old goes back', () => {
  const save = sent(later), day = living.day, [id, other] = ids.filter((x) => planesOf(after, save, x).some((p) => p.trips.length && !p.poor)), plane = planesOf(after, save, id).find((p) => p.trips.length && !p.poor), was = (plane.weekly *= 50), old = planesOf(after, save, other)[0], days = Math.round(world.orders.yearDays);
  plane.until = day; plane.built = startOfDay(after, save, day) - 5 * days * DAY; old.until = day; old.built = startOfDay(after, save, day) - 30 * days * DAY; for (const x of [id, other]) sitDown(after, save, x, day, false);
  assert.ok(plane.weekly < was); assert.equal(plane.until, day + days); assert.ok(planesOf(after, save, id).includes(plane)); assert.ok(!planesOf(after, save, other).includes(old)); assert.equal(save.living.moves.findLast((m) => m.registration === old.registration && m.kind === 'retired').because.id, 'old-aircraft');
});
test('the player flies among them: the others see those flights, and the player has a place in the table, whether the game is open or closed', () => {
  const to = 'SYD', id = routeId('MEL', to), held = listed(after, first).find((x) => x.held?.airline === YOU), at = START + 60 * 60 * 1000, { save: taken } = act(first, at, after, 'market', (mine, copy, out) => takeNow(after, copy, out, { id: held.id, kind: 'lease' }, at)), [plane] = taken.fleet, ends = ['MEL', to];
  const { save, problem } = startWeek(taken, { aircraft: plane.id, legs: fillWeek(planFor(after, plane, taken), 'MEL', to, new Set(), at), fares: { [id]: { ends, fares: ends.map((x) => Math.round(marketOf(after, ...ends).fare(airportOf(world, x), at))) } } }, at, after); assert.equal(problem, undefined);
  const end = advance(save, on(3) + 1000, after); let open = save; for (let day = 1; day <= 3 * WEEK.length; day += 2) open = advance(open, START + day * DAY + 1000, after); assert.deepEqual(sent(advance(open, on(3) + 1000, after).living), sent(end.living));
  const mine = tableOf(after, end).find((x) => x.airline === YOU), r = routeCalled(world, id), seen = othersOn(after, end, r, ids[0], end.living.day); assert.equal(mine.aircraft, 1); assert.ok(mine.people > 0); assert.ok(seen.flights > 0 && seen.pull > 0); assert.ok(backOn(world, end.living, r) > backOn(world, first.living, r, end.living.day), 'more people are back than if nobody had flown there');
});
test('what a route says, what an airline says and what its aircraft do all agree', () => {
  const day = living.day, week = weekOf(after, later, day); let flights = 0;
  for (const [id, list] of week.routes) {
    assert.deepEqual(airlinesOn(after, later, id, day), list); const all = flightsOn(after, later, id, day), numbers = all.map((f) => f.number); assert.equal(new Set(numbers).size, numbers.length, id);
    for (const x of list) { assert.equal(all.filter((f) => f.airline === x.airline).length * WEEK.length, 2 * x.flights, `${x.airline} on ${id}`); assert.ok(x.passengers <= x.flights * x.seats); assert.ok(networkOf(after, later, x.airline, day).includes(x)); flights += x.flights; }
  }
  for (const id of ids) { assert.equal(fleetOf(after, later, id, day).reduce((sum, x) => sum + x.aircraft, 0), planesOf(after, later, id).length); assert.deepEqual(Object.keys(living.airlines[id].routes).sort(), networkOf(after, later, id, day).map((x) => x.route).sort()); }
  assert.ok(flights > 500); assert.ok(airlinesAt(after, later, 'SYD', day).length > 3);
});
test('no aircraft is in two places at once, and every turn at an airport is one landing and one leaving', () => {
  const day = living.day; for (const { arrives, leaves } of timesAt(after, later, 'SYD', day)) { assert.ok(arrives || leaves); if (arrives && leaves) assert.ok(leaves.at > arrives.at); }
  for (const id of ids) for (const x of planesAt(after, later, id, later.advancedTo)) { if (x.flight) assert.ok(x.flight.leavesAt <= later.advancedTo && x.flight.landsAt > later.advancedTo); if (x.next && x.flight) assert.equal(x.next.from, x.flight.to); }
});
test('the player finds the others there as they are, and only the people who are back', () => {
  const id = [...weekOf(after, later, living.day).routes].map(([x]) => x).sort((a, b) => backOn(after, living, routeCalled(world, a)) - backOn(after, living, routeCalled(world, b)))[0], [from, to] = id.split('-'), then = marketAt(world, begin(world), from, to, later.advancedTo, living.day), now = marketAt(after, later, from, to, later.advancedTo, living.day), r = routeCalled(world, id);
  assert.ok(now.peopleAWeek < then.peopleAWeek); assert.ok(now.peopleAWeek > 0); assert.ok(now.rivalFlightsAWeek > 0); assert.equal(now.fare(airportOf(world, from), START), then.fare(airportOf(world, from), START)); assert.equal(routeId(from, to), r.id);
});
test('every page counts the rivals who really fly a route, and none on the first day', () => {
  const list = marketsFrom(after, later, 'MEL', null), day = living.day; let busy = 0;
  for (const x of list) { const on = airlinesOn(after, later, x.id, day), n = on.reduce((sum, r) => sum + 2 * r.flights, 0); busy += n > 0; assert.equal(rivalFlights(x.market), n, x.id); assert.equal(x.market.flown, n > 0); assert.ok(!isGuess(x.market)); if (!n) assert.equal(x.market.seatsFilled, null, x.id); else assert.ok(x.market.seatsFilled === null || (x.market.seatsFilled >= 0 && x.market.seatsFilled <= 1)); }
  assert.ok(busy > 50); const top = pickMarkets(list, { show: 'all', allowed: false, sort: 'flights', down: true }, later.advancedTo).map((x) => rivalFlights(x.market)); assert.deepEqual(top, [...top].sort((a, b) => b - a));
  assert.ok(marketsFrom(after, first, 'MEL', null).every((x) => rivalFlights(x.market) === airlinesOn(after, first, x.id, first.living.day).reduce((sum, r) => sum + 2 * r.flights, 0)));
  const { craft } = planFor(after, { type: 'a320neo', id: 1 }, later); for (const { a, market } of placesFrom(after, later, craft, 'MEL', 40)) { assert.deepEqual([rivalFlights(market), market.peopleAWeek], [rivalFlights(marketToday(after, later, 'MEL', a.iata)), marketToday(after, later, 'MEL', a.iata).peopleAWeek]); assert.equal(whoFlies(after, later, airportOf(after, 'MEL'), a, later.advancedTo, 28).rivals.reduce((sum, r) => sum + r.flights, 0), rivalFlights(market)); }
  const old = begin(world); assert.equal(marketToday(world, old, 'MEL', 'SYD'), marketOf(world, 'MEL', 'SYD'));
});
test('Monday brings a table of everyone, and every move has its reason', () => {
  const table = tableOf(after, later); assert.equal(table.length, ids.length + 1); assert.deepEqual(table.map((x) => x.place), table.map((_, i) => i + 1)); assert.ok(table.some((x) => x.airline === 'you')); assert.ok([table, tableOf(after, advance(first, on(8), after))].some((week) => week.some((x) => x.was && x.was !== x.place)), 'places change from one week to the next');
  for (const m of living.moves) { if (!['aircraft', 'ordered'].includes(m.kind)) assert.ok(m.because.id, m.kind); if (!['aircraft', 'ordered', 'started', 'trouble', 'retired', 'closed'].includes(m.kind)) assert.ok(m.route, m.kind); } assert.deepEqual(movesOn(after, later), []);
});
test('where everyone asks more than usual, a new airline starts a little under the lowest of them, and never above the most anyone may ask', () => {
  const { fares } = after.living, me = { premium: 50, cheap: 50 }, at = (lowest, who = me) => firstFare(after, who, { lowest }); assert.equal(at(Infinity), 100); assert.equal(at(150), Math.round(150 * (1 - fares.followsPercent / 100))); assert.equal(at(101), 100); assert.equal(at(fares.most * 2), fares.most); assert.ok(at(80, { premium: 0, cheap: 100 }) < 80);
});
test('an airline orders only what is still made, in sizes it flies', () => {
  const type = (id) => world.aircraftTypes.types.find((t) => t.id === id), makers = later.living.moves.filter((m) => m.kind === 'ordered'); assert.ok(makers.length > 5);
  for (const m of makers) { const t = type(m.type); assert.ok(!t.noLongerMade && !t.left, m.type); assert.ok([...aboutAirline(after, m.airline).types].some((x) => type(x).body === t.body), `${m.airline} ${m.type}`); }
});
test('an airline that owes money gives its worst aircraft back, and one that goes on owing it closes: its aircraft are for sale and its routes are free', () => {
  const { givesBack, brokeWeeks } = after.living.trouble, save = sent(later), id = ids.find((x) => planesOf(after, save, x).filter((p) => p.trips.length).length > givesBack + 2), had = planesOf(after, save, id).length, { slot } = save.market; save.living.airlines[id].cash = -1e9;
  const poorer = advance(save, on(10), after), mine = poorer.living.airlines[id], told = (s, kind) => s.living.moves.filter((m) => m.airline === id && m.kind === kind && m.day >= living.day); assert.equal(mine.poor, 1); assert.equal(told(poorer, 'trouble').length, 1); assert.equal(told(poorer, 'retired').filter((m) => m.because.id === 'cannot-pay').length, givesBack); assert.ok(had > 0 && slot >= 0);
  const last = sent(poorer); last.living.airlines[id].poor = brokeWeeks - 1; const left = last.living.airlines[id].planes.map((p) => p.registration), closed = advance(last, on(11), after), [gone] = closed.living.gone.filter((x) => x.id === id);
  assert.ok(!airlinesNow(after, closed).includes(id)); assert.equal(gone.because.id, 'cannot-pay'); assert.equal(told(closed, 'closed').length, 1); assert.ok([...skiesOf(after, closed).on.values()].every((here) => !here.has(id))); assert.ok(tableOf(after, closed).some((x) => x.airline === id), 'it flew last week, so it is in that table for the last time'); assert.ok(!tableOf(after, advance(closed, on(12), after)).some((x) => x.airline === id));
  const put = listed(after, closed).filter((x) => x.because?.id === 'closed'); assert.ok(put.length); for (const x of put) { assert.ok(left.includes(x.registration)); assert.equal(x.because.facts.airline, id); } assert.ok(isUsableSave(sent(closed), closed.version, after));
  // New owners start it again from nothing.
  const again = sent(closed); again.living.gone.find((x) => x.id === id).back = closed.living.day + 1; const back = advance(again, on(11) + 2 * DAY, after); assert.ok(airlinesNow(after, back).includes(id)); assert.equal(back.living.airlines[id].since, closed.living.day + 1); assert.ok(back.living.airlines[id].planes.length <= 1); assert.ok(!back.living.gone.some((x) => x.id === id)); assert.deepEqual(told(back, 'started').at(-1).because, { id: 'new-owners', facts: { since: closed.living.gone.find((x) => x.id === id).day } });
});
test('a bad boss comes now and then, never to a new airline, and leaves again', () => {
  const { bossDays, bossShare, safeDays } = after.living.trouble, turns = 40, days = ids.flatMap((id) => Array.from({ length: turns }, (_, n) => ({ id, day: living.began + safeDays + n * bossDays }))), share = days.filter(({ id, day }) => badBoss(after, later, id, day)).length / days.length; assert.ok(share > bossShare / 2 && share < bossShare * 2, String(share));
  assert.ok(ids.every((id) => !badBoss(after, later, id, later.living.airlines[id].since + safeDays - 1)));
});
test('everyone from one country shares its limits to another, and nobody flies over them', () => {
  const skies = skiesOf(after, later), limits = new Map(); for (const [n, here] of skies.on) for (const row of here.values()) { const r = routesOf(after).routes[n], limit = limitedOn(after, aboutAirline(after, row.id), r); if (limit) limits.set(limit.group, { limit, used: (limits.get(limit.group)?.used ?? 0) + [...row.kinds.values()].reduce((sum, k) => sum + usedBy(limit, k.kind.craft, k.flights / 2), 0) }); }
  for (const [group, { limit, used }] of limits) { assert.ok(used <= limit.left + limit.over, group); assert.ok(Math.abs(used - skies.used.get(group)) < 1e-6, group); }
  // All of a limit is free on the first day. What others take, the player can't have, and what the player takes, they can't.
  const [a, b] = ['MEL', 'NAN'].map((x) => airportOf(world, x)), limit = limitFor(world, 'AU', a, b), whole = limit.left + world.livingRoutes.flown[limit.group]; assert.equal(limitNow(after, first, limit).left, whole); assert.equal(limitNow(world, { timetables: [] }, limit), limit);
  const busy = sent(later); skiesOf(after, busy).used.set(limit.group, 1000); assert.equal(limitNow(after, busy, limit).left, whole - 1000); assert.equal(limitRoom(after, busy, limitedOn(after, { nations: new Set(['AU']) }, routeCalled(after, 'MEL-NAN'))), whole + limit.over - 1000);
});
test('slots after the reset are what the others really use, and today they are what they always were', () => {
  const day = 0, boxes = [...Array(boxesADay(world)).keys()]; for (const { iata } of world.slots.airports) {
    const taken = slotsTaken(after, later, iata), moves = skiesOf(after, later).moves.get(iata); assert.equal(taken.reduce((n, x) => n + x, 0), moves?.all ?? 0, iata); assert.ok((moves?.all ?? 0) <= boxes.reduce((n, b) => n + boxRoom(world, iata, b), 0));
    for (const b of boxes) { assert.ok(taken[b] <= boxRoom(world, iata, b), iata); assert.equal(slotsLeft(after, [], iata, day, b, later), boxRoom(world, iata, b) - taken[b]); assert.equal(slotsLeft(after, [], iata, day, b, first), boxRoom(world, iata, b)); assert.equal(slotsLeft(world, [], iata, day, b, { timetables: [] }), slotsLeft(world, [], iata, day, b)); assert.equal(slotPrice(world, iata, day, b, { timetables: [] }), slotPrice(world, iata, day, b)); }
  }
});
test('an airline pays for its slots as the player does, and gets back as much for one it gives up', () => {
  const save = sent(later), [id, iata, slot] = ids.flatMap((x) => Object.entries(save.living.airlines[x].slots ?? {}).map(([at, s]) => [x, at, s]))[0], mine = save.living.airlines[id], { cash } = mine, moves = skiesOf(after, save).moves.get(iata), had = moves.by.get(id); assert.equal(slot.n, had - world.slots.newAirline.freeADay);
  moves.by.set(id, had + 2); moves.all += 2; const each = slotCost(after, save, iata); settleSlots(after, save, id); assert.equal(mine.cash, cash - 2 * WEEK.length * each); assert.equal(mine.slots[iata].paid, slot.paid + 2 * WEEK.length * each);
  const { paid } = mine.slots[iata], held = mine.cash; moves.by.set(id, 0); settleSlots(after, save, id); assert.equal(mine.cash, held + Math.round(paid * world.slots.refund.share)); assert.equal(mine.slots[iata], undefined);
});
test('every gate that can be rented is free on the first day, and the airlines rent one where their own flights fill it', () => {
  for (const { iata } of world.gates.airports) for (const g of gatesAt(world, iata)) { const today = holderOf(world, iata, g, { timetables: [] }); assert.equal(today, holderOf(world, iata, g)); assert.equal(holderOf(after, iata, g, first), today && 'offered'); }
  assert.ok(Object.values(later.gates.moved).some((who) => ids.includes(who))); const save = { ...sent(later), gates: { ...sent(first).gates, moved: {} } }, id = ids.find((x) => x === 'longreach') ?? ids[0], home = 'MEL', plane = planesOf(after, save, id).find((p) => p.trips.length), trips = [{ to: 'SYD', perDay: 6 }]; for (const p of planesOf(after, save, id)) p.trips = []; Object.assign(plane, { base: home, trips }); save.living.airlines[id].routes[routeId(home, 'SYD')] = { fare: 100, since: 0, number: 1, filled: 90 };
  const none = gatesWeek(after, save, living.day), mine = () => Object.entries(save.gates.moved).filter(([key, who]) => who === id); assert.equal(none.get(id), 0); assert.equal(mine().length, 1); const [[key]] = mine(), [at] = key.split(' '), gate = gatesAt(world, at).find((g) => `${at} ${g.id}` === key); assert.ok([home, 'SYD'].includes(at)); assert.equal(holderOf(after, at, gate, save), id);
  const net = gatesWeek(after, save, living.day).get(id); assert.ok(net > 0); assert.equal(mine().length, 2, 'one more a week, at the other end'); plane.trips = []; assert.ok(gatesWeek(after, save, living.day).get(id) <= -rentOf(world, gate)); assert.equal(mine().length, 0);
});
test('an order for new aircraft is told once, with how many and when the first one comes', () => {
  const { moves, day } = later.living, orders = moves.filter((m) => m.kind === 'ordered'); assert.ok(orders.length); const coming = later.market.makers.filter((m) => m.dueDay > day);
  assert.equal(new Set(orders.map((m) => `${m.airline} ${m.day} ${m.type}`)).size, orders.length); for (const m of orders) { assert.ok(m.aircraft >= 1); assert.ok(m.arrives >= m.day); if (m.arrives > day) assert.ok(coming.some((x) => x.airline === m.airline && x.type === m.type && x.dueDay === m.arrives)); }
  assert.ok(movesOn(after, later).every((m) => m.kind !== 'ordered'));
});

test('an old aircraft gets its new paint in steps and never goes back one, and a new one comes in the full design', () => {
  const order = ['sticker', 'tail', 'full'], { day } = later.living, before = JSON.stringify(later); let old = 0;
  for (const id of airlinesNow(after, later)) {
    const planes = planesOf(after, later, id), on = (d) => paintsOf(after, later, id, d), now = on(day); assert.deepEqual([...now.keys()], planes.map((p) => p.registration));
    for (const p of planes) { const { step, was } = now.get(p.registration); assert.equal(was, p.livery); if (p.built > START && !p.past.length) { assert.equal(step, 'full'); continue; } old += 1; assert.equal(on(p.readyAt).get(p.registration).step, 'sticker'); let last = 0; for (let d = p.readyAt; d < day + 400; d += 10) { const at = order.indexOf(on(d).get(p.registration).step); assert.ok(at >= last); last = at; } assert.equal(last, 2); }
    // Giving one back never sets another back.
    if (planes.length > 1) { const save = structuredClone(later); save.living.airlines[id].planes.shift(); for (const [reg, { step }] of paintsOf(after, save, id, day)) assert.ok(order.indexOf(step) >= order.indexOf(now.get(reg).step)); }
  }
  assert.ok(old > 20); assert.equal(JSON.stringify(later), before); const [id] = airlinesNow(after, later).filter((x) => planesOf(after, later, x).length); assert.ok(planesAt(after, later, id, later.advancedTo).every((p) => order.includes(p.paint.step)));
});

test('only the airlines on the list are in the new world, and one let in later joins it', () => {
  const near = first.living.airlines, some = [...Object.keys(near).slice(0, 3), ...ids.filter((id) => !near[id]).slice(0, 2)], withThese = (who, on = true) => onlyThoseIn({ ...world, living: { ...world.living, on, who } }), few = withThese(some);
  assert.equal(withThese(some, false).airlines, world.airlines); assert.equal(withThese(null).airlines, world.airlines); assert.deepEqual(new Set(airlinesIn(few).map((x) => x.id)), new Set(some));
  for (const a of few.alliances.alliances) { assert.ok(a.members.length > 1); assert.ok(a.members.every((id) => some.includes(id))); }
  assert.ok(few.maintenance.airlineHangars.every((x) => some.includes(x.airline))); assert.ok(shopsOf(few).length >= world.maintenance.workshops.length);
  const start = begin(few); assert.equal(airlinesNow(few, start).length, 3); const save = advance(start, on(5), few); assert.deepEqual(new Set(airlinesNow(few, save)), new Set(some)); assert.ok(tableOf(few, save).every((x) => x.airline === YOU || some.includes(x.airline)));
  const added = Object.keys(near)[3], more = withThese([...some, added]), next = advance(save, save.advancedTo + 7 * DAY, more); assert.ok(airlinesNow(more, next).includes(added)); assert.ok(next.living.airlines[added].since > save.living.day);
});

test('freight is shared with whoever flies there now, and only the people who are back send any', () => {
  const [route] = [...skiesOf(after, later).on.keys()].map((n) => routesOf(after).routes[n]), [a, b] = route.ends, usual = wantedAWeek(world, a, b), now = wantedAWeek(after, a, b, later); assert.ok(Math.abs(now.kg / usual.kg - backOn(after, later.living, route)) < 1e-9); assert.equal(now.theirs, othersOn(after, later, route, YOU, living.day).flights / 2); for (const key of ['kg', 'theirs', 'peopleAWeek', 'rivalFlightsAWeek']) assert.equal(wantedAWeek(world, a, b, { timetables: [] })[key], usual[key]);
});
test('another airline of the player starts in the same world, without what is only the first one\'s', () => {
  const parent = sent(later), [gate] = gatesAt(world, 'MEL').filter((g) => holderOf(after, 'MEL', g, parent) === 'offered'); parent.gates.moved[`MEL ${gate.id}`] = YOU; parent.market.offers = [{ listing: parent.market.list[0].id, kind: 'lease', amount: 1 }];
  const note = { n: 1, amount: 2e7, found: { at: later.advancedTo, name: 'Second Air', iata: 'Z9', icao: 'SEC', home: 'BNE', colour: '#07402f' } }, second = bringForward(newSister(after, parent, note, later.version), after); assert.ok(isUsableSave(sent(second), later.version, after));
  assert.deepEqual(second.living.airlines, parent.living.airlines); assert.equal(second.living.day, parent.living.day); assert.ok(second.living.table.every((week) => week.places.every((x) => x.airline !== YOU))); assert.equal(second.gates.moved[`MEL ${gate.id}`], undefined); assert.deepEqual(second.market.offers, []);
  assert.equal(second.market.list.filter((x) => x.held?.airline === YOU).length, world.market.held.count); assert.notEqual(second.living, parent.living); const week = advance(second, second.advancedTo + WEEK.length * DAY, after); assert.equal(week.living.day, second.living.day + WEEK.length); assert.equal(newSister(world, begin(world), note, later.version).living, undefined);
});
test('on Monday the player hears who joined and who left their routes for good that week', () => {
  const save = sent(later), { day } = save.living, monday = [...Array(WEEK.length).keys()].map((n) => day + 1 + n).find(isMonday), [row] = [...skiesOf(after, save).on.entries()], [n, here] = row, { id } = routesOf(after).routes[n], [airline] = here.keys(), gone = ids.find((x) => !here.has(x)), heard = [];
  save.routes = [{ id }]; const move = (more) => ({ day: monday - 1, route: id, ...more }); save.living.moves = [move({ airline, kind: 'opened' }), move({ airline: gone, kind: 'opened' }), move({ airline: gone, kind: 'left' }), move({ airline, kind: 'left', day: monday - WEEK.length - 1 })];
  const tell = (at) => { heard.length = 0; rivals.daily(after, save, at, { tell: (kind, x) => heard.push([kind, x.airline]), resell: assert.fail }); return heard; }, noon = (d) => d * DAY + DAY / 6;
  assert.deepEqual(tell(noon(monday)), [['joined', airline], ['left', gone]]); assert.deepEqual(tell(noon(monday + 1)), []);
});
test('the airlines are saved in far fewer letters, and come back the same', () => { assert.deepEqual(unpack(pack(later, 1)).living, sent(living)); assert.ok(pack({ living }, 1).length < JSON.stringify({ living }).length * 0.6); });

test('few people being back after the reset does not take first aircraft suggestions away', () => {
  const far = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'DRW', colour: '#07402f' }, START, after), after);
  assert.ok(usedOn(after, far, START).slice(0, 6).some((x) => bestWeek(after, far, x, START)));
});

test('a route says how far it has come back, and one flown before the start was raised never has fewer people than one nobody flew', () => {
  const save = sent(later), id = 'MEL-PER', x = comingBack(after, save, id), { startPeople, startPower, outOf } = after.living.people;
  assert.ok(x.now < x.all); assert.ok(x.now >= Math.min(x.all, x.all * (startPeople / x.all) ** startPower) - 1); assert.equal(Math.round(x.now), Math.round(marketToday(after, save, 'MEL', 'PER').peopleAWeek));
  save.living.awake[id] = 1; assert.equal(comingBack(after, save, id).now >= x.all * (startPeople / x.all) ** startPower - 1, true);
  save.living.awake[id] = outOf; assert.equal(comingBack(after, save, id), null); assert.equal(comingBack(after, { ...save, living: undefined }, id), null);
});

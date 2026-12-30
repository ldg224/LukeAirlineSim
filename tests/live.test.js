// The engine: the same result however it is played, money that adds up, aircraft that are where they should be, and how often flights are late.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { world } from './load.js';
import { airline, faresFor, start, week } from './made-up.js';
import { bringForward, isUsableSave } from '../sim/airline.js';
import { craftOf, typeFacts } from '../sim/fleet.js';
import { emptyKm } from '../sim/payload.js';
import { plannerFor, closedFor } from '../sim/timetable.js';
import { advance, emptyWay, startOf, startWeek, planFor, fareOn, bookedBy, lateBecause } from '../sim/live.js';
import { airportOf, routeId } from '../sim/demand.js';
import { airportWeekly } from '../sim/costs.js';
import { chanceWith, delayOf, delayWith, usualChance } from '../sim/on-time.js';
import { chance } from '../sim/chance.js';
import { MINUTE, HOUR, DAY } from '../sim/clock.js';

const add = (list, value) => list.reduce((total, x) => total + value(x), 0), reload = (save) => JSON.parse(JSON.stringify(save)), rentEvery = world.leases.rentEveryDays * DAY;
const freeze = (x) => { if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.freeze(x); Object.values(x).forEach(freeze); } return x; };
// Luck for the tests themselves, the same on every run, so a failure can be repeated.
const luck = (name) => { let i = 0; return () => chance(`${name}/${i++}`, world.chance); };

// Three aircraft over 45 days, which is long enough for old flights to be tidied away. The player changes fares, times and routes, and stops an aircraft.
const DAYS = 45;
const changes = [
  { day: 0, do: (s, now) => start(s, week(s, 1, 'MEL', 'HBA', now, { trips: 3 }), now) },
  { day: 1.31, do: (s, now) => start(s, week(s, 2, 'SYD', 'BNK', now, { spare: 20 }), now) },
  { day: 2.6, do: (s, now) => start(s, week(s, 3, 'CHC', 'WLG', now), now) },
  // A new fare, in the middle of a day with flights already booked.
  { day: 9.4777, do: (s, now) => start(s, { aircraft: 1, legs: s.timetables.find((t) => t.aircraft === 1).legs, fares: faresFor(s, s.timetables.find((t) => t.aircraft === 1).legs, 1.35, now) }, now) },
  // New times on the same route, then a second aircraft beside the first, then a different route.
  { day: 14.2, do: (s, now) => start(s, week(s, 1, 'MEL', 'HBA', now, { trips: 2, spare: 45 }), now) },
  { day: 20.05, do: (s, now) => start(s, week(s, 2, 'HBA', 'MEL', now, { trips: 2, times: 0.9 }), now) },
  { day: 29.9, do: (s, now) => start(s, week(s, 1, 'BNE', 'SYD', now), now) },
  { day: 36.5, do: (s, now) => start(s, { aircraft: 3, legs: [], fares: {} }, now) },
];
// Plays it through. stops says how far to go each time, and every few stops the game is saved, closed and opened again. Without it, each stretch is one jump.
function play(from, stops, reloadEvery = 1) {
  let save = airline('MEL', ['a220-asp', 'saab340-wga', 'atr72-chc'], from); const flights = new Map(), paid = new Map(), bills = new Map(); let count = 0;
  const look = () => {
    for (const f of save.flights) flights.set(f.id, f);
    for (const x of save.ledger) if (x.flight && x.kind !== 'bill') paid.set(x.flight, [...new Set([...(paid.get(x.flight) ?? []), `${x.at} ${x.amount}`])]); else if (x.kind === 'bill') bills.set(`${x.bill} ${x.aircraft ?? x.airport ?? x.flight} ${x.at}`, x);
    const ids = save.ledger.filter((x) => x.flight).map((x) => x.flight); assert.equal(new Set(ids).size, ids.length, 'no flight is paid twice');
    assert.equal(add(save.ledger, (x) => x.amount), save.cash, 'the ledger adds up to the cash');
  };
  const go = (until) => { while (save.advancedTo < until) { save = advance(save, stops ? Math.min(until, save.advancedTo + stops()) : until, world); if (count++ % reloadEvery) continue; if (stops) save = reload(save); look(); } look(); };
  for (const change of changes) { const now = from + Math.round(change.day * DAY); go(now); save = change.do(save, now); look(); }
  go(from + DAYS * DAY);
  return { save: reload(save), flights: [...flights.values()].sort((a, b) => a.leavesAt - b.leavesAt), paid, bills };
}
// Clocks go back in April and forward in October in Sydney, Melbourne and Hobart, but not in Brisbane. New Zealand changes a week before in spring.
const seasons = [['April', Date.UTC(2027, 2, 12, 3)], ['October', Date.UTC(2027, 8, 9, 21)]], played = new Map();
const hourly = (name, from) => { if (!played.has(name)) played.set(name, play(from, () => HOUR, 12)); return played.get(name); };

for (const [name, from] of seasons) test(`live or a month later, the save is the same: ${name}`, () => {
  const once = play(from), random = luck(name), live = hourly(name, from);
  assert.ok(once.save.days.length && once.save.flights.length, 'old flights were tidied away and newer ones kept');
  assert.ok(once.save.advancedTo - from > world.flying.keepDays * DAY && live.flights.filter((f) => f.landed).length > 300);
  assert.deepEqual(live.save, once.save, 'every hour');
  // Mostly short stops, sometimes days apart, and never on a round time.
  assert.deepEqual(play(from, () => 1 + Math.floor(random() ** 3 * 4 * DAY)).save, once.save, 'at random moments');
});
test('nothing is ever changed in the save that was given', () => {
  const now = seasons[0][1]; let save = freeze(airline('MEL', ['a220-asp', 'saab340-wga'], now));
  save = freeze(start(save, freeze(week(save, 1, 'MEL', 'HBA', now)), now)); save = freeze(advance(save, now + 12 * DAY, world));
  save = freeze(start(save, freeze(week(save, 2, 'HBA', 'MEL', save.advancedTo)), save.advancedTo)); save = freeze(advance(save, now + 50 * DAY, world));
  assert.ok(save.days.length); assert.equal(advance(save, save.advancedTo, world), save); assert.equal(advance(save, save.advancedTo - DAY, world), save, 'a clock that goes back changes nothing');
});

for (const [name, from] of seasons) test(`every flight is paid once and bills come weekly: ${name}`, () => {
  const { save, flights, paid, bills } = hourly(name, from), landed = flights.filter((f) => f.landed), rows = [...bills.values()];
  assert.equal(paid.size, landed.length); for (const f of landed) assert.deepEqual(paid.get(f.id), [`${f.landsAt} ${f.profit}`]);
  assert.equal(add(save.ledger.filter((x) => x.kind === 'flight'), (x) => x.amount), add(landed, (f) => f.profit), 'nothing is lost when old flights are tidied away');
  const kept = save.flights.filter((f) => f.landed), sums = { flights: () => 1, seats: (f) => f.seats, sold: (f) => f.sold, sales: (f) => f.sales, profit: (f) => f.profit, late: (f) => Number(f.lateMinutes >= world.flying.lateAfterMinutes) };
  for (const [name, value] of Object.entries(sums)) assert.equal(add(save.days, (d) => d[name]) + add(kept, value), add(landed, value), `${name} of old flights are kept`);
  assert.equal(save.cash, 1e8 - add(save.fleet, (a) => a.deposit) + add(landed, (f) => f.profit) + add(rows, (x) => x.amount));
  const weekly = (first) => { const list = []; for (let at = first + rentEvery; at <= save.advancedTo; at += rentEvery) list.push(at); return list; };
  for (const a of save.fleet) {
    const first = flights.find((f) => f.aircraft === a.id && f.left).leavesAt, mine = rows.filter((x) => x.aircraft === a.id && x.bill === 'leases');
    assert.equal(a.firstFlightAt, first); assert.deepEqual(mine.map((x) => x.at), weekly(first), 'rent goes on when the aircraft stops flying'); assert.ok(mine.every((x) => x.amount === -a.weekly));
  }
  for (const place of save.stations) {
    const here = flights.filter((f) => f.left && f.seats && (f.from === place.iata || f.to === place.iata)), first = here[0].leavesAt, mine = rows.filter((x) => x.airport === place.iata);
    assert.deepEqual(mine.map((x) => x.at), weekly(first).filter((at) => here.some((f) => f.leavesAt <= at && f.leavesAt > at - rentEvery)), `${place.iata} is paid for in weeks it is used`);
    assert.ok(mine.every((x) => x.amount === -airportWeekly(world, airportOf(world, place.iata))));
  }
});
for (const [name, from] of seasons) test(`aircraft leave from where they are, when they are ready and the airports are open: ${name}`, () => {
  const { save, flights } = hourly(name, from);
  for (const a of save.fleet) {
    const plan = planFor(world, a), offer = world.leases.offers.find((o) => o.id === a.offer); let at = offer.at, before = null;
    for (const f of flights.filter((x) => x.aircraft === a.id && x.left)) {
      const { abroad } = plan.trip(f.from, f.to); assert.equal(f.from, at, f.id);
      if (before) assert.ok(f.leavesAt >= before.landsAt + plan.ground(before, f).minutes * MINUTE, `${f.id} leaves before it is ready`);
      assert.equal(closedFor(world, f.from, f.leavesAt, { landing: false, abroad }), null, `${f.id} takes off while ${f.from} is closed`); assert.equal(closedFor(world, f.to, f.landsAt, { landing: true, abroad }), null, `${f.id} lands while ${f.to} is closed`);
      assert.ok(f.leavesAt >= f.plannedLeavesAt && f.sold >= 0 && f.sold <= f.seats, f.id); at = f.to; before = f;
    }
    assert.equal(a.at, before.landed ? before.to : before.from);
  }
});
for (const [name, from] of seasons) test(`flights keep to the clock on the wall when it changes: ${name}`, () => {
  const read = (zoneName, options) => { const f = new Intl.DateTimeFormat('en-GB', { timeZone: zoneName, ...options }); return (ms) => f.format(ms); }, { zone } = airportOf(world, 'MEL');
  const time = read(zone, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), clock = read(zone, { timeZoneName: 'longOffset' }), save = airline('MEL', ['a220-asp'], from);
  const first = advance(start(save, week(save, 1, 'MEL', 'HBA', from), from), from + 30 * DAY, world).flights.filter((f) => f.number === world.flying.firstNumber);
  assert.ok(first.length > 25 && new Set(first.map((f) => clock(f.plannedLeavesAt).split('GMT')[1])).size === 2, 'the clocks changed');
  for (const f of first) assert.equal(time(f.plannedLeavesAt), world.flying.fill.from, f.id);
});
test('people who have booked keep their seat and price when things change', () => {
  let save = airline('MEL', ['a220-asp'], seasons[0][1]); const now = seasons[0][1] + 9 * DAY; save = advance(start(save, week(save, 1, 'MEL', 'HBA', seasons[0][1]), seasons[0][1]), now, world);
  const before = new Map(save.flights.filter((f) => !f.left && f.seats).map((f) => [f.id, bookedBy(world, f, now)])), after = start(save, week(save, 1, 'MEL', 'HBA', now, { times: 1.6 }), now);
  let checked = 0; for (const f of after.flights) if (!f.left && before.has(f.id)) { checked++; assert.deepEqual(bookedBy(world, f, now), before.get(f.id)); }
  assert.ok(checked > 30 && [...before.values()].some((x) => x.sold > 50));
});

// Airlines for a year each, side by side on their own threads.
async function years(list) {
  const waiting = list.map((data, i) => ({ data, i })), done = [], fly = (workerData) => new Promise((ok, failed) => { const one = new Worker(new URL('./late-year.js', import.meta.url), { workerData }); one.once('message', ok); one.once('error', failed); one.once('exit', (code) => { if (code) failed(new Error(`a year stopped with ${code}`)); }); });
  await Promise.all(Array.from({ length: Math.max(1, Math.min(list.length, availableParallelism() - 1)) }, async () => { while (waiting.length) { const { data, i } = waiting.shift(); done[i] = await fly(data); } })); return done;
}
test('flights are late as often as the published figure, and spare time helps', async () => {
  // Six airlines for a year each, side by side, and each flies the same route with three aircraft: one for each spare time.
  const { spareMinutesBetweenFlights: usual, flightsADay } = world.lateness.tunedFor, now = Date.UTC(2027, 0, 4), names = ['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6'], spares = [0, usual, 45];
  const flown = await years(names.map((iata) => ({ iata, now, trips: flightsADay / 2, spares })));
  // Nearly every flight of the year is counted: a few are called off, or are at an airport that is shut.
  const share = (spare) => { const years = flown.map((sums) => sums.find((x) => x.spare === spare)), all = add(years, (x) => x.all); assert.equal(years.length, names.length); assert.ok(all > names.length * 365 * flightsADay * 0.97, `${all} flights with ${spare} minutes`); return (add(years, (x) => x.late) / all) * 100; };
  const [none, some, lots] = [share(0), share(usual), share(45)];
  assert.ok(Math.abs(some - world.lateness.targetLatePercent) < 1.5, `${some.toFixed(1)}% late, wanted ${world.lateness.targetLatePercent}%`);
  assert.ok(none > some + 10 && some > lots + 2, `late with no spare time ${none.toFixed(1)}%, ${usual} minutes ${some.toFixed(1)}%, 45 minutes ${lots.toFixed(1)}%`);
});

test('an airline run well is late far less often than an ordinary one, and a careless one more', async () => {
  const { limits } = world.lateness.run, now = Date.UTC(2027, 0, 4), names = ['Q1', 'Q2', 'Q3'], runs = { good: { pay: 1.2, years: 0, own: true, care: 'best' }, careless: { pay: 0.8, years: 30, own: false, care: 'basic' } }, list = Object.values(runs).flatMap((run) => names.map((iata) => ({ iata, now, trips: 3, spares: [45], run }))), flown = await years(list);
  const share = (from, key) => { const some = flown.slice(from, from + names.length).flat(); return add(some, (x) => x[key]) / add(some, (x) => x.all); }, [good, careless] = [0, names.length].map((from) => ({ own: share(from, 'own'), late: share(from, 'late') })), said = JSON.stringify({ good, careless });
  assert.ok(good.own > limits.least - 0.01 && good.own < 0.08, said); assert.ok(careless.own > 0.21 && careless.own < limits.most + 0.015, said); assert.ok(good.late < 0.1 && careless.late > 0.21, said);
});
test('a flight keeps the delay it had, whatever changes later, and one from before that was kept still says why', () => {
  const now = seasons[0][1]; let save = airline('MEL', ['a220-asp'], now); save = advance(start(save, week(save, 1, 'MEL', 'HBA', now, { trips: 3, spare: 45 }), now), now + 20 * DAY, world);
  const late = save.flights.filter((f) => f.landed && f.lateMinutes && f.own === f.lateMinutes); assert.ok(late.length); assert.ok(save.flights.filter((f) => f.known).every((f) => Number.isInteger(f.own)));
  const after = reload(save); after.personnel.mood = { pilots: 0, crew: 0, ground: 0, office: 0 }; after.personnel.people.forEach((p) => { p.mood = 0; }); after.personnel.crew = 0; for (const f of late) assert.equal(lateBecause(world, after, f).kind, 'own', f.id);
  // Before it was kept every flight had the usual chance, so that is what is worked out again.
  const old = reload(save), rolled = old.flights.filter((f) => f.known).map((f) => { delete f.own; return delayOf(world, old, f); }); assert.ok(rolled.every((n) => n >= 0)); assert.ok(isUsableSave(old, 1, world)); const f = old.flights.find((x) => x.known); f.own = 'soon'; assert.ok(!isUsableSave(old, 1, world));
  assert.equal(delayOf(world, old, { id: f.id }), delayWith(world, old, f, usualChance(world)));
});
test('what an airline does well makes the same flight no later, and the shares always add up', () => {
  const save = { seed: 'luck' }, { least, most } = world.lateness.run.limits, usual = usualChance(world); assert.equal(chanceWith(world, 0), usual); assert.equal(chanceWith(world, -100), least); assert.equal(chanceWith(world, 100), most);
  const counts = { [least]: 0, [usual]: 0, [most]: 0 }, many = 20000; for (let i = 0; i < many; i++) { const f = { id: `f${i}` }, got = [least, usual, most].map((c) => { const n = delayWith(world, save, f, c); counts[c] += Number(n >= world.lateness.lateAfterMinutes); return n >= world.lateness.lateAfterMinutes; }); assert.ok(got[0] <= got[1] && got[1] <= got[2]); }
  for (const [c, n] of Object.entries(counts)) assert.ok(Math.abs(n / many - c) < 0.01, `${c}: ${n / many}`);
});
test('a late flight says why: a delay of its own, or the flight before it', () => {
  const seen = {}; for (const [name, from] of seasons) { const { save } = hourly(name, from), first = Math.min(...save.flights.map((x) => x.plannedLeavesAt)) + 2 * DAY;
    for (const f of save.flights.filter((x) => x.known && x.plannedLeavesAt > first)) { const x = lateBecause(world, save, f); if (!f.lateMinutes) { assert.equal(x, null); continue; } assert.ok(x, f.id); seen[x.kind] = (seen[x.kind] ?? 0) + 1; if (x.kind === 'inbound') { assert.equal(x.before.to, f.from); assert.ok(x.before.landsAt > x.before.plannedLandsAt); } } }
  assert.ok(seen.own > 0 && seen.inbound > 0, JSON.stringify(seen));
});
test('airlines saved by every earlier version still open, and can fly', () => {
  const now = seasons[0][1], full = airline('MEL', ['a220-asp'], now), first = ['version', 'foundedAt', 'lastOpenedAt', 'airline', 'cash', 'currency', 'nextCabinId', 'cabins'];
  for (const [kept, fleet] of [[first, false], [[...first, 'nextAircraftId', 'fleet'], true], [[...first, 'nextAircraftId', 'fleet', 'flights', 'ledger'], true]]) {
    const old = reload(Object.fromEntries(kept.map((k) => [k, full[k]]))); assert.ok(isUsableSave(old, 1, world));
    const save = bringForward(old, world); assert.equal(save.seed, full.seed, 'the same luck as if it had always been there'); assert.ok(isUsableSave(reload(save), 1, world));
    const later = advance(save, now + 60 * DAY, world); assert.equal(later.cash, full.cash); if (!fleet) { assert.deepEqual(later.fleet, []); continue; }
    const flown = advance(start(later, week(later, 1, 'MEL', 'HBA', later.advancedTo), later.advancedTo), later.advancedTo + 40 * DAY, world);
    assert.ok(flown.milestones.landed && flown.days.length); assert.equal(add(flown.ledger, (x) => x.amount), flown.cash); assert.ok(isUsableSave(reload(flown), 1, world), 'and opens again after flying');
  }
});

test('a change made while the clock is behind loses no flights', () => {
  const from = seasons[0][1]; let save = airline('MEL', ['a220-asp'], from); save = advance(start(save, week(save, 1, 'MEL', 'HBA', from), from), from + 5 * DAY, world);
  const now = save.advancedTo - 7 * HOUR, changed = advance(start(save, week(save, 1, 'MEL', 'HBA', now, { trips: 3 }), now), from + 25 * DAY, world), flown = changed.flights.filter((f) => f.left).sort((a, b) => a.leavesAt - b.leavesAt);
  flown.slice(1).forEach((f, i) => assert.equal(f.from, flown[i].to, `${f.id} leaves from where ${flown[i].id} landed`));
});
test('a route opened from its other end keeps each fare with its own direction', () => {
  const now = seasons[0][1]; let save = airline('MEL', ['a220-asp', 'a321neo-sin'], now); const one = week(save, 1, 'MEL', 'BNE', now), id = routeId('MEL', 'BNE');
  one.fares[id] = { ends: ['MEL', 'BNE'], fares: [200, 100] }; save = start(save, one, now);
  const two = week(save, 2, 'BNE', 'MEL', now); two.fares[id] = { ends: ['BNE', 'MEL'], fares: [111, 222] }; save = start(save, two, now);
  const [route] = save.routes; assert.deepEqual([fareOn(route, 'BNE'), fareOn(route, 'MEL')], [111, 222]);
  for (const f of save.flights) if (f.seats && !f.left) assert.equal(f.fare, f.from === 'BNE' ? 111 : 222);
});
test('an aircraft too far from its week flies there empty, landing for fuel on the way', () => {
  const now = seasons[0][1], save = airline('SYD', ['a321neo-sin'], now), plan = plannerFor(world, craftOf(world, save.fleet[0])), { at } = save.fleet[0];
  assert.ok(plan.trip(at, 'HBA').km > plan.craft.rangeKm && plan.trip(at, 'SYD').km <= plan.craft.rangeKm);
  const { problem, start: first } = startWeek(save, week(save, 1, 'HBA', 'SYD', now), now, world);
  assert.equal(problem, undefined); assert.ok(['HBA', 'SYD'].includes(first.empty.to));
  const plane = save.fleet[0], way = emptyWay(world, save, plane, 'HBA'), codes = [at, ...way.stops, 'HBA']; assert.ok(way.stops.length); assert.deepEqual(way.legs.map((x) => [x.from, x.to]), codes.slice(1).map((iata, i) => [codes[i], iata]));
  way.legs.forEach((x, i) => { assert.ok(x.km <= plan.craft.rangeKm); assert.ok(!i || x.leavesAt > way.legs[i - 1].landsAt); }); assert.equal(way.cost, Math.round(add(way.legs, (x) => x.cost)));
  assert.equal(emptyWay(world, save, plane, at), null); assert.equal(emptyWay({ ...world, airports: world.airports.filter((a) => [at, 'HBA'].includes(a.iata)) }, save, plane, 'HBA'), null);
});
test('an empty aircraft goes as far as its full tanks take it, less a reserve, and never less far than with a full cabin', () => {
  for (const type of world.aircraftTypes.types) {
    const craft = { ...typeFacts(world, type.id) }, km = emptyKm(world, craft); assert.ok(km >= type.rangeKm, type.id); if (km > type.rangeKm) assert.ok(km * type.fuelKgPerKm < type.fuelKg, type.id);
  }
  // It crosses in one go what it couldn't with passengers, and still lands for fuel where even full tanks are too small.
  const now = seasons[0][1], save = airline('SYD', ['atr72-chc'], now), [plane] = save.fleet, { craft } = planFor(world, plane, save), far = world.airports.map((a) => [a.iata, planFor(world, plane, save).trip(plane.at, a.iata).km]), reach = emptyKm(world, craft); assert.ok(reach > craft.rangeKm);
  const ways = far.filter(([iata]) => iata !== plane.at).map(([iata, km]) => [km, emptyWay(world, save, plane, iata)]).filter(([, way]) => way); assert.ok(ways.some(([km]) => km > craft.rangeKm && km <= reach)); for (const [km, way] of ways) { assert.equal(way.stops.length === 0, km <= reach); way.legs.forEach((x) => assert.ok(x.km <= reach)); }
});
test('an aircraft sent through fuel stops ends up where its week starts, and is paid for once', () => {
  const now = seasons[0][1], save = airline('SYD', ['a321neo-sin'], now), { save: sent, start } = startWeek(save, week(save, 1, 'HBA', 'MEL', now), now, world), empty = sent.flights.filter((f) => !f.seats); assert.deepEqual(empty.map((f) => f.to), [...start.empty.stops, start.empty.to]);
  const after = advance(sent, start.at + DAY, world), mine = after.flights.filter((f) => f.aircraft === 1 && f.landed).sort((a, b) => a.leavesAt - b.leavesAt); assert.ok(mine.length > empty.length); mine.forEach((f, i) => assert.ok(!i || mine[i - 1].to === f.from, f.id));
  assert.deepEqual(advance(advance(sent, start.at - HOUR, world), start.at + DAY, world), after);
  // What was promised is what is paid, but for the price of fuel moving on the way.
  const steady = { ...world, flightCosts: { ...world.flightCosts, fuel: { ...world.flightCosts.fuel, waves: [] } } }, calm = startWeek(save, week(save, 1, 'HBA', 'MEL', now), now, steady), there = advance(calm.save, calm.start.at + DAY, steady).flights.filter((f) => f.landed && !f.seats);
  assert.equal(there.length, calm.start.empty.legs.length); assert.ok(Math.abs(add(there, (f) => -f.profit) - calm.start.empty.cost) <= there.length * 5, `${add(there, (f) => -f.profit)} paid, ${calm.start.empty.cost} promised`);
});
test('an empty flight to where the week starts needs no notice, only the turnaround from the flight before', () => {
  const now = seasons[0][1], save = airline('SYD', ['a321neo-sin'], now), { start: first } = startWeek(save, week(save, 1, 'HBA', 'SYD', now), now, world), [plane] = save.fleet;
  assert.equal(first.empty.leavesAt, emptyWay(world, save, plane, first.empty.to, { earliest: now }).leavesAt); assert.ok(first.empty.leavesAt < now + world.flying.noticeMinutes * MINUTE);
  const landed = { id: 'x', aircraft: 1, number: 1, from: 'SYD', to: plane.at, leavesAt: now - HOUR, plannedLeavesAt: now - HOUR, landsAt: now, plannedLandsAt: now, left: true, landed: true, seats: 0 };
  assert.ok(startOf(world, { ...save, flights: [landed] }, plane, week(save, 1, 'HBA', 'SYD', now).legs, now).empty.leavesAt > now);
});

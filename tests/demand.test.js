import test from 'node:test';
import assert from 'node:assert/strict';
import { world, json } from './load.js';
import { yearlyPassengers, marketFor, shareOut, airportOf, routeId } from '../sim/demand.js';
import { groundJobs } from '../sim/ground.js';
import { flightCosts, total } from '../sim/costs.js';
import { chance } from '../sim/chance.js';
import { WEEK } from '../sim/clock.js';
const at = (iata) => airportOf(world, iata), year = (a, b) => yearlyPassengers(world, at(a), at(b)), now = Date.UTC(2026, 11, 26);

// This one comes first on purpose: the lookup it needs once broke only when nothing had been looked up before.
test('a mining town has more passengers than its size suggests, whichever route is asked for first', () => {
  const calm = { ...world, demand: { ...world.demand, miningTimes: 1 } }, mines = world.airportTraffic.airports.filter((a) => a.mining).map((a) => a.iata);
  const pair = mines.flatMap((m) => world.airports.filter((a) => a.country === 'AU' && a.iata !== m).map((a) => [m, a.iata])).find(([a, b]) => year(a, b).source === 'estimate');
  assert.ok(Math.abs(year(...pair).people / yearlyPassengers(calm, ...pair.map(at)).people - world.demand.miningTimes) < 1e-9, pair.join());
});
test('published figures are used where there are any, and the answer is the same both ways', () => {
  const real = world.routes.routes.find((r) => routeId(...r.between) === 'MEL-SYD'); assert.equal(year('SYD', 'MEL').people, real.passengersAYear); assert.equal(year('SYD', 'MEL').source, 'official');
  for (const [a, b] of [['MEL', 'HBA'], ['BNE', 'NAN'], ['DBO', 'WGA'], ['CGK', 'DPS'], ['AKL', 'WLG']]) assert.equal(year(a, b).people, year(b, a).people, `${a} ${b}`);
});
test('every pair of airports has a sensible number of people and a fare', () => {
  const some = world.airports.filter((_, i) => i % 9 === 0);
  for (const a of some) for (const b of some) if (a !== b) { const m = marketFor(world, a, b); assert.ok(m.peopleAWeek >= 0 && m.peopleAWeek < 5e5 && m.fare(a, now) > 0 && Number.isFinite(m.rivalFlightsAWeek), `${a.iata} ${b.iata}`); }
});
test('lower fares, better times and more flights win passengers, and nobody sits on a full seat', () => {
  const m = marketFor(world, at('MEL'), at('HBA')), usual = m.fare(at('MEL'), now), f = (more) => ({ leaves: 8 * 60, lands: 9 * 60 + 15, fare: usual, seats: 137, hours: 1.25, ...more }), people = (...list) => shareOut(world, m, usual, 'Wed', list).want.reduce((n, x) => n + x, 0), roomy = { seats: 1e6 };
  assert.ok(people(f({ ...roomy, fare: usual * 0.8 })) > people(f(roomy))); assert.ok(people(f({ ...roomy, fare: usual * 1.2 })) < people(f(roomy))); assert.ok(people(f({ ...roomy, leaves: 3 * 60, lands: 4 * 60 })) < people(f(roomy)));
  assert.ok(people(f(roomy), f(roomy)) > people(f(roomy))); assert.ok(people(f({ seats: 10 })) <= 10); assert.deepEqual(shareOut(world, m, usual, 'Wed', []).want, []);
});
test('a full flight sends people to the airline\'s other flights before its rivals', () => {
  const m = marketFor(world, at('MEL'), at('SYD')), usual = m.fare(at('MEL'), now), f = (seats) => ({ leaves: 8 * 60, lands: 9 * 60 + 25, fare: usual, seats, hours: 1.4 });
  const alone = shareOut(world, m, usual, 'Fri', [f(1e6), f(1e6)]).want[1], [small, big] = shareOut(world, m, usual, 'Fri', [f(20), f(1e6)]).want; assert.equal(small, 20); assert.ok(big > alone);
});

const cases = json('tests/turnaround-cases.json');
test('turnarounds stay close to what makers and airlines publish', () => {
  const craft = (c) => ({ seats: c.in.passengers, aisles: c.in.aisles, passengerDoors: c.in.doors, holdDoors: c.in.holdDoors }), miss = [];
  for (const c of [...cases.maker, ...cases.airline]) { const { exact } = groundJobs(world.turnaround, craft(c), { ...c.in, abroad: Boolean(c.in.overseas) }), out = Math.abs(exact / c.published - 1); miss.push(out); assert.ok(out < 0.5, `${c.name}: ${exact.toFixed(0)} against ${c.published}`); }
  assert.ok(miss.reduce((n, x) => n + x, 0) / miss.length < 0.2, 'more than a fifth out on average');
});
test('the solid jobs in a turnaround follow each other and add up to the time', () => {
  for (const a of world.aircraftRunning.aircraft) {
    const offer = world.leases.offers.find((o) => o.id === a.id), { exact, jobs } = groundJobs(world.turnaround, { ...a, ...offer }, { hoursLanded: 1, hoursNext: 5, fuelKg: 9000, abroad: true }), main = jobs.filter((j) => j.main).sort((x, y) => x.from - y.from);
    assert.ok(Math.abs(main.reduce((n, j) => n + j.long, 0) - exact) < 1e-9, a.id); main.slice(1).forEach((j, i) => assert.ok(Math.abs(j.from - main[i].from - main[i].long) < 1e-9)); assert.ok(jobs.every((j) => j.from + j.long <= exact + 1e-9));
  }
});
test('a flight costs more when it is longer or fuller, and every part of the bill is a real amount', () => {
  const offer = world.leases.offers[0], craft = { ...world.aircraftRunning.aircraft.find((a) => a.id === offer.id), ...offer }, trip = { from: at('MEL'), to: at('SYD'), km: 706, abroad: false, hours: 1.4, leavesAt: now }, cost = (more, sold) => flightCosts(world, craft, { ...trip, ...more }, sold);
  assert.ok(Object.values(cost({}, 100)).every((x) => x > 0 && Number.isFinite(x))); assert.ok(total(cost({}, 100)) > total(cost({}, 0))); assert.ok(total(cost({ km: 2000, hours: 3 }, 100)) > total(cost({}, 100)));
});
test('luck is spread evenly and is the same every time it is asked', () => {
  const list = Array.from({ length: 4000 }, (_, i) => chance(`seed|${i}`, world.chance)), tenths = Array(10).fill(0); list.forEach((x) => { assert.ok(x >= 0 && x < 1); tenths[Math.floor(x * 10)]++; });
  assert.ok(tenths.every((n) => n > 300 && n < 500), tenths.join()); assert.equal(chance('seed|7', world.chance), list[7]);
});
test('routes flown without published figures carry the passengers their airports really have', () => {
  const total = (c) => world.airportTraffic.airports.find((x) => x.iata === c).passengersAYear;
  for (const [a, b] of world.flownToday.pairs) { const y = year(a, b); assert.ok(y.flown && y.people > 0 && Number.isFinite(y.people), `${a}-${b}`); assert.deepEqual(y, year(b, a)); }
  for (const [small, city] of [['ALH', 'PER'], ['PBO', 'PER'], ['LEA', 'PER']]) assert.ok(year(small, city).people > total(small) / 2 && year(small, city).people <= total(small), `${small}-${city}`);
  assert.ok(!year('PBO', 'SYD').flown, 'a pair nobody flies has no rivals');
});
test('inside other countries, no airport has more passengers than it really does, and the big ones have what they should', () => {
  const sums = new Map(), home = world.airportTraffic.country, listed = new Map(world.airportTrafficWorld.airports.map((x) => [x.iata, x])), abroad = world.airports.filter((a) => a.country !== home), served = new Set();
  abroad.forEach((a, i) => { for (const b of abroad.slice(i + 1)) if (a.country === b.country) { const y = yearlyPassengers(world, a, b); if (y.flown) for (const x of [a, b]) { sums.set(x.iata, (sums.get(x.iata) ?? 0) + y.people); served.add(x.iata); } } });
  for (const [iata, sum] of sums) { const t = listed.get(iata), most = t?.domesticAYear ?? t?.passengersAYear; if (most) assert.ok(sum <= most * 1.001, `${iata} ${Math.round(sum)} of ${most}`); }
  for (const iata of ['CGK', 'SUB', 'MNL', 'CEB', 'SGN', 'HAN', 'KUL', 'AKL', 'CHC', 'WLG']) assert.ok(sums.get(iata) > listed.get(iata).domesticAYear * 0.97, iata);
  for (const [a, b] of [['CGK', 'HLP'], ['BKK', 'DMK'], ['SIN', 'XSP']]) assert.deepEqual([year(a, b).people, year(a, b).flown], [0, false], `${a}-${b} is one city`);
  const paired = abroad.filter((a) => abroad.some((b) => a !== b && a.country === b.country)); assert.ok(served.size > paired.length * 0.9, 'almost every airport has a flight to somewhere in its country');
  assert.ok(year('GUM', 'ROP').flown && !year('GUM', 'PPG').flown, 'islands with a code of their own go by the formula alone');
});
test('the share-out abroad never touches Australia, published routes or flights between countries', () => {
  const plain = { ...world, demand: { ...world.demand, abroadInside: { ...world.demand.abroadInside, rounds: 0, tooCloseKm: 0 } } }, home = world.airportTraffic.country, some = world.airports.filter((_, i) => i % 5 === 0);
  for (const a of world.airports.filter((x) => x.country === home || x.size === 'large')) for (const b of some) if (a !== b && (a.country !== b.country || a.country === home || year(a.iata, b.iata).source === 'official')) assert.deepEqual(yearlyPassengers(world, a, b), yearlyPassengers(plain, a, b), `${a.iata}-${b.iata}`);
});
test('a trip with a change is worth less than a nonstop, even where nobody else flies, and other flights are untouched', () => {
  const m = { ...marketFor(world, at('MEL'), at('HBA')), rivalFlightsAWeek: 0 }, usual = m.fare(at('MEL'), now), f = (more) => ({ leaves: 8 * 60, lands: 12 * 60, fare: usual, seats: 1e6, hours: 1.25, ...more }), asked = (...list) => shareOut(world, m, usual, 'Wed', list).asked, sum = (list) => list.reduce((n, x) => n + x, 0);
  const direct = f(), change = f({ hours: 5, directHours: 1.25 }), [alone] = asked(direct), [slow] = asked(change), both = asked(direct, change);
  assert.ok(slow < alone / 2); assert.ok(both[0] > both[1] && both[0] < alone); assert.ok(Math.abs(sum(both) - alone) < 1e-6); assert.equal(asked(f({ hours: 9 }))[0], alone);
});

test('people who find the other airlines full come to this one, where it is known how many seats those have', () => {
  const m = marketFor(world, at('MEL'), at('HBA')), usual = m.fare(at('MEL'), now), mine = [{ leaves: 8 * 60, lands: 9 * 60 + 15, fare: usual, seats: 1e6, hours: 1.25 }, { leaves: 17 * 60, lands: 18 * 60 + 15, fare: usual * 1.2, seats: 1e6, hours: 1.25 }], out = (more) => shareOut(world, { ...m, ...more }, usual, 'Wed', mine), all = (x) => x.asked.reduce((sum, n) => sum + n, 0);
  // Today's markets don't say, and nothing changes there. Nor does it where the others have plenty of seats.
  const today = out({}); assert.equal(m.rivalSeatsAWeek, undefined); assert.deepEqual(out({ rivalSeatsAWeek: 1e9 }), today);
  // Without a single seat, as many of the others' people come as try another airline, and no more. They choose between the flights here as everyone does.
  const theirs = (all(today) * today.them) / today.us, none = out({ rivalSeatsAWeek: 0 }); assert.ok(theirs > 0); assert.ok(Math.abs(all(none) - all(today) - theirs * world.living.people.triesOthers) < 1e-9); none.asked.forEach((n, i) => assert.ok(Math.abs(n / all(none) - today.asked[i] / all(today)) < 1e-12));
  // With seats for half of them, half as many come.
  const half = out({ rivalSeatsAWeek: theirs * WEEK.length }); assert.ok(Math.abs(all(half) - all(today) - (theirs * world.living.people.triesOthers) / 2) < 1e-9);
});
test('however many people a route has, a fare far above usual leaves seats empty and earns less', () => {
  const { tooDear } = world.demand, usual = 200, market = { peopleAWeek: 1e6, rivalFlightsAWeek: 200, rivalHours: 1.5 }, flight = { leaves: 720, lands: 810, seats: 100, hours: 1.5 };
  const sold = (times, more) => shareOut(world, market, usual, 'Mon', [{ ...flight, fare: usual * times, ...more }]).want[0], money = (times) => sold(times) * times;
  assert.equal(sold(1), 100); assert.equal(sold(tooDear.from), 100); assert.ok(money(1) < money(tooDear.from));
  for (const [less, more] of [[tooDear.from, 1.4], [1.4, 1.8]]) { assert.ok(sold(more) < sold(less)); assert.ok(money(more) < money(less)); }
  // Good service lets a fare go higher, and each cabin goes by its own fare.
  assert.ok(sold(1.4, { pay: usual * 0.2 }) > sold(1.4));
  const { by } = shareOut(world, market, usual, 'Mon', [{ ...flight, fare: usual, cabins: [{ id: 'business', seats: 10, share: 0.2, feels: usual * 2 }, { id: 'economy', seats: 90, share: 0.8, feels: usual }] }]);
  assert.ok(by[0].business < 10); assert.equal(by[0].economy, 90);
});

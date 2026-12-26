// Pilots, cabin crew, ground and office staff.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { leaseAircraft } from '../sim/fleet.js';
import { fillAll, problemsWith } from '../sim/systems.js';
import { act, advance, startWeek, planFor, marketOf } from '../sim/live.js';
import { fillWeek } from '../sim/timetable.js';
import { airportOf } from '../sim/demand.js';
import { needOf, ratingOf, wagesWeekly } from '../sim/personnel.js';
import { hirePilots, hireStaff, letGo, growSchool, setBase, setHandling, setPay, trainPilots } from '../sim/systems/personnel.js';
const DAY = 24 * 60 * 60 * 1000, now = Date.UTC(2026, 11, 28, 2), rules = world.personnel, add = (list) => list.reduce((n, x) => n + x, 0);
const blank = () => fillAll(world, bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, now, { economy: { ...world.economy, startingCash: 5e8 }, version: 1 }), world));
const lease = (save, id = 'a220-asp', letters = 'VH-TSA') => { const next = leaseAircraft(save, world.leases.offers.find((o) => o.id === id), letters, now, world.leases); next.fleet.at(-1).at = 'MEL'; return next; };
const weekFor = (save, plane, to) => { const id = ['MEL', to].sort().join('-'), ends = id.split('-'); return { aircraft: plane.id, legs: fillWeek(planFor(world, plane, save), 'MEL', to, new Set(save.timetables.flatMap((t) => t.legs.map((x) => x.n))), now), fares: { [id]: { ends, fares: ends.map((c) => marketOf(world, ...ends).fare(airportOf(world, c), now)) } } }; };
const fly = (save, to = 'HBA', plane = save.fleet[0], at = now) => { const done = startWeek(save, weekFor(save, plane, to), at, world); assert.equal(done.problem, undefined); return done.save; };
const go = (save, change, at = save.advancedTo) => act(save, at, world, 'personnel', (mine, copy, out) => change(copy, out, mine)), ok = (done) => { assert.equal(done.problem, undefined); return done.save; };
const bill = (save, name) => -add(save.ledger.filter((x) => x.bill === name).map((x) => x.amount));

test('a new airline has nobody and pays nobody until it flies, then hires who it needs', () => {
  const empty = blank(); assert.equal(wagesWeekly(world, empty.personnel), 0); assert.ok(!advance(empty, now + 30 * DAY, world).ledger.some((x) => x.bill === 'wages'));
  const save = advance(fly(lease(blank())), now + 30 * DAY, world), mine = save.personnel, need = needOf(world, save); assert.deepEqual(mine.pilots, need.pilots); assert.equal(mine.crew, need.crew); assert.equal(mine.office, need.office);
  assert.equal(save.cancelled.filter((c) => Object.values(rules.why).includes(c.why)).length, 0); assert.ok(bill(save, 'wages') > 0); assert.ok(isUsableSave(save, 1, world));
});
test('the money is close to the old estimate for a full aircraft, and an older airline starts fully staffed', () => {
  const save = advance(fly(lease(blank())), now + 40 * DAY, world), week = save.flights.filter((f) => f.landed && f.landsAt > save.advancedTo - 7 * DAY), plane = save.fleet[0], { craft } = planFor(world, plane, save), old = add(week.map((f) => (world.flightCosts.crewPerHour + world.flightCosts.crewPerSeatHour * craft.seats) * planFor(world, plane, save).trip(f.from, f.to).hours)) * world.economy.costTimes.crew;
  const contract = (rules.contract.perTurn + rules.contract.perSeat * craft.seats) * world.economy.costTimes.crew, real = wagesWeekly(world, save.personnel) + add(week.map((f) => -(f.money.crew ?? 0) + contract)); assert.ok(Math.abs(real / old - 1) < 0.15, `${real} against ${old}`);
  const before = JSON.parse(JSON.stringify(save)); delete before.personnel; const opened = fillAll(world, before); assert.deepEqual(opened.personnel.pilots, needOf(world, opened).pilots); assert.equal(opened.personnel.crew, save.personnel.crew); assert.equal(opened.cash, save.cash);
});
test('live or closed for weeks, the save is the same, with unhappy staff and courses', () => {
  let save = ok(go(fly(lease(blank())), (s, out, mine) => { for (const g of ['pilots', 'crew']) setPay(mine, g, 'low'); return trainPilots(world, s, out, ratingOf(world, s.fleet[0]), 3, now); }));
  const once = advance(save, now + 60 * DAY, world); for (let at = now; at < now + 60 * DAY; at += 11.7 * 60 * 60 * 1000) save = JSON.parse(JSON.stringify(advance(save, at, world))); assert.deepEqual(advance(save, now + 60 * DAY, world), JSON.parse(JSON.stringify(once)));
  assert.ok(once.personnel.mood.crew < rules.mood.start); assert.ok(once.notes.some((n) => n.kind === 'trained') || once.personnel.courses.length === 0); assert.equal(add(once.ledger.map((x) => x.amount)), once.cash);
});
test('hiring for yourself: a week needs its people, and too few cancels flights', () => {
  let save = lease(blank()); save.personnel.auto = false; const plan = weekFor(save, save.fleet[0], 'HBA'), problems = problemsWith(world, save, plan, now); assert.deepEqual(problems.map((p) => p.title), ['Not Enough Pilots', 'Not Enough Cabin Crew']);
  const rating = ratingOf(world, save.fleet[0]), need = needOf(world, save, [{ ...plan, since: now }]); save = ok(go(save, (s, out) => hirePilots(world, s, out, rating, need.pilots[rating], now), now)); save = ok(go(save, (s, out) => hireStaff(world, s, out, 'crew', need.crew), now)); assert.equal(problemsWith(world, save, plan, now).length, 0);
  save = advance(fly(save), now + 5 * DAY, world); assert.equal(save.cancelled.filter((c) => c.why === rules.why.pilots).length, 0);
  save = advance(ok(go(save, (s, out) => letGo(world, s, out, 'pilots', 2, rating))), save.advancedTo + 7 * DAY, world); const lost = save.cancelled.filter((c) => c.why === rules.why.pilots).length; assert.ok(lost > 0 && lost < 56, `${lost}`);
});
test('the first pilots are free, then ready ones cost more than a course', () => {
  let save = lease(blank()); const rating = ratingOf(world, save.fleet[0]), cash = save.cash; save.personnel.free = 2;
  save = ok(go(save, (s, out) => hirePilots(world, s, out, rating, 2, now), now)); assert.equal(save.cash, cash); save = ok(go(save, (s, out) => hirePilots(world, s, out, rating, 1, now), now)); const fee = cash - save.cash; assert.ok(fee > 0);
  const taught = ok(go(save, (s, out) => trainPilots(world, s, out, rating, 1, now), now)); assert.ok(save.cash - taught.cash < fee); assert.equal(taught.personnel.pilots[rating], 3); assert.equal(advance(taught, now + 20 * DAY, world).personnel.pilots[rating], 4);
  assert.equal(go(save, (s, out) => hirePilots(world, s, out, rating, 999, now), now).problem.kind, 'none'); const school = ok(go(save, (s, out) => growSchool(world, s, out), now)), cheap = ok(go(school, (s, out) => trainPilots(world, s, out, rating, 1, now), now)); assert.ok(school.cash - cheap.cash < save.cash - taught.cash);
});
test('two aircraft of one family share pilots, better pay helps, and own staff and bases change the bills', () => {
  let one = fly(lease(blank())), two = structuredClone(one); two.fleet.push({ ...two.fleet[0], id: two.nextAircraftId++, registration: 'VH-TSB', at: 'MEL' }); two = fly(two, 'ADL', two.fleet[1]); const rating = ratingOf(world, one.fleet[0]); assert.ok(needOf(world, two).pilots[rating] <= 2 * needOf(world, one).pilots[rating]);
  one = advance(one, now + 2 * DAY, world); const happy = advance(ok(go(one, (s, out, mine) => { setPay(mine, 'crew', 'top'); })), now + 30 * DAY, world); assert.ok(happy.personnel.mood.crew > rules.mood.start); assert.ok(wagesWeekly(world, happy.personnel) > wagesWeekly(world, one.personnel));
  const own = ok(go(one, (s, out) => setHandling(world, s, out, 'MEL', true))); assert.ok(own.personnel.ground.MEL > 0); const later = advance(own, now + 12 * DAY, world), f = (s, from) => s.flights.filter((x) => x.landed && x.from === from).at(-1).money.ground ?? 0; assert.ok(f(later, 'MEL') > f(advance(one, now + 12 * DAY, world), 'MEL'), 'no contractor to pay'); assert.equal(ok(go(own, (s, out) => setHandling(world, s, out, 'MEL', false))).personnel.ground.MEL, undefined);
  assert.equal(go(one, (s, out) => setBase(world, s, out, 'PER', true)).problem.kind, 'none'); assert.deepEqual(ok(go(one, (s, out) => setBase(world, s, out, 'HBA', true))).personnel.bases, ['HBA']);
});

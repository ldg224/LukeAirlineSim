// Pilots, cabin crew, ground and office staff.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import './slow-pace.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { fillAll, problemsWith } from '../sim/systems.js';
import { act, advance, startWeek, planFor, marketOf } from '../sim/live.js';
import { fillWeek } from '../sim/timetable.js';
import { airportOf } from '../sim/demand.js';
import { typeOf } from '../sim/fleet.js';
import { courseFor, crewToRun, joiningCost, marketFor, moodOf, needOf, pilotsFor, placesFree, ratingOf, ratingOfType, tallyOf, wagesWeekly } from '../sim/personnel.js';
import { personnel, buildCampus, closeCampus, growCampus, hirePilots, hireStaff, letGo, letPilotsGo, setBase, setHandling, setPay, setPilotPay, setStanding, trainPilots } from '../sim/systems/personnel.js';
const DAY = 24 * 60 * 60 * 1000, now = Date.UTC(2026, 11, 28, 2), rules = world.personnel, add = (list) => list.reduce((n, x) => n + x, 0);
const blank = () => fillAll(world, bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, now, { economy: { ...world.economy, startingCash: 5e8 }, version: 1 }), world));
const lease = (save, id = 'a220-asp', letters = 'VH-TSA') => { const next = leaseAircraft(save, world.leases.offers.find((o) => o.id === id), letters, now, world.leases); next.fleet.at(-1).at = 'MEL'; return next; };
const weekFor = (save, plane, to) => { const id = ['MEL', to].sort().join('-'), ends = id.split('-'); return { aircraft: plane.id, legs: fillWeek(planFor(world, plane, save), 'MEL', to, new Set(save.timetables.flatMap((t) => t.legs.map((x) => x.n))), now), fares: { [id]: { ends, fares: ends.map((c) => marketOf(world, ...ends).fare(airportOf(world, c), now)) } } }; };
const fly = (save, to = 'HBA', plane = save.fleet[0], at = now) => { const done = startWeek(save, weekFor(save, plane, to), at, world); assert.equal(done.problem, undefined); return done.save; };
const go = (save, change, at = save.advancedTo) => act(save, at, world, 'personnel', (mine, copy, out) => change(copy, out, mine)), ok = (done) => { assert.equal(done.problem, undefined); return done.save; };
const picks = (save, rating, n, day = 0) => marketFor(world, save, rating, day).list.slice(0, n).map((x) => x.n), heads = (mine) => Object.fromEntries(Object.entries(tallyOf(mine)).map(([r, t]) => [r, t.n]));
// A save from when pilots were only counted, pay had four levels and there was one school.
const older = (save, more) => { const old = JSON.parse(JSON.stringify(save)); old.personnel.pilots = heads(old.personnel); for (const key of ['people', 'campuses', 'standing']) delete old.personnel[key]; old.personnel.pay = Object.fromEntries(Object.keys(old.personnel.pay).map((g) => [g, 'usual'])); old.personnel.hired.by = {}; Object.assign(old.personnel, more); return old; };
const bill = (save, name) => -add(save.ledger.filter((x) => x.bill === name).map((x) => x.amount));

test('a new airline has nobody and pays nobody until it flies, then hires who it needs', () => {
  const empty = blank(); assert.equal(wagesWeekly(world, empty.personnel), 0); assert.ok(!advance(empty, now + 30 * DAY, world).ledger.some((x) => x.bill === 'wages'));
  const save = advance(fly(lease(blank())), now + 30 * DAY, world), mine = save.personnel, need = needOf(world, save); assert.deepEqual(heads(mine), need.pilots); assert.equal(mine.crew, need.crew); assert.equal(mine.office, need.office);
  assert.equal(save.cancelled.filter((c) => Object.values(rules.why).includes(c.why)).length, 0); assert.ok(bill(save, 'wages') > 0); assert.ok(isUsableSave(save, 1, world));
});
test('the money is close to the old estimate for a full aircraft, and an older airline starts fully staffed', () => {
  const save = advance(fly(lease(blank())), now + 40 * DAY, world), week = save.flights.filter((f) => f.landed && f.landsAt > save.advancedTo - 7 * DAY), plane = save.fleet[0], { craft } = planFor(world, plane, save), old = add(week.map((f) => (world.flightCosts.crewPerHour + world.flightCosts.crewPerSeatHour * craft.seats) * planFor(world, plane, save).trip(f.from, f.to).hours)) * world.economy.costTimes.crew;
  const contract = (rules.contract.perTurn + rules.contract.perSeat * craft.seats) * world.economy.costTimes.crew, real = wagesWeekly(world, save.personnel) + add(week.map((f) => -(f.money.crew ?? 0) + contract)); assert.ok(Math.abs(real / old - 1) < 0.15, `${real} against ${old}`);
  const before = JSON.parse(JSON.stringify(save)); delete before.personnel; const opened = fillAll(world, before); assert.deepEqual(heads(opened.personnel), needOf(world, opened).pilots); assert.equal(opened.personnel.crew, save.personnel.crew); assert.equal(opened.cash, save.cash);
});
test('live or closed for weeks, the save is the same, with unhappy staff and courses', () => {
  let save = ok(go(fly(lease(blank())), (s, out, mine) => { for (const g of ['pilots', 'crew']) setPay(world, mine, g, rules.pay.least); return trainPilots(world, s, out, ratingOf(world, s.fleet[0]), 3, now); }));
  const once = advance(save, now + 60 * DAY, world); for (let at = now; at < now + 60 * DAY; at += 11.7 * 60 * 60 * 1000) save = JSON.parse(JSON.stringify(advance(save, at, world))); assert.deepEqual(advance(save, now + 60 * DAY, world), JSON.parse(JSON.stringify(once)));
  assert.ok(once.personnel.mood.crew < rules.mood.start && moodOf(world, once.personnel, 'pilots') < rules.mood.start); assert.ok(once.notes.some((n) => n.kind === 'trained') || once.personnel.courses.length === 0); assert.equal(add(once.ledger.map((x) => x.amount)), once.cash);
});
test('hiring for yourself: a week needs its people, and too few cancels flights', () => {
  let save = lease(blank()); save.personnel.auto = false; const plan = weekFor(save, save.fleet[0], 'HBA'), problems = problemsWith(world, save, plan, now); assert.deepEqual(problems.map((p) => p.title), ['Not Enough Pilots', 'Not Enough Cabin Crew']);
  const rating = ratingOf(world, save.fleet[0]), need = needOf(world, save, [{ ...plan, since: now }]); save = ok(go(save, (s, out) => hirePilots(world, s, out, rating, picks(s, rating, need.pilots[rating]), now), now)); save = ok(go(save, (s, out) => hireStaff(world, s, out, 'crew', need.crew), now)); assert.equal(problemsWith(world, save, plan, now).length, 0);
  save = advance(fly(save), now + 5 * DAY, world); assert.equal(save.cancelled.filter((c) => c.why === rules.why.pilots).length, 0);
  save = advance(ok(go(save, (s, out) => letPilotsGo(world, s, out, s.personnel.people.slice(0, 2).map((p) => p.id)))), save.advancedTo + 7 * DAY, world); const lost = save.cancelled.filter((c) => c.why === rules.why.pilots).length; assert.ok(lost > 0 && lost < 56, `${lost}`);
});
test('the first pilots are free, then ready ones and courses cost what they say', () => {
  let save = lease(blank()); const rating = ratingOf(world, save.fleet[0]), cash = save.cash, hire = (from, n) => go(from, (s, out) => hirePilots(world, s, out, rating, picks(s, rating, n), now), now); save.personnel.free = 2;
  save = ok(hire(save, 2)); assert.equal(save.cash, cash); assert.equal(save.personnel.free, 0); const some = marketFor(world, save, rating, 0).list.filter((x) => !x.lost).slice(0, 3); save = ok(go(save, (s, out) => hirePilots(world, s, out, rating, some.map((x) => x.n), now), now)); assert.equal(cash - save.cash, joiningCost(save.personnel, some)); assert.equal(pilotsFor(save.personnel, rating), 5);
  const taught = ok(go(save, (s, out) => trainPilots(world, s, out, rating, 1, now), now)); assert.equal(save.cash - taught.cash, courseFor(world, save.personnel, rating).cost); assert.equal(pilotsFor(taught.personnel, rating), 5); assert.equal(pilotsFor(advance(taught, now + 20 * DAY, world).personnel, rating), 6);
  assert.equal(go(save, (s, out) => hirePilots(world, s, out, rating, [some[0].n], now), now).problem.kind, 'none', 'already hired'); assert.equal(go(save, (s, out) => hirePilots(world, s, out, rating, [9999], now), now).problem.kind, 'none');
});
test('pilots never run out: someone new takes the place of everyone hired, for the same money, and next week the list is new', () => {
  let save = lease(blank()); const rating = ratingOf(world, save.fleet[0]), { looking } = rules.market, first = marketFor(world, save, rating, 0); assert.equal(first.list.length, looking);
  for (let i = 1; i <= 4; i++) { save = ok(go(save, (s, out) => hirePilots(world, s, out, rating, picks(s, rating, 40), now), now)); assert.equal(pilotsFor(save.personnel, rating), i * 40); assert.equal(marketFor(world, save, rating, 0).list.length, looking); }
  const then = marketFor(world, save, rating, 0).list; for (const x of then) { const was = first.list.find((y) => y.n === x.n); if (was) assert.deepEqual([x.name, x.times], [was.name, was.times]); assert.ok(x.times <= rules.market.asks[1] + rules.pay.step && x.fee <= world.personnel.tiers.wide.joining * rules.market.fees[1]); }
  assert.notDeepEqual(marketFor(world, save, rating, 7).list.map((x) => x.name), then.map((x) => x.name));
});
test('a big airline gets every pilot it needs in one night, with nobody sent on a course', () => {
  const save = fly(lease(blank())), rating = ratingOf(world, save.fleet[0]), huge = { ...world, personnel: { ...world.personnel, hoursAWeek: 0.2 } }, later = advance(save, now + 2 * DAY, huge), need = needOf(huge, later).pilots[rating];
  assert.ok(need > 5 * rules.market.looking, String(need)); assert.equal(pilotsFor(later.personnel, rating), need); assert.deepEqual(later.personnel.courses, []);
});
test('each pilot has their own pay and mood, and keeps their name on a new licence', () => {
  let save = advance(fly(lease(blank())), now + 2 * DAY, world); const [one, two] = save.personnel.people, other = Object.values(world.aircraftTypes.types).map((t) => t.family).find((f) => f === 'E-Jet') ?? 'A330';
  save = ok(go(save, (s, out, mine) => setPilotPay(world, mine, [one.id], 1.3))); assert.equal(go(save, (s, out, mine) => setPilotPay(world, mine, [one.id], 9)).problem.kind, 'pay'); const later = advance(save, save.advancedTo + 20 * DAY, world), who = (s, id) => s.personnel.people.find((p) => p.id === id); assert.ok(who(later, one.id).mood > who(later, two.id).mood);
  const away = ok(go(save, (s, out) => trainPilots(world, s, out, other, 1, save.advancedTo, [one.id]))); assert.equal(who(away, one.id), undefined); assert.ok(isUsableSave(JSON.parse(JSON.stringify(away)), 1, world)); const back = who(advance(away, away.advancedTo + 20 * DAY, world), one.id); assert.deepEqual([back.name, back.rating, back.times], [one.name, other, 1.3]);
});
test('campuses, classrooms and simulators make courses cheaper, quicker and bigger', () => {
  let save = lease(blank()); const rating = ratingOf(world, save.fleet[0]), before = courseFor(world, save.personnel, rating), places = placesFree(world, save.personnel); assert.equal(go(save, (s, out) => buildCampus(world, s, out, 'PER'), now).problem.kind, 'none');
  save = ok(go(save, (s, out) => buildCampus(world, s, out, 'MEL'), now)); const { id } = save.personnel.campuses[0], one = courseFor(world, save.personnel, rating); assert.ok(one.cost < before.cost); for (let n = 0; n < rules.training.campus.rooms; n++) save = ok(go(save, (s, out) => growCampus(world, s, out, id, 'room'), now)); assert.equal(go(save, (s, out) => growCampus(world, s, out, id, 'room'), now).problem.kind, 'full');
  save = ok(go(save, (s, out) => growCampus(world, s, out, id, 'simulator', rating), now)); const two = courseFor(world, save.personnel, rating); assert.ok(two.cost < one.cost && two.days < one.days); assert.equal(go(save, (s, out) => growCampus(world, s, out, id, 'simulator', rating), now).problem.kind, 'none'); save = ok(go(save, (s, out) => growCampus(world, s, out, id, 'bigger'), now)); save = ok(go(save, (s, out) => growCampus(world, s, out, id, 'room'), now)); assert.ok(placesFree(world, save.personnel) > places);
  const running = advance(save, now + 8 * DAY, world); assert.ok(bill(running, 'training') > bill(save, 'training')); assert.deepEqual(ok(go(save, (s, out, mine) => { closeCampus(mine, id); }, now)).personnel.campuses, []);
});
test('a standing order keeps spare pilots, live or closed, and stops when it is off', () => {
  const save = fly(lease(blank())), rating = ratingOf(world, save.fleet[0]), set = (more) => ok(go(save, (s, out, mine) => setStanding(world, mine, { rating, kind: 'spare', count: 3, ...more }))), until = now + 30 * DAY, once = advance(set(), until, world); assert.equal(pilotsFor(once.personnel, rating), needOf(world, once).pilots[rating] + 3);
  let live = set(); for (let at = now; at < until; at += 0.7 * DAY) live = JSON.parse(JSON.stringify(advance(live, at, world))); assert.deepEqual(advance(live, until, world), JSON.parse(JSON.stringify(once)));
  const off = advance(set({ on: false }), until, world); assert.equal(pilotsFor(off.personnel, rating), needOf(world, off).pilots[rating]); const weekly = advance(set({ kind: 'weekly', count: 2 }), until, world); assert.ok(pilotsFor(weekly.personnel, rating) > needOf(world, weekly).pilots[rating] + 3);
});
test('a save from when pilots were only counted opens with the same people, wages and school', () => {
  const save = advance(fly(lease(blank())), now + 10 * DAY, world), old = older(save, { school: 2 }), rating = ratingOf(world, save.fleet[0]); assert.ok(isUsableSave(old, 1, world)); const opened = fillAll(world, structuredClone(old)), mine = opened.personnel; assert.deepEqual(heads(mine), old.personnel.pilots); assert.equal(mine.pilots, undefined); assert.equal(new Set(mine.people.map((p) => p.id)).size, mine.people.length);
  assert.deepEqual(mine.pay, { pilots: 1, crew: 1, ground: 1, office: 1 }); assert.deepEqual(mine.campuses[0].simulators, [rating]); assert.deepEqual(fillAll(world, structuredClone(opened)).personnel, mine); assert.ok(isUsableSave(JSON.parse(JSON.stringify(opened)), 1, world)); assert.ok(advance(opened, opened.advancedTo + 10 * DAY, world).cash);
});
test('two aircraft of one family share pilots, better pay helps, and own staff and bases change the bills', () => {
  let one = fly(lease(blank())), two = structuredClone(one); two.fleet.push({ ...two.fleet[0], id: two.nextAircraftId++, registration: 'VH-TSB', at: 'MEL' }); two = fly(two, 'ADL', two.fleet[1]); const rating = ratingOf(world, one.fleet[0]); assert.ok(needOf(world, two).pilots[rating] <= 2 * needOf(world, one).pilots[rating]);
  one = advance(one, now + 2 * DAY, world); const happy = advance(ok(go(one, (s, out, mine) => { setPay(world, mine, 'crew', 1.25); })), now + 30 * DAY, world); assert.ok(happy.personnel.mood.crew > rules.mood.start); assert.ok(wagesWeekly(world, happy.personnel) > wagesWeekly(world, one.personnel));
  const own = ok(go(one, (s, out) => setHandling(world, s, out, 'MEL', true))); assert.ok(own.personnel.ground.MEL > 0); const later = advance(own, now + 12 * DAY, world), f = (s, from) => s.flights.filter((x) => x.landed && x.from === from).at(-1).money.ground ?? 0; assert.ok(f(later, 'MEL') > f(advance(one, now + 12 * DAY, world), 'MEL'), 'no contractor to pay'); assert.equal(ok(go(own, (s, out) => setHandling(world, s, out, 'MEL', false))).personnel.ground.MEL, undefined);
  assert.equal(go(one, (s, out) => setBase(world, s, out, 'PER', true)).problem.kind, 'none'); assert.deepEqual(ok(go(one, (s, out) => setBase(world, s, out, 'HBA', true))).personnel.bases, ['HBA']);
});
test('the message about new staff stays one short line, however many joined and wherever they work', () => {
  const { hired } = personnel.tells, fmt = { count: (n, one, many) => `${n} ${n === 1 ? one : many}`, whole: String, money: (n) => `$${n}` }, save = fly(lease(blank())), rating = ratingOf(world, save.fleet[0]), others = Array.from({ length: 20 }, (_, i) => `Licence ${i}`);
  const crowd = [...others.map((family) => ({ rating: family, count: 4 })), { group: 'crew', count: 357 }, ...world.airports.slice(0, 20).map((a) => ({ group: 'ground', count: 3, iata: a.iata }))], { text } = hired(world, save, { who: crowd, cost: 9 }, fmt);
  assert.ok(text.length < 160, text); assert.ok(text.startsWith(`${4 * others.length} pilots for ${others.length} kinds of aircraft, 357 `) && text.includes('60 ground staff at 20 airports joined, costing $9.'), text);
  assert.match(hired(world, save, { who: [{ rating, count: 1 }, { group: 'ground', count: 3, iata: 'MEL' }], cost: 0 }, fmt).text, /^1 pilot for the .+ and 3 ground staff in Melbourne joined\.$/);
});
test('no pilot asks for more than $2,000 to join, and no course costs more, whatever they fly', () => {
  const seen = [...new Set(world.aircraftTypes.types.map((t) => ratingOfType(world, t.id)))].flatMap((r) => [0, 7, 14].flatMap((day) => marketFor(world, blank(), r, day).list.map((x) => x.fee)));
  assert.ok(seen.some((fee) => fee > 0)); assert.ok(Math.max(...seen) <= 2000, String(Math.max(...seen))); assert.ok(Object.values(rules.tiers).every((t) => t.course > 0 && t.course <= 2000));
});

test('crewToRun gives a sane, steady crew estimate for a type before it has routes', () => {
  const save = lease(blank()), plane = save.fleet[0], { craft } = planFor(world, plane, save), type = world.aircraftTypes.types.find((t) => t.id === typeOf(world, plane));
  const r = crewToRun(world, save, type, craft);
  assert.equal(r.rating, ratingOfType(world, type.id)); assert.equal(r.have, 0, 'a new airline has no pilots on this rating');
  assert.ok(r.training.days > 0 && r.training.cost > 0, 'training takes days and costs money');
  assert.ok(r.pilotsPerFlight >= world.personnel.pilots.each && r.crewPerFlight >= 1, 'at least a cockpit and one crew a flight');
  assert.ok(r.pilots >= r.pilotsPerFlight && r.crew >= r.crewPerFlight, 'the pool covers more than one flight');
  assert.ok(r.addedWeekly > 0 && Number.isFinite(r.addedWeekly), 'a weekly wage estimate');
  assert.deepEqual(crewToRun(world, save, type, craft), r, 'the same inputs always give the same estimate');
  const pilotsOnly = crewToRun(world, save, type); assert.equal(pilotsOnly.crew, 0); assert.equal(pilotsOnly.pilots, r.pilots, 'cabin crew does not change the pilots');
  const flown = advance(fly(save), now + 35 * DAY, world); assert.ok(r.pilots <= needOf(world, flown).pilots[r.rating] * 4, 'the estimate is in the ballpark of really flying it');
});

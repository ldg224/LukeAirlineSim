// Cleaning, dirt and worn seats: what each choice does, that nothing changes for an airline that hasn't chosen, and what new seats and stored ones are worth.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { airline, week } from './made-up.js';
import { bringForward, isUsableSave } from '../sim/airline.js';
import { act, advance, changeService, planFor, startWeek } from '../sim/live.js';
import { averageFeel, careOf, cleaned, cleaningChoices, cleaningCost, cleaningOf, feelAgain, feelOf, flown, isWornOut, seatsPerHour, settledWith, startRecord, wearOf } from '../sim/cabin-care.js';
import { leavingOf } from '../sim/aircraft-market.js';
import { curve, find, planCabin } from '../sim/cabin.js';
import { craftOf, typeFacts, typeOf } from '../sim/fleet.js';
import { resaleOf } from '../sim/fitting.js';
import { groundJobs } from '../sim/ground.js';
import { comfortMark } from '../sim/ratings.js';
import { tryService, weekProblems } from '../sim/routes.js';
import { completeService, effectOn, firstService, newProfile, profileEffect, profileOn } from '../sim/service.js';
import { buildLounge } from '../sim/systems/lounges.js';
import { fitCabin, fittingFor, sellSeats, takeSeats, takingFor } from '../sim/systems/seats.js';

const { cabinCare: rules } = world, HOUR = 60 * 60 * 1000, DAY = 24 * HOUR, now = Date.UTC(2026, 11, 28, 1), ends = ['HBA', 'SYD'], copy = structuredClone;
const start = (level) => { const save = bringForward(airline('SYD', ['a321neo-sin'], now), world); save.service ??= firstService(world); if (level) save.service.profiles.forEach((p) => { p.cleaning = level; }); return save; };
const flying = (save) => { const done = startWeek(save, week(save, 1, ...ends, now), now, world); assert.equal(done.problem, undefined); return done.save; }, feels = (save, points) => { save.seats.planes[1].felt = points; return save; };

test('with nothing to feel, what people pay and every mark are exactly as they were, with and without a lounge', () => {
  const save = start(), craft = craftOf(world, save.fleet[0]), plain = profileEffect(world, profileOn(world, save, ...ends), craft, ...ends); assert.equal(feelOf(save, craft), 0); assert.equal(effectOn(world, save, craft, ...ends), plain, 'the very same answer, not a copy'); assert.equal(effectOn(world, { service: save.service }, craft, ...ends), plain, 'also without a fleet to look in');
  // A real lounge, open to every cabin on the route.
  const design = world.lounges.starts[0], tier = world.lounges.tiers[0].id, built = act(save, now, world, 'lounges', (mine, s, out) => buildLounge(world, s, mine, out, { at: 'SYD', name: 'Test Lounge', tier, role: 'departures', terminal: null, design })); assert.equal(built.problem, undefined);
  const open = advance(built.save, now + 90 * DAY, world); assert.ok(open.lounges.list[0].open); open.service = { ...open.service, profiles: open.service.profiles.map((p) => ({ ...p, cabins: Object.fromEntries(Object.entries(p.cabins).map(([kind, c]) => [kind, { ...c, lounge: tier }])) })) }; feels(open, 0);
  const without = copy(open); delete without.seats.planes; const here = craftOf(world, open.fleet[0]), [a, b] = [open, without].map((s) => effectOn(world, s, here, 'SYD', 'HBA')); assert.deepEqual(a, b); assert.ok(a.seat > profileEffect(world, profileOn(world, open, 'SYD', 'HBA'), here, 'SYD', 'HBA').seat, 'the lounge is felt'); assert.ok(effectOn(world, feels(copy(open), 0.5), here, 'SYD', 'HBA').seat > a.seat, 'and a clean cabin beside it');
  for (const { id } of plain.cabins) assert.equal(comfortMark(world, craft, plain, id), comfortMark(world, craft, { ...plain, feel: 0 }, id));
});
test('a cleaner cabin is worth more to people and gets a better mark, and a worn one less', () => {
  const save = start(), craft = craftOf(world, save.fleet[0]), at = (points) => effectOn(world, feels(copy(save), points), craft, ...ends), [low, same, high] = [-0.5, 0, 0.5].map(at); assert.ok(low.fare < same.fare && same.fare < high.fare); assert.ok(low.seat < same.seat && same.seat < high.seat);
  assert.equal(low.net, same.net); assert.equal(low.foodTimes, same.foodTimes); const mark = (e) => comfortMark(world, craft, e, e.cabins[0].id); assert.ok(mark(low) < mark(same) && mark(same) < mark(high));
});
test('an airline from before cabins got dirty earns the same to the dollar until its first check, and opens on the usual cleaning', () => {
  const old = flying(start()); delete old.seats.planes; old.service.profiles.forEach((p) => { delete p.cleaning; }); assert.ok(isUsableSave(old, 1, world)); const save = bringForward(old, world); assert.ok(save.service.profiles.every((p) => p.cleaning === rules.usual)); assert.deepEqual(save.seats.planes[1], startRecord(world, 1)); const fleet = Array.from({ length: 40 }, (_, i) => startRecord(world, i + 1)); assert.ok(fleet.every((r) => r.felt === 0 && r.clean === rules.start.clean && !feelAgain(world, { ...r }))); assert.ok(new Set(fleet.map((r) => r.wear)).size > 30, 'a fleet never wears out all at once');
  // Rules in which nothing about a cabin matters stand in for the game as it was.
  const flat = { ...world, cabinCare: { ...rules, cleanComfort: [[0, 0]], wearComfort: [[0, 0]], faultTimes: [[0, 1]] } }, a = advance(save, now + 5 * DAY, world), b = advance(copy(save), now + 5 * DAY, flat); assert.equal(a.cash, b.cash); assert.deepEqual(a.ledger, b.ledger); assert.ok(a.seats.planes[1].wear > save.seats.planes[1].wear);
});
test('each way of cleaning takes, costs and settles as it says, and shows on the ground straight after the choice', () => {
  const save = start(), [plane] = save.fleet, craft = craftOf(world, plane), clean = (times, hours) => groundJobs(world.turnaround, craft, { hoursLanded: hours, hoursNext: hours, fuelKg: 1, abroad: false, cleanTimes: times }).jobs.find((j) => j.id === 'clean').long; assert.equal(clean(2, 1), 2 * clean(1, 1)); assert.ok(clean(1, 6) > clean(1, 1));
  const [quick, usual, thorough] = ['quick', 'usual', 'thorough'].map((id) => find(rules.cleaning, id)), cost = (level, hours) => cleaningCost(world, level, 100, hours); assert.ok(cost(quick, 1) < 0 && cost(usual, 1) === 0 && cost(thorough, 1) > 0); assert.ok(cost(thorough, 6) > cost(thorough, 1));
  const ground = (s) => planFor(world, s.fleet[0], s).ground({ from: 'HBA', to: 'SYD' }, { from: 'SYD', to: 'HBA' }).jobs.find((j) => j.id === 'clean').long, was = ground(save), { save: next, problem } = changeService(save, { ...save.service, profiles: save.service.profiles.map((p) => ({ ...p, cleaning: 'thorough' })) }, now, world); assert.equal(problem, undefined); assert.ok(Math.abs(ground(next) - thorough.takes * was) < 1e-9); assert.equal(ground(save), was);
  for (const [style, level] of Object.entries(rules.byStyle)) assert.equal(newProfile(world, 9, 'New', style).cleaning, level); assert.equal(cleaningOf(world, {}).id, rules.usual); assert.equal(completeService(world, { ...save.service, profiles: save.service.profiles.map(({ cleaning: _, ...p }) => p) }).profiles[0].cleaning, rules.usual);
  const shown = cleaningChoices(world, craft, 1); assert.deepEqual(shown.map((x) => x.id), rules.cleaning.map((x) => x.id)); assert.ok(shown[0].points < 0 && shown[1].points === 0 && shown[2].points > 0); assert.ok(shown[0].minutes < shown[1].minutes && shown[1].minutes < shown[2].minutes);
  // About 40 flights take a cabin nearly all of the way to where it settles, from either side.
  for (const level of rules.cleaning) { const s = start(level.id), r = s.seats.planes[1], flight = { from: 'SYD', to: 'HBA', leavesAt: now, landsAt: now + 2 * HOUR }; for (const from of [0.3, 1]) { r.clean = from; for (let i = 0; i < 60; i++) flown(world, s, s.fleet[0], flight); assert.ok(Math.abs(r.clean - level.settles) < 0.02, level.id); } }
});
test('what people feel ends where the choice says it settles, and does not go back and forth', () => {
  for (const level of rules.cleaning) { const s = start(level.id), r = s.seats.planes[1], flight = { from: 'SYD', to: 'HBA', leavesAt: now, landsAt: now + HOUR }; r.wear = rules.start.stored; let moves = 0; for (let i = 0; i < 120; i++) { flown(world, s, s.fleet[0], flight); r.wear = rules.start.stored; if (feelAgain(world, r)) moves++; } assert.ok(Math.abs(r.felt - curve(rules.cleanComfort, level.settles)) < 0.001, `${level.id} ${r.felt}`); assert.ok(moves <= 4); }
});
test('the average for airlines without cabins of their own is what a player pays and feels over the life of a set of seats', () => {
  for (const level of rules.cleaning) {
    const save = start(level.id), plane = save.fleet[0], r = save.seats.planes[1], hours = 2, flight = { from: 'SYD', to: 'HBA', leavesAt: now, landsAt: now + hours * HOUR }, type = typeOf(world, plane), came = world.cabin.starts.find((s) => s.aircraft === type); let flights = 0, feel = 0; r.wear = 0; r.clean = level.settles;
    while (r.wear < rules.wearWarns) { flown(world, save, plane, flight); feel += curve(rules.cleanComfort, r.clean) + curve(rules.wearComfort, r.wear); flights++; }
    plane.cabin = copy(came); const quote = fittingFor(world, save, plane, came, now, true), sold = quote.out.reduce((sum, s) => sum + resaleOf(world, s.seat, s.count, r.wear), 0), each = seatsPerHour(world, type, came, level), near = (a, b) => assert.ok(Math.abs(a / b - 1) < 0.01, `${level.id} ${a} ${b}`);
    near(each.cost, (quote.total - sold) / (flights * hours)); near(each.ground, quote.ms / HOUR / (flights * hours)); assert.ok(Math.abs(averageFeel(world, level) - feel / flights) < 0.01);
  }
});
test('the change in a normal week counts what cleaning costs and how the cabin will feel, and nothing when it is not changed', () => {
  const save = flying(start()); advance(save, now, world); for (const p of save.fleet) careOf(world, save, p, now); const way = (id) => ({ ...save.service, profiles: save.service.profiles.map((p) => ({ ...p, cleaning: id })) }), by = (id) => tryService(world, save, way(id), now, false).by;
  assert.equal(by('usual'), 0); const felt = settledWith(world, save, { ...save, service: way('thorough') }).seats.planes[1].felt - save.seats.planes[1].felt; assert.ok(Math.abs(felt - 0.2) < 1e-9);
  // Without the feeling only the cost would be left, and a better clean would always look worse than it is.
  const none = { ...world, cabinCare: { ...rules, cleanComfort: [[0, 0]] } }; assert.ok(tryService(none, save, way('thorough'), now, false).by < 0); assert.ok(by('thorough') > tryService(none, save, way('thorough'), now, false).by); assert.ok(by('quick') < tryService(none, save, way('quick'), now, false).by);
});
test('seats last as long as the cleaning says, and longer with a thorough one', () => {
  const years = (id) => { const s = start(id), r = s.seats.planes[1], { body } = typeFacts(world, s.fleet[0].type ?? craftOf(world, s.fleet[0]).type), hours = world.orders.used.hoursAYear[body], flight = { from: 'SYD', to: 'HBA', leavesAt: now, landsAt: now + 2 * HOUR }; r.wear = 0; let n = 0; while (!isWornOut(r) && n < 1e5) { flown(world, s, s.fleet[0], flight); n++; } return (n * 2) / hours; };
  for (const level of rules.cleaning) assert.ok(Math.abs(years(level.id) - level.seatYears) < 0.01, level.id);
});
test('live or two months later, a thoroughly cleaned airline comes out the same, and a check makes it spotless', () => {
  const save = flying(start('thorough')), until = now + 60 * DAY; let step = save; for (let at = now; at < until;) { at = Math.min(until, at + 5.3 * DAY); step = advance(step, at, world); } const once = advance(save, until, world); assert.equal(step.cash, once.cash); assert.deepEqual(step.seats, once.seats); assert.ok(once.seats.planes[1].clean > rules.start.clean); assert.ok(once.seats.planes[1].felt > 0); assert.ok(isUsableSave(JSON.parse(JSON.stringify(once)), 1, world));
  const r = copy(once.seats.planes[1]), s = { seats: { planes: { 1: r } } }; cleaned(s, 1); assert.equal(r.clean, 1); assert.equal(r.wear, once.seats.planes[1].wear); assert.equal(feelAgain(world, { ...r, felt: 9 }), true);
});
test('new seats in the same cabin start again, and the old ones go to storage with their wear and where they came from', () => {
  const save = start(), type = craftOf(world, save.fleet[0]).type, design = world.cabin.starts.find((d) => d.aircraft === type), fit = (s, d, fresh) => act(s, now, world, 'seats', (_, c, out) => fitCabin(world, c, out, 1, d, now, fresh)); const first = fit(save, design, false); assert.equal(first.problem, undefined); assert.equal(first.save.seats.planes[1].wear, 0); assert.equal(first.save.seats.planes[1].clean, 1); assert.deepEqual(first.save.seats.store, [], 'the ones it was leased with go back');
  const worn = copy(first.save), [plane] = worn.fleet; plane.readyAt = now; worn.seats.planes[1].wear = 0.8; assert.equal(fittingFor(world, worn, plane, plane.cabin, now).why, 'same'); const job = fittingFor(world, worn, plane, plane.cabin, now, true); assert.equal(job.why, null); assert.ok(job.lines.find((l) => l.id === 'seats').amount > 0); assert.equal(job.lines.find((l) => l.id === 'facilities').amount, 0);
  const { save: next, problem } = fit(worn, plane.cabin, true); assert.equal(problem, undefined); assert.equal(next.seats.planes[1].wear, 0); assert.equal(worn.cash - next.cash, job.total); const [kept] = next.seats.store; assert.equal(next.seats.store.reduce((n, s) => n + s.count, 0), job.plan.seats); assert.ok(Math.abs(kept.wear - 0.8) < 1e-9); assert.deepEqual(kept.from, [plane.registration]);
  // Half-worn seats sell for what stored seats always did, newer ones for more and worn ones for less.
  const price = (wear) => resaleOf(world, kept.seat, 10, wear); assert.equal(price(0.5), Math.round(find(world.cabin.seats, kept.seat).price * world.refits.resaleShare * 10)); assert.ok(price(0) > price(0.5) && price(0.5) > price(1)); const sold = act(next, now, world, 'seats', (_, c, out) => sellSeats(world, c, out, kept.seat, 1)); assert.equal(sold.answer.amount, resaleOf(world, kept.seat, 1, kept.wear));
});
test('a used aircraft comes with worn seats, always the same for the same one, and a new one with new seats', () => {
  const year = world.orders.yearDays * DAY, at = now, seen = Array.from({ length: 40 }, (_, i) => wearOf(world, { type: 'a320-200', built: at - 12 * year - i * DAY }, at)); assert.ok(new Set(seen).size > 30); assert.ok(seen.every((w) => w >= rules.used.wear[0] && w <= rules.used.wear[1])); assert.equal(wearOf(world, { type: 'a320-200', built: at - 12 * year }, at), seen[0]); assert.ok(wearOf(world, { type: 'a320-200', built: at - year }, at) < 0.5);
  const save = start(), join = (more) => { const s = copy(save); return careOf(world, s, { id: 5, type: 'a320-200', ...more }, at); }; assert.deepEqual([join({ built: at }).clean, join({ built: at }).wear], [1, 0]); assert.equal(join({ built: at, seatWear: 0.4 }).wear, 0.4); assert.equal(join({ built: at - 12 * year }).wear, seen[0]);
});

const owned = () => { const save = start(), [plane] = save.fleet, { type } = craftOf(world, plane), design = world.cabin.starts.find((d) => d.aircraft === type && new Set(d.cabins.map((c) => c.class)).size > 1) ?? world.cabin.starts.find((d) => d.aircraft === type); plane.bought = { price: 1e8 }; plane.cabin = copy(design); save.seats.planes[1].wear = 0.6; return save; };
const take = (save, kind, at = now) => act(save, at, world, 'seats', (_, c, out) => takeSeats(world, c, out, 1, kind, at)), stored = (save) => save.seats.store.reduce((n, s) => n + s.count, 0);
test('every seat can come out: they are stored, nobody can fly on it until it has seats again, and it never makes money', () => {
  const save = owned(), [plane] = save.fleet, { seats } = craftOf(world, plane), job = takingFor(world, save, plane, null, now); assert.equal(job.why, null); assert.equal(job.count, seats); assert.equal(job.ms, (world.refits.hoursBase + world.refits.hoursPerSeat * seats) * HOUR); const whole = leavingOf(world, save, plane, now);
  const { save: next, problem } = take(save, null); assert.equal(problem, undefined); assert.equal(stored(next), seats); assert.ok(next.seats.store.every((s) => Math.abs(s.wear - 0.6) < 1e-9 && s.from[0] === plane.registration)); assert.equal(save.cash - next.cash, job.total); assert.equal(next.fleet[0].readyAt, now + job.ms); assert.ok(isUsableSave(JSON.parse(JSON.stringify(next)), 1, world)); assert.equal(take(next, null, next.fleet[0].readyAt).problem.kind, 'bare');
  const less = leavingOf(world, next, next.fleet[0], now); assert.equal(whole.amount - less.amount, job.worth); let sold = next; for (const s of next.seats.store) sold = act(sold, now, world, 'seats', (_, c, out) => sellSeats(world, c, out, s.seat, s.count)).save; assert.ok(sold.cash + less.amount < save.cash + whole.amount);
  const ready = advance(next, next.fleet[0].readyAt, world), plan = week(ready, 1, ...ends, ready.advancedTo); assert.ok(weekProblems(world, ready, plan, ready.advancedTo).some((x) => x.title === rules.noSeats)); const tried = startWeek(ready, plan, ready.advancedTo, world); if (!tried.problem) { const later = advance(tried.save, ready.advancedTo + 9 * DAY, world); assert.ok(later.cancelled.length > 0); assert.ok(!later.flights.some((f) => f.seats && f.landed), 'nobody flies without a seat'); }
  // The cabin it had goes back in with its own seats, and then it is worth what it was.
  const back = act(ready, ready.advancedTo, world, 'seats', (_, c, out) => fitCabin(world, c, out, 1, ready.fleet[0].cabin, ready.advancedTo)); assert.equal(back.problem, undefined); assert.equal(stored(back.save), 0); assert.equal(back.answer.job.lines.find((l) => l.id === 'seats').amount, 0); assert.ok(Math.abs(back.save.seats.planes[1].wear - 0.6) < 1e-9); assert.equal(back.save.seats.planes[1].bare, undefined); assert.equal(leavingOf(world, back.save, back.save.fleet[0], now).amount, whole.amount);
});
test('one class can come out of any cabin and the rest still fits', () => {
  for (const d of world.cabin.starts) for (const kind of new Set(d.cabins.map((c) => c.class))) { const rest = d.cabins.filter((c) => c.class !== kind); if (rest.length) assert.equal(planCabin({ ...d, cabins: rest }, find(world.aircraft, d.aircraft), world.cabin).problems.length, 0, `${d.id} without ${kind}`); }
  const save = owned(), [plane] = save.fleet, craft = craftOf(world, plane); if (craft.cabins.length < 2) return; const [gone] = craft.cabins, { save: next, problem } = take(save, gone.class); assert.equal(problem, undefined); const now2 = craftOf(world, next.fleet[0]); assert.equal(now2.seats, craft.seats - gone.seats); assert.ok(!now2.cabins.some((c) => c.class === gone.class)); assert.equal(stored(next), gone.seats); assert.ok(!next.seats.planes[1].bare); assert.ok(leavingOf(world, next, next.fleet[0], now).amount < leavingOf(world, save, plane, now).amount);
});
test('seats stay in a leased aircraft that came with them, and in one with a week to fly', () => {
  assert.equal(takingFor(world, start(), start().fleet[0], null, now).why, 'leased'); const busy = flying(owned()); assert.equal(takingFor(world, busy, busy.fleet[0], null, now).why, 'week'); const [first] = craftOf(world, busy.fleet[0]).cabins; if (craftOf(world, busy.fleet[0]).cabins.length > 1) assert.equal(takingFor(world, busy, busy.fleet[0], first.class, now).why, null);
});

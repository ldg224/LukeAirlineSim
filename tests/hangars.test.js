// Medium and big checks in a hangar bay: when they fit, what is in the way, swapping weeks, moving a booking, and the game stepping in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { bringForward, foundAirline, isUsableSave } from '../sim/airline.js';
import { usedOn } from '../sim/aircraft-market.js';
import { airportOf } from '../sim/demand.js';
import { bestOf, canSwap, changeStay, meetingOf, stayDue, swapsFor, takeSwap, toBook, waysFor } from '../sim/hangars.js';
import { act, advance, marketOf, planFor, startWeek } from '../sim/live.js';
import { mostAt, placesFor, recordOf, stayOf } from '../sim/maintenance.js';
import { fillAll, noticesFrom } from '../sim/systems.js';
import { buildHangar, soldUntil } from '../sim/systems/maintenance.js';
import { nextLetters, takeUsed } from '../sim/systems/orders.js';
import { fillWeek } from '../sim/timetable.js';

const DAY = 24 * 60 * 60 * 1000, now = Date.UTC(2026, 11, 28, 2), rules = world.maintenance, { stays } = rules, calm = { ...world, maintenance: { ...rules, faults: { ...rules.faults, chance: rules.faults.chance.map(([upTo]) => [upTo, 0]) } } };
const blank = () => fillAll(world, bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, now, { economy: { ...world.economy, startingCash: 5e8 }, version: 1 }), world));
const take = (save, type = 'a320-200') => { const x = usedOn(world, save, now).filter((u) => u.type === type).sort((a, b) => b.built - a.built)[0], done = act(save, now, world, 'orders', (_, copy, out) => takeUsed(world, copy, out, { id: x.id, finance: 'lease', years: 5, letters: nextLetters(world, copy) }, now)); assert.equal(done.problem, undefined); return done.save; };
const fly = (save, id, to) => { const plane = save.fleet.find((a) => a.id === id), route = ['MEL', to].sort().join('-'), ends = route.split('-'), legs = fillWeek(planFor(world, plane, save), 'MEL', to, new Set(save.timetables.flatMap((t) => t.legs.map((x) => x.n))), now), done = startWeek(save, { aircraft: id, legs, fares: { [route]: { ends, fares: ends.map((c) => marketOf(world, ...ends).fare(airportOf(world, c).country === 'AU' ? 'AU' : 'AU')) } } }, now, world); assert.equal(done.problem, undefined); return done.save; };
// One aircraft with a full week from Melbourne, whose medium check is due in so many days. Or two of the same.
const due = (save, id, days, kind = 'medium') => { const next = structuredClone(save), plane = next.fleet.find((a) => a.id === id), r = recordOf(next, plane); r.job = null; if (kind === 'medium') r.medium = { at: now + days * DAY - rules.limits.narrow.medium.days * DAY, hours: r.hours, cycles: r.cycles }; else plane.checkedAt = Math.round(now + days * DAY - world.orders.heavyCheck.narrow * world.orders.yearDays * DAY); return next; };
const one = (days = 40) => { const save = take(blank()); save.fleet[0].at = 'MEL'; save.fleet[0].readyAt = undefined; return due(fly(save, 1, 'HBA'), 1, days); };
const two = () => { let save = take(blank()); save.fleet = [{ ...save.fleet[0], at: 'MEL', readyAt: undefined }, { ...structuredClone(save.fleet[0]), id: 2, registration: 'VH-TWN', at: 'MEL', readyAt: undefined }]; save.nextAircraftId = 3; save = fillAll(world, save); return due(fly(fly(save, 1, 'HBA'), 2, 'SYD'), 1, 40); };
const heavy = (save, body = 'narrow', bays = 1) => { const done = act(save, now, world, 'maintenance', (_, copy, out) => buildHangar(world, copy, out, { kind: 'heavy', body, bays, iata: 'MEL' }, now)); assert.equal(done.problem, undefined); done.save.maintenance.hangars[0].readyAt = now; return done.save; };

test('a medium or big check needs a hangar bay, and small ones can still be done where the aircraft sleeps', () => {
  const save = one(), [plane] = save.fleet, at = (kind) => placesFor(world, save, plane, kind, 'MEL', now); assert.ok(at('small').some((p) => p.callOut)); for (const kind of stays.checks) { const list = at(kind); assert.ok(list.length > 2, kind); assert.ok(!list.some((p) => p.callOut)); }
  for (const x of world.aircraftTypes.types) for (const iata of ['PPT', 'BKK', 'PER']) { const p = { ...plane, type: x.id, offer: undefined }; assert.ok(placesFor(world, save, p, 'big', iata, now).length, `${x.id} from ${iata} has somewhere to go`); }
});
test('the next check is known eight weeks ahead, and a big one takes the medium one with it', () => {
  const save = one(40), [plane] = save.fleet, next = stayDue(world, save, plane, now); assert.equal(next.kind, 'medium'); assert.ok(Math.abs(next.due - now - 40 * DAY) < DAY); assert.equal(stayDue(world, one(80), plane, now), null);
  const both = due(save, 1, 50, 'big'); assert.deepEqual([stayDue(world, both, both.fleet[0], now).kind, Math.round((stayDue(world, both, both.fleet[0], now).due - now) / DAY)], ['big', 40]); assert.deepEqual(toBook(world, save, now).map((x) => x.plane.id), [1]);
});
test('every way offered fits a gap or leaves out only flights that are not on sale, and the best is in time', () => {
  const save = one(), [plane] = save.fleet, { ways } = waysFor(world, save, plane, 'medium', now); assert.ok(ways.length > 50); for (const w of ways) { assert.ok(w.fits || w.job.startsAt >= soldUntil(world, save, now)); assert.equal(w.fits, w.out === 0 || w.fits); assert.equal(w.total, w.job.cost + w.lost); } const best = bestOf(ways); assert.ok(!best.late); assert.ok(ways.every((w) => w.late || w.total + w.early >= best.total + best.early)); assert.ok(ways.every((w) => (w.job.startsAt < stayDue(world, save, plane, now).due ? w.early > 0 : w.early === 0)), 'time left unused costs something');
  assert.equal(new Set(ways.map((w) => `${w.day} ${w.job.place}`)).size, ways.length); assert.ok(best.out > 0 && best.lost > 0, 'an aircraft that flies every day has to leave some out');
});
test('booking weeks ahead sells no flights for those days, cancels nothing, and small checks go on until then', () => {
  let save = one(50); const { ways } = waysFor(world, save, save.fleet[0], 'medium', now), way = bestOf(ways.filter((w) => w.job.startsAt > now + 35 * DAY)); save.maintenance.planes[1].small.at = now - 100 * DAY; const done = changeStay(save, { aircraft: 1, kind: 'medium', place: way.job.place, day: way.day }, now, world); assert.equal(done.problem, undefined); save = done.save;
  const { job: _, ...rest } = way.job; assert.equal(stayOf(world, save.maintenance.planes[1]).startsAt, way.job.startsAt); assert.equal(save.maintenance.planes[1].stay.by, 'you'); assert.ok(isUsableSave(save, 1, world)); assert.equal(toBook(world, save, now).length, 0);
  const until = way.job.until + 2 * DAY, once = advance(save, until, world); let live = save; for (let at = now; at < until; at += 9.7 * 60 * 60 * 1000) live = JSON.parse(JSON.stringify(advance(live, at, world))); assert.deepEqual(JSON.parse(JSON.stringify(advance(live, until, world))), JSON.parse(JSON.stringify(once)));
  const { log } = once.maintenance, medium = log.filter((x) => x.kind === 'medium'); assert.equal(medium.length, 1); assert.equal(medium[0].cost, rest.cost); assert.ok(log.some((x) => x.kind === 'small' && x.at < way.job.startsAt), 'a small check on the way'); assert.equal(once.cancelled.filter((c) => c.why === rules.inCheck || c.why === world.flying.cancelled.away).length, 0);
  assert.ok(!once.flights.some((f) => f.seats && f.leavesAt >= way.job.startsAt && f.leavesAt < way.job.until)); assert.equal(-once.ledger.filter((x) => x.bill === 'maintenance' && x.amount === -rest.cost).reduce((n, x) => n + x.amount, 0), rest.cost, 'paid once');
});
test('a booking can move until it starts, and days it kept off sale go back on sale', () => {
  const start = one(20), best = bestOf(waysFor(world, start, start.fleet[0], 'medium', now).ways), booked = changeStay(start, { aircraft: 1, kind: 'medium', place: best.job.place, day: best.day }, now, world).save, late = best.job.startsAt - 3 * DAY, near = advance(booked, late, world), inside = (s) => s.flights.filter((f) => f.seats && f.leavesAt >= best.job.startsAt && f.leavesAt < best.job.until).length; assert.equal(inside(near), 0);
  const other = waysFor(world, near, near.fleet[0], 'medium', late, { until: late + 8 * 7 * DAY }).ways.find((w) => w.job.startsAt > best.job.until + 5 * DAY && w.job.place !== best.job.place), moved = changeStay(near, { aircraft: 1, kind: 'medium', place: other.job.place, day: other.day }, late, world); assert.equal(moved.problem, undefined); assert.ok(inside(moved.save) > 0, 'its flights are on sale again'); assert.equal(stayOf(world, moved.save.maintenance.planes[1]).place, other.job.place);
  const gone = changeStay(near, { aircraft: 1, drop: true }, late, world).save; assert.equal(stayOf(world, gone.maintenance.planes[1]), null); assert.ok(inside(gone) > 0); const begun = advance(booked, best.job.startsAt + DAY, world); assert.equal(changeStay(begun, { aircraft: 1, drop: true }, begun.advancedTo, world).problem.kind, 'started');
  assert.equal(changeStay(start, { aircraft: 1, kind: 'medium', place: best.job.place, day: 1 }, now, world).problem.kind, 'full');
});
test('a bay holds one aircraft at a time, and says which one is in the way', () => {
  const save = heavy(due(two(), 2, 40)), [a, b] = save.fleet, own = (s, p) => waysFor(world, s, p, 'medium', now), mine = own(save, a).ways.filter((w) => w.job.place === 'hangar-1'); assert.ok(mine.length > 5); const first = mine.find((w) => w.job.startsAt > now + 20 * DAY), booked = changeStay(save, { aircraft: 1, kind: 'medium', place: 'hangar-1', day: first.day }, now, world).save, then = own(booked, b);
  const taken = then.blocked.filter((x) => x.place === 'hangar-1'); assert.ok(taken.some((x) => x.day === first.day)); assert.ok(taken.every((x) => x.by.join() === '1')); assert.ok(then.ways.filter((w) => w.job.place === 'hangar-1').every((w) => w.job.until <= first.job.startsAt || w.job.startsAt >= first.job.until)); assert.equal(mostAt(booked, 'hangar-1', first.job.startsAt - DAY, first.job.until), 1);
});
test('two aircraft that are the same inside can swap weeks, and every flight keeps its passengers', () => {
  const save = two(), [a, b] = save.fleet; assert.ok(canSwap(world, a, b)); assert.ok(!canSwap(world, a, { ...b, winglets: true })); const meets = meetingOf(world, save, a, b, now); assert.ok(meets.at > now && meets.at < soldUntil(world, save, now)); assert.equal(meets.iata, 'MEL');
  const legs = (s, id) => s.timetables.find((t) => t.aircraft === id).legs.map((x) => x.n).join(), done = takeSwap(save, { aircraft: 1, other: 2, kind: 'medium' }, now, world); assert.equal(done.problem, undefined); assert.equal(legs(done.save, 1), legs(save, 2)); assert.equal(legs(done.save, 2), legs(save, 1)); const flights = (s) => s.flights.map((f) => [f.id, f.held, f.want, f.leavesAt].join()).sort(); assert.deepEqual(flights(done.save), flights(save));
  for (const id of [1, 2]) { let at = done.save.fleet.find((p) => p.id === id).at; for (const f of done.save.flights.filter((x) => x.aircraft === id && !x.landed).sort((x, y) => x.plannedLeavesAt - y.plannedLeavesAt)) { assert.equal(f.from, at); at = f.to; } } const end = advance(done.save, done.job.until + DAY, calm); assert.equal(end.cancelled.length, 0); assert.equal(end.maintenance.log.filter((x) => x.kind === 'medium' && x.aircraft === 1).length, 1);
});
test('a swap is only offered when it is cheaper, and never with an aircraft that has a booking of its own', () => {
  const save = two(), [a, b] = save.fleet, best = bestOf(waysFor(world, save, a, 'medium', now).ways); for (const s of swapsFor(world, save, a, 'medium', now, best)) assert.ok(s.saves > 0 && s.other.id === 2); const w = bestOf(waysFor(world, save, b, 'medium', now).ways), booked = changeStay(save, { aircraft: 2, kind: 'medium', place: w.job.place, day: w.day }, now, world).save; assert.equal(swapsFor(world, booked, a, 'medium', now, null).length, 0);
});
test('nobody is caught out: a warning four weeks before, and the game books two weeks before without cancelling a flight', () => {
  const save = one(40), asks = (s) => noticesFrom(world, s, s.advancedTo).filter((n) => n.page.startsWith('maintenance')); assert.equal(asks(save).length, 0); const warned = advance(save, now + (40 - stays.warnDays + 1) * DAY, world); assert.equal(asks(warned).length, 1); assert.match(asks(warned)[0].title, /Needs a Hangar Bay/); assert.equal(stayOf(world, warned.maintenance.planes[1]), null);
  const net = advance(save, now + (40 - stays.bookDays + 2) * DAY, world), job = stayOf(world, net.maintenance.planes[1]); assert.equal(job.by, 'game'); assert.ok(job.startsAt < now + 40 * DAY); assert.equal(asks(net).length, 0); const end = advance(net, job.until + DAY, world); assert.equal(end.cancelled.filter((c) => c.why === rules.inCheck).length, 0); assert.equal(end.maintenance.log.filter((x) => x.kind === 'medium').length, 1);
});
test('a check booked before there was a calendar keeps its place, and mechanics already booked still do it', () => {
  const save = one(40), job = { kind: 'medium', place: 'call-out', name: rules.callOut.name, iata: 'MEL', cost: 123456, startsAt: now + 20 * DAY, until: now + 27 * DAY, resumesAt: now + 27 * DAY }; save.maintenance.planes[1].job = job; const open = fillAll(world, structuredClone(save)); assert.deepEqual(open.maintenance.planes[1].stay, job); assert.equal(open.maintenance.planes[1].job, null);
  const end = advance(open, now + 29 * DAY, world); assert.deepEqual(end.maintenance.log.filter((x) => x.kind === 'medium').map((x) => [x.name, x.cost]), [[rules.callOut.name, 123456]]);
});

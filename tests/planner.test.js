// The maintenance planner: books what is due for the least in all, swaps weeks, makes room, and leaves the player's own bookings alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { bringForward, foundAirline, isUsableSave } from '../sim/airline.js';
import { usedOn } from '../sim/aircraft-market.js';
import { airportOf } from '../sim/demand.js';
import { bestOf, changeStay, toBook, waysFor } from '../sim/hangars.js';
import { act, advance, marketOf, planFor, startWeek } from '../sim/live.js';
import { recordOf, stayOf } from '../sim/maintenance.js';
import { caredFor, plannersWeekly, wagesWeekly } from '../sim/personnel.js';
import { bestPlan } from '../sim/planner.js';
import { cutShort } from '../sim/shorter.js';
import { fillAll, noticesFrom } from '../sim/systems.js';
import { nextLetters, takeUsed } from '../sim/systems/orders.js';
import { plannerLeaving, setPlanners } from '../sim/systems/personnel.js';
import { fillWeek } from '../sim/timetable.js';

const DAY = 24 * 60 * 60 * 1000, now = Date.UTC(2026, 11, 28, 2), rules = world.maintenance, { planners, groups } = world.personnel, calm = { ...world, maintenance: { ...rules, faults: { ...rules.faults, chance: rules.faults.chance.map(([upTo]) => [upTo, 0]) } } }, medium = rules.limits.narrow.medium.days;
const blank = () => fillAll(world, bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, now, { economy: { ...world.economy, startingCash: 5e8 }, version: 1 }), world));
const all = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const fly = (save, id, to, days = all) => { const plane = save.fleet.find((a) => a.id === id), ends = ['MEL', to].sort(), legs = fillWeek(planFor(world, plane, save), 'MEL', to, new Set(save.timetables.flatMap((t) => t.legs.map((l) => l.n))), now).map((l) => ({ ...l, days: l.days.filter((d) => days.includes(d)) })).filter((l) => l.days.length), done = startWeek(save, { aircraft: id, legs, fares: { [ends.join('-')]: { ends, fares: ends.map((c) => marketOf(world, ...ends).fare(airportOf(world, c), now)) } } }, now, world); assert.equal(done.problem, undefined); return done.save; };
const due = (save, id, days) => { const r = recordOf(save, save.fleet.find((a) => a.id === id)); r.job = null; r.medium = { at: now + (days - medium) * DAY, hours: r.hours, cycles: r.cycles }; return save; };
// So many A320s that are the same inside, and one bay of the airline's own in Melbourne.
const some = (n) => { const x = usedOn(world, blank(), now).filter((u) => u.type === 'a320-200').sort((a, b) => b.built - a.built)[0], save = act(blank(), now, world, 'orders', (_, copy, out) => takeUsed(world, copy, out, { id: x.id, finance: 'lease', years: 5, letters: nextLetters(world, copy) }, now)).save, [one] = save.fleet; save.fleet = Array.from({ length: n }, (_, i) => ({ ...structuredClone(one), id: i + 1, registration: `VH-TQ${String.fromCharCode(65 + i)}`, at: 'MEL', readyAt: undefined })); save.nextAircraftId = n + 1; const full = fillAll(world, save); full.maintenance.hangars = [{ id: 90, kind: 'heavy', body: 'narrow', bays: 1, iata: 'MEL', cost: 5e6, readyAt: now, builtAt: now }]; return full; };
const hire = (save, n) => { const done = act(save, now, world, 'personnel', (_, copy, out) => setPlanners(world, copy, out, n)); assert.equal(done.problem, undefined); return done.save; }, night = (save, days = 1) => advance(save, now + days * DAY, calm), booked = (save, id) => stayOf(world, recordOf(save, save.fleet.find((a) => a.id === id))), said = (save) => save.notes.filter((n) => n.kind === 'planned');

test('a planner costs the same every week whatever the office is paid, and an airline without one pays what it always did', () => {
  const save = some(1), before = wagesWeekly(world, save.personnel), one = hire(save, 1); assert.equal(plannersWeekly(world, save.personnel), 0); assert.equal(wagesWeekly(world, one.personnel) - before, planners.weekly); assert.equal(save.cash - one.cash, groups.office.joining); one.personnel.pay.office = world.personnel.pay.most; assert.equal(plannersWeekly(world, one.personnel), planners.weekly);
  const none = hire(one, 0); assert.equal(one.cash - none.cash, plannerLeaving(world, 1)); assert.equal(setPlanners(world, none, {}, 0).problem.kind, 'none'); assert.equal(setPlanners(world, none, {}, -1).problem.kind, 'none'); assert.ok(isUsableSave(JSON.parse(JSON.stringify(one)), 1, world)); assert.equal(some(1).personnel.planners, undefined);
});
test('nobody is hired by itself, and without a planner the player still books', () => { const save = night(due(fly(some(1), 1, 'HBA'), 1, 40), 3); assert.equal(save.personnel.planners, undefined); assert.equal(booked(save, 1), null); assert.equal(toBook(world, save, save.advancedTo).length, 1); });
test('one looks after so many aircraft, the ones the airline has had longest', () => { const save = some(planners.aircraftEach + 2), one = hire(save, 1), two = hire(save, 2); assert.deepEqual(caredFor(world, one).map((p) => p.id), save.fleet.slice(0, planners.aircraftEach).map((p) => p.id)); assert.equal(caredFor(world, two).length, save.fleet.length); assert.equal(caredFor(world, save).length, 0); });
test('what is due is booked at midnight, for no more than the best the player could find, and it is said why', () => {
  const save = hire(due(fly(some(1), 1, 'HBA'), 1, 40), 1), [plane] = save.fleet, best = bestOf(waysFor(world, save, plane, 'medium', now).ways), after = night(save), job = booked(after, 1); assert.equal(job.by, 'planner'); assert.ok(job.cost <= best.total); assert.ok(job.startsAt <= now + 40 * DAY); assert.equal(said(after).length, 1);
  assert.equal(noticesFrom(world, after, after.advancedTo).filter((n) => /Hangar Bay/.test(n.title)).length, 0); assert.equal(after.flights.filter((f) => f.cancelled).length, 0); assert.equal(said(night(save, 20)).length, 1, 'booked once');
});
test('weeks are swapped when that is cheaper, and only between aircraft it looks after', () => {
  const save = due(fly(fly(some(2), 1, 'SYD'), 2, 'HBA', ['Mon', 'Tue']), 1, 30), alone = bestPlan(world, save, save.fleet[0], 'medium', now, [save.fleet[0]]), both = bestPlan(world, save, save.fleet[0], 'medium', now, save.fleet); assert.equal(alone.swap, undefined); assert.equal(both.swap.other.id, 2); assert.ok(both.saves > 0 && both.way.total < alone.way.total);
  const after = night(hire(save, 1)), [note] = said(after); assert.equal(note.swap.registration, 'VH-TQB'); assert.ok(note.saves > 0); assert.equal(booked(after, 1).place, 'hangar-90'); assert.equal(after.flights.filter((f) => f.cancelled).length, 0); assert.ok(after.timetables.find((t) => t.aircraft === 1).legs.every((l) => l.days.length <= 2));
});
test('a booking is moved to make room when that is cheaper, but never one the player made', () => {
  // The first is due soon, and the other sits in the only bay although it has weeks to spare.
  const start = due(due(fly(fly(some(2), 1, 'SYD'), 2, 'ADL'), 1, 14), 2, 50), ways = waysFor(world, start, start.fleet[1], 'medium', now).ways.filter((w) => w.job.place === 'hangar-90').sort((a, b) => a.day - b.day), full = ways.find((w) => { const s = changeStay(start, { aircraft: 2, kind: 'medium', place: 'hangar-90', day: w.day }, now, world).save; return !waysFor(world, s, s.fleet[0], 'medium', now).ways.some((x) => x.job.place === 'hangar-90' && !x.late); }); assert.ok(full, 'one day blocks the bay');
  const mine = changeStay(start, { aircraft: 2, kind: 'medium', place: 'hangar-90', day: full.day }, now, world).save, theirs = structuredClone(mine); recordOf(theirs, theirs.fleet[1]).stay.by = 'planner';
  const kept = night(hire(mine, 1)); assert.equal(booked(kept, 2).startsAt, full.job.startsAt); assert.equal(booked(kept, 2).by, 'you'); assert.ok(!said(kept).some((n) => n.moved)); assert.ok(booked(kept, 1));
  const moved = night(hire(theirs, 1)), [note] = said(moved); assert.equal(note.moved?.registration, 'VH-TQB'); assert.ok(note.saves > 0); assert.equal(booked(moved, 1).place, 'hangar-90'); assert.ok(booked(moved, 2).startsAt > booked(moved, 1).startsAt); assert.ok(booked(moved, 2).startsAt <= now + 50 * DAY);
});
test('a booking the player cancels is made again, and what was booked stays when the planner goes', () => {
  const after = night(hire(due(fly(some(1), 1, 'HBA'), 1, 40), 1)), at = after.advancedTo, off = changeStay(after, { aircraft: 1, drop: true }, at, world).save; assert.equal(booked(off, 1), null); assert.equal(booked(advance(off, at + DAY, calm), 1).by, 'planner');
  const gone = act(after, at, world, 'personnel', (_, copy, out) => setPlanners(world, copy, out, 0)).save; assert.equal(booked(advance(gone, at + 2 * DAY, calm), 1).by, 'planner');
});

test('a stay booked under the old, longer times keeps its place and price, and takes as long as it would today', () => {
  const save = hire(due(fly(some(1), 1, 'HBA'), 1, 40), 1), after = night(save), stay = recordOf(after, after.fleet[0]).stay; assert.ok(stay);
  stay.until = stay.startsAt + 30 * DAY; assert.ok(cutShort(world, after)); const now_ = recordOf(after, after.fleet[0]).stay; assert.deepEqual([now_.place, now_.cost, now_.startsAt], [stay.place, stay.cost, stay.startsAt]); assert.ok(now_.until - now_.startsAt < 30 * DAY); assert.ok(!cutShort(world, after), 'once is enough');
});

// Choosing a night for a check, spare aircraft, rules for one family, and keeping, restoring or replacing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { fillAll } from '../sim/systems.js';
import { act, advance, marketOf, planFor, startWeek } from '../sim/live.js';
import { airportOf } from '../sim/demand.js';
import { fillWeek } from '../sim/timetable.js';
import { typeOf } from '../sim/fleet.js';
import { usedOn } from '../sim/aircraft-market.js';
import { takeUsed, nextLetters } from '../sim/systems/orders.js';
import { airlinesIn } from '../sim/airlines.js';
import { bodyOf, familyOfType, faultChance, faultOn, healthOf, placesFor } from '../sim/maintenance.js';
import { maintenance, setAirportRule, setContract, setLimit, setRule, soldUntil, waitingFor } from '../sim/systems/maintenance.js';
import { baysBetween, bookNight, dropCheck, flightsOut, mayCover, monthOf, nightsFor, setSpare, waysOn } from '../sim/maintenance-plans.js';
const startIt = (save, plan) => { const done = startWeek(save, plan, now, world); assert.equal(done.problem, undefined); return done.save; };
const DAY = 24 * 60 * 60 * 1000, now = Date.UTC(2026, 11, 28, 2), rules = world.maintenance;
const blank = () => fillAll(world, bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, now, { economy: { ...world.economy, startingCash: 5e8 }, version: 1 }), world));
const take = (save, pick = null, finance = 'lease') => { const all = usedOn(world, save, now), x = pick ? all.find(pick) : all.filter((u) => u.type === 'a220-300').sort((a, b) => b.built - a.built)[0], done = act(save, now, world, 'orders', (_, copy, out) => takeUsed(world, copy, out, { id: x.id, finance, years: 5, letters: nextLetters(world, copy) }, now)); assert.equal(done.problem, undefined); return done.save; };
const fly = (save, to = 'HBA') => { const [plane] = save.fleet; plane.at = 'MEL'; const id = ['MEL', to].sort().join('-'), ends = id.split('-'), done = act(save, now, world, 'maintenance', () => {}).save, legs = fillWeek(planFor(world, plane, save), 'MEL', to, new Set(), now); return startIt(done, { aircraft: plane.id, legs, fares: { [id]: { ends, fares: ends.map((c) => marketOf(world, ...ends).fare(airportOf(world, c), now)) } } }); };
// Two of the same aircraft, one with a week and one standing by at home.
const pair = () => { const one = take(blank()); one.fleet = [...one.fleet, { ...structuredClone(one.fleet[0]), id: 99, registration: 'VH-SPR' }]; const save = fillAll(world, one); save.fleet[1].at = 'MEL'; assert.equal(setSpare(save, 99, 'MEL').problem, undefined); return fly(save); };

test('every night offered can be booked, and the best one takes out the fewest flights', () => {
  const save = fly(take(blank())), [plane] = save.fleet, small = nightsFor(world, save, plane, 'small', now); assert.ok(small.length > 1); assert.equal(small.filter((n) => n.best).length, 1); assert.ok(small.every((n) => !n.fits || !n.out.length));
  const big = nightsFor(world, save, plane, 'medium', now), least = Math.min(...big.filter((n) => !n.late).map((n) => n.out.length)); assert.ok(big.every((n) => n.fits || n.job.startsAt >= soldUntil(world, save, now))); assert.equal(big.find((n) => n.best).out.length, least);
  for (const n of [small.at(-1), big[0]]) { const s = structuredClone(save), done = bookNight(world, s, plane.id, { kind: n.job.kind, day: n.day }, now); assert.deepEqual(done.job, n.job); assert.ok(isUsableSave(s, 1, world)); assert.equal(flightsOut(world, s, s.fleet[0], done.job).length, n.out.length); assert.equal(dropCheck(world, s, plane.id, now).problem, undefined); assert.equal(s.maintenance.planes[plane.id].job, null); }
  assert.equal(bookNight(world, structuredClone(save), plane.id, { kind: 'small', day: 1 }, now).problem.kind, 'full');
});
test('a spare flies instead of an aircraft in the workshop, there and back, and nobody is cancelled', () => {
  const save = pair(), first = save.flights.filter((f) => f.aircraft === save.fleet[0].id && f.from === 'MEL').sort((a, b) => a.plannedLeavesAt - b.plannedLeavesAt)[2], job = { kind: 'repair', place: 'call-out', name: 'Test', iata: 'MEL', cost: 1000, startsAt: first.plannedLeavesAt - 1, until: first.plannedLeavesAt + DAY, resumesAt: first.plannedLeavesAt }; save.maintenance.planes[save.fleet[0].id].job = job;
  const until = first.plannedLeavesAt + 2 * DAY, end = advance(save, until, world), alone = structuredClone(save); alone.maintenance.spares = []; const without = advance(alone, until, world);
  assert.ok(without.cancelled.length > end.cancelled.length, `${without.cancelled.length} without a spare, ${end.cancelled.length} with one`); assert.ok(end.maintenance.covers.length >= 2); assert.ok(end.flights.filter((f) => f.instead).every((f) => f.aircraft === 99));
  let live = save; for (let at = now; at < until; at += 5.3 * 60 * 60 * 1000) live = JSON.parse(JSON.stringify(advance(live, at, world))); assert.deepEqual(advance(live, until, world), JSON.parse(JSON.stringify(end))); assert.ok(isUsableSave(end, 1, world));
  const home = advance(end, until + 3 * DAY, world); assert.equal(home.fleet[1].at, 'MEL', 'the spare is back at its base');
});
test('a spare only covers what its family’s rule allows, and one with a week is not a spare', () => {
  const save = pair(), [plane, spare] = save.fleet, family = familyOfType(world, typeOf(world, plane)); assert.ok(mayCover(world, save, spare, plane)); setRule(save.maintenance, 'cover', 'none', family); assert.ok(!mayCover(world, save, spare, plane));
  assert.equal(setSpare(save, plane.id, 'MEL').problem.kind, 'week'); setSpare(save, 99, null); assert.equal(save.maintenance.spares.length, 0);
});
test('one family can have its own care, and goes back to the airline’s', () => {
  const save = take(blank()), [plane] = save.fleet, family = familyOfType(world, typeOf(world, plane)), at = now + 60 * DAY, was = healthOf(world, save, plane, at); setRule(save.maintenance, 'care', 'best', family); assert.ok(healthOf(world, save, plane, at) > was); assert.ok(isUsableSave(save, 1, world));
  setRule(save.maintenance, 'care', null, family); assert.deepEqual(save.maintenance.families, {}); assert.equal(healthOf(world, save, plane, at), was); assert.ok(!isUsableSave({ ...save, maintenance: { ...save.maintenance, families: { [family]: { care: 'nonsense' } } } }, 1, world));
});
test('keeping, restoring and replacing add up, and a big check means fewer faults', () => {
  for (const finance of ['lease', 'buy']) { const save = fly(take(blank(), undefined, finance)), { ways, years } = waysOn(world, save, save.fleet[0], now); assert.equal(years, rules.compare.years); for (const w of ways) { assert.ok(w.lines.every((l) => Number.isFinite(l.amount) && l.amount >= 0), JSON.stringify(w)); assert.equal(w.total, w.lines.reduce((n, l) => n + l.amount, 0)); } assert.ok(ways[1].faults <= ways[0].faults); }
});
test('a spare has its own luck with faults', () => { const save = pair(), f = save.flights[0]; assert.doesNotThrow(() => faultOn(world, save, save.fleet[1], { ...f, instead: 1 })); });

test('a bay in another airline’s hangar can only be used once it is rented, and it is kept while an aircraft is booked in', () => {
  const s = fly(take(blank())), [plane] = s.fleet, body = bodyOf(world, plane), hangar = world.maintenance.airlineHangars.find((h) => h.bodies.includes(body) && h.heavy), at = (x) => placesFor(world, x, plane, 'big', 'MEL', now).find((p) => p.id === hangar.id), out = { canPay: () => true, pay: (_, n) => { paid += n; } }; let paid = 0;
  for (const h of world.maintenance.airlineHangars) { assert.ok(airlinesIn(world).some((a) => a.id === h.airline), h.id); assert.ok(world.airports.some((a) => a.iata === h.iata), h.id); assert.ok(h.bodies.every((b) => world.orders.bodies[b]), h.id); }
  assert.equal(at(s), undefined); assert.equal(setContract(world, s, out, hangar.id, hangar.bays + 1).problem.kind, 'bays'); assert.deepEqual(setContract(world, s, out, hangar.id, 1), {}); assert.ok(paid > 0); assert.ok(at(s).free);
  const night = nightsFor(world, s, plane, 'big', now, hangar.id)[0]; assert.ok(!bookNight(world, s, plane.id, { kind: 'big', day: night.day, only: hangar.id }, now).problem); assert.equal(setContract(world, s, out, hangar.id, 0).problem.kind, 'busy');
  const rows = baysBetween(world, s, night.job.startsAt, night.job.until); assert.equal(rows.filter((r) => r.place === hangar.id).length, 1); assert.equal(rows.find((r) => r.place === hangar.id).jobs[0].plane.id, plane.id);
});

test('a spending limit or an airport’s rule holds a check back, and it can still be booked by hand', () => {
  const s = fly(take(blank())), [plane] = s.fleet, r = s.maintenance.planes[plane.id], mine = s.maintenance, later = now + 200 * 24 * 36e5; r.job = null; delete s.onSaleUntil; assert.equal(waitingFor(world, s, plane, later), null);
  assert.equal(setLimit(world, mine, 'small', -5).problem.kind, 'limit'); for (const kind of ['small', 'medium', 'big']) setLimit(world, mine, kind, 1); const wait = waitingFor(world, s, plane, later); assert.equal(wait.why, 'limit'); assert.ok(wait.job.cost > 1);
  assert.ok(nightsFor(world, s, plane, 'small', now).every((n) => n.barred === 'limit')); const family = familyOfType(world, typeOf(world, plane)); setLimit(world, mine, wait.kind, 1e9, family); assert.equal(waitingFor(world, s, plane, later), null);
  for (const kind of ['small', 'medium', 'big']) setLimit(world, mine, kind, null); setLimit(world, mine, wait.kind, null, family); assert.deepEqual(mine.limits, {});
  for (const iata of ['MEL', 'HBA']) setAirportRule(world, mine, iata, 'checks', 'none'); assert.equal(waitingFor(world, s, plane, later).why, 'airport'); assert.ok(maintenance.usable(world, mine));
  for (const iata of ['MEL', 'HBA']) setAirportRule(world, mine, iata, 'checks', 'every'); assert.deepEqual(mine.airports, {}); assert.ok(!maintenance.usable(world, { ...mine, limits: { every: { small: 'lots' } } }));
});
test('a used aircraft is in the condition the market said on the day it joins', async () => {
  const { usedOn } = await import('../sim/aircraft-market.js'), { takeUsed } = await import('../sim/systems/orders.js'), { act } = await import('../sim/live.js'), { healthOf } = await import('../sim/maintenance.js');
  const start = Date.UTC(2027, 1, 9, 21), save = { ...bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, start, { economy: world.economy, version: 1 }), world), cash: 9e9 }; let most = 0, tried = 0;
  for (const x of usedOn(world, save, start).slice(0, 60)) {
    const done = act(save, start, world, 'orders', (_, copy, out) => takeUsed(world, copy, out, { id: x.id, finance: 'buy', letters: 'TSA' }, start)); if (done.problem) continue; tried += 1;
    const plane = done.save.fleet[0], filled = fillAll(world, done.save) ?? done.save; most = Math.max(most, Math.abs(healthOf(world, filled, plane, start) - x.condition));
  }
  assert.ok(tried > 20, `${tried}`); assert.ok(most < 0.005, `${most}`);
});
test('a month of flying wears an aircraft more than a month parked, less with extra care, and says how many flights a fault delays', () => {
  const parked = take(blank()), flying = fly(parked), of = (save) => monthOf(world, save, save.fleet[0], now), cared = structuredClone(flying); setRule(cared.maintenance, 'care', 'best');
  assert.equal(of(parked).flights, 0); assert.equal(of(parked).faults, 0); assert.ok(of(parked).loses > 0); assert.ok(of(flying).loses > of(parked).loses); assert.ok(of(cared).loses < of(flying).loses);
  const { flights, faults } = of(flying); assert.ok(Math.abs(faults - flights * faultChance(world, healthOf(world, flying, flying.fleet[0], now))) < 1e-9); assert.ok(flights > 20);
});

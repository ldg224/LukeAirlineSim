// Checks, faults, workshops, hangars and engines.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { fillAll } from '../sim/systems.js';
import { act, advance, planFor, billsDue } from '../sim/live.js';
import { fillWeek } from '../sim/timetable.js';
import { marketOf } from '../sim/live.js';
import { airportOf } from '../sim/demand.js';
import { craftOf, typeFacts, typeOf } from '../sim/fleet.js';
import { flightCosts } from '../sim/costs.js';
import { usedOn, stateOf, yearMs } from '../sim/aircraft-market.js';
import { takeUsed, nextLetters } from '../sim/systems/orders.js';
import { checkCost, faultChance, healthOf, hourlyUpkeep, placesFor, sharesOf } from '../sim/maintenance.js';
import { buildHangar, moveCheck, sellEngines, sellHangar, setContract, setRule, swapEngines } from '../sim/systems/maintenance.js';
const DAY = 24 * 60 * 60 * 1000, now = Date.UTC(2026, 11, 28, 2), rules = world.maintenance;
const blank = () => fillAll(world, bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, now, { economy: { ...world.economy, startingCash: 5e8 }, version: 1 }), world));
const take = (save, finance = 'lease', pick = null) => { const all = usedOn(world, save, now), x = pick ? all.find(pick) : all.filter((u) => u.type === 'a220-300').sort((a, b) => b.built - a.built)[0], done = act(save, now, world, 'orders', (_, copy, out) => takeUsed(world, copy, out, { id: x.id, finance, years: finance === 'lease' ? 5 : null, letters: nextLetters(world, copy) }, now)); assert.equal(done.problem, undefined); return done.save; };
const fly = (save, to = 'HBA') => { const [plane] = save.fleet; plane.at = 'MEL'; const id = ['MEL', to].sort().join('-'), ends = id.split('-'), done = act(save, now, world, 'maintenance', () => {}).save, legs = fillWeek(planFor(world, plane, save), 'MEL', to, new Set(), now); return startIt(done, { aircraft: plane.id, legs, fares: { [id]: { ends, fares: ends.map((c) => marketOf(world, ...ends).fare(airportOf(world, c), now)) } } }); };
import { startWeek } from '../sim/live.js';
const startIt = (save, plan) => { const done = startWeek(save, plan, now, world); assert.equal(done.problem, undefined); return done.save; };
const go = (save, change, at = now) => act(save, at, world, 'maintenance', (_, copy, out) => change(copy, out));

test('the parts of upkeep add up to the old estimate', () => {
  assert.ok(Math.abs(Object.values(rules.shares).reduce((a, b) => a + b, 0) - 1) < 1e-9);
  const save = take(blank()), craft = craftOf(world, save.fleet[0]), trip = { from: airportOf(world, 'MEL'), to: airportOf(world, 'HBA'), km: 600, abroad: false, hours: 1, leavesAt: now }; assert.equal(Math.round(flightCosts(world, craft, trip, 100).upkeep), Math.round(hourlyUpkeep(world, craft)));
});
test('a big check is planned before flights are sold, cancels nothing, and ends the same live or closed', () => {
  let save = fly(take(blank())); const [plane] = save.fleet, cycle = world.orders.heavyCheck.narrow * yearMs(world); plane.checkedAt = Math.round(now - cycle * 0.93);
  const once = advance(save, now + 60 * DAY, world); let live = save; for (let at = now; at < now + 60 * DAY; at += 7.3 * 60 * 60 * 1000) live = JSON.parse(JSON.stringify(advance(live, at, world))); live = advance(live, now + 60 * DAY, world);
  assert.deepEqual(live, JSON.parse(JSON.stringify(once))); const big = once.maintenance.log.find((x) => x.kind === 'big'); assert.ok(big, 'the big check was done');
  assert.equal(once.cancelled.filter((c) => c.why === world.flying.cancelled.away || c.why === rules.inCheck).length, 0, 'nothing was cancelled'); assert.ok(once.flights.some((f) => f.seats && !f.landed), 'it flies again afterwards'); assert.ok(once.fleet[0].checkedAt > now);
  assert.equal(once.ledger.filter((x) => x.bill === 'maintenance').reduce((n, x) => n + x.amount, 0), -once.maintenance.log.reduce((n, x) => n + x.cost, 0)); assert.ok(isUsableSave(once, 1, world));
});
test('small checks find a gap at night, and a check resets the ones below it', () => {
  let save = fly(take(blank())); save.maintenance.planes[save.fleet[0].id].small.at = now - 100 * DAY; const end = advance(save, now + 40 * DAY, world), [first] = end.maintenance.log.filter((x) => x.kind === 'small');
  assert.ok(first); assert.ok(sharesOf(world, end, end.fleet[0], end.advancedTo).small < 0.8); assert.equal(end.cancelled.filter((c) => c.why === rules.inCheck).length, 0);
  const due = billsDue(world, end, end.advancedTo, end.advancedTo + 7 * DAY); assert.ok(Array.isArray(due));
});
test('worn aircraft break down more, and care costs money and saves condition', () => {
  assert.ok(faultChance(world, 0.4) > faultChance(world, 0.7) && faultChance(world, 0.7) > faultChance(world, 0.95));
  const save = take(blank()), [plane] = save.fleet, at = now + 60 * DAY, with_ = (care) => { const s = structuredClone(save); setRule(s.maintenance, 'care', care); return [healthOf(world, s, plane, at), checkCost(world, s, plane, 'small', at)]; }, [basic, usual, best] = rules.care.map((c) => with_(c.id));
  assert.ok(basic[0] < usual[0] && usual[0] < best[0]); assert.ok(basic[1] < usual[1] && usual[1] < best[1]); assert.ok(healthOf(world, save, plane, at) <= stateOf(world, plane, at).condition);
});
test('a hangar and a contract both make checks cheaper', () => {
  let save = take(blank()); const [plane] = save.fleet, body = typeFacts(world, typeOf(world, plane)).body, cost = (s, at, id) => placesFor(world, s, plane, 'small', 'MEL', at).filter((p) => !id || p.id === id).sort((a, b) => a.cost - b.cost)[0]?.cost, shop = rules.workshops.find((w) => w.iata === 'MEL').id;
  const signed = go(save, (s, out) => setContract(world, s, out, shop, 1)).save; assert.ok(cost(signed, now, shop) < cost(save, now, shop)); assert.ok(signed.cash < save.cash);
  assert.equal(go(save, (s, out) => buildHangar(world, s, out, { kind: 'line', body, bays: 1, iata: 'PER' }, now)).problem.kind, 'station');
  const x = go(save, (s, out) => buildHangar(world, s, out, { kind: 'line', body, bays: 1, iata: 'MEL' }, now)); assert.equal(x.problem, undefined); const built = x.save, [h] = built.maintenance.hangars; assert.equal(cost(built, now, `hangar-${h.id}`), undefined); assert.ok(cost(built, h.readyAt, `hangar-${h.id}`) < cost(built, h.readyAt, shop));
  assert.ok(billsDue(world, built, now, now + 8 * DAY).some((b) => b.bill === 'maintenance')); assert.equal(go(built, (s, out) => sellHangar(world, s, out, h.id)).save.maintenance.hangars.length, 0);
});
test('a check can be moved to another place before it starts', () => {
  const save = take(blank()), id = save.fleet[0].id; save.maintenance.planes[id].small.at = now - 200 * DAY; const done = go(save, (s, out) => moveCheck(world, s, out, id, 'call-out', now)); assert.equal(done.save.maintenance.planes[id].job.place, 'call-out');
});
test('engines can be swapped on an aircraft you own, and stored ones cost nothing to refit', () => {
  let save = take(blank(), 'buy', (x) => world.aircraftMarket.types.find((t) => t.id === x.type).engines.length > 1 && x.value < 4e8); const [plane] = save.fleet, other = world.aircraftMarket.types.find((t) => t.id === plane.type).engines.find((e) => e !== plane.engines), was = plane.engines, swap = (s, make, at) => go(s, (c, out) => swapEngines(world, c, out, plane.id, make, at), at);
  const once = swap(save, other, now).save; assert.ok(once.cash < save.cash); assert.equal(once.maintenance.engines[0].make, was); const back = swap(once, was, now + 5 * DAY).save; assert.equal(back.fleet[0].engines, was); assert.equal(back.maintenance.engines[0].make, other);
  const sold = go(back, (s, out) => sellEngines(world, s, out, back.maintenance.engines[0].family, other), back.advancedTo).save; assert.equal(sold.maintenance.engines.length, 0); assert.ok(sold.cash > back.cash);
  assert.equal(go(take(blank()), (s, out) => swapEngines(world, s, out, 1, other, now)).problem.kind, 'leased');
});

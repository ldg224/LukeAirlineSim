// Engines with an age of their own: the workshop, spares and hired sets, stripping, inspections, and older saves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { fillAll } from '../sim/systems.js';
import { act, advance, planFor, marketOf, startWeek } from '../sim/live.js';
import { fillWeek } from '../sim/timetable.js';
import { airportOf } from '../sim/demand.js';
import { typeOf } from '../sim/fleet.js';
import { leavingOf, marketOf as listed, setWorth, usedOn, yearMs } from '../sim/aircraft-market.js';
import { giveUp, nextLetters, takeUsed } from '../sim/systems/orders.js';
import { checkCost, dueAt, hoursFor, sharesOf } from '../sim/maintenance.js';
import { ageOfSet, enginesOn, lifeOf, upkeepTimes, usedOf } from '../sim/engines.js';
import { changeStay, waysFor } from '../sim/hangars.js';
import { buySet, engineDue, fitSet, hiredNow, setPays, spareFor, strip, visitCost } from '../sim/engine-visits.js';
import { setApart } from '../sim/systems/maintenance.js';
import { ferry } from '../sim/fleet-work.js';
import { weekProblems } from '../sim/routes.js';
const DAY = 24 * 60 * 60 * 1000, now = Date.UTC(2026, 11, 28, 2), rules = world.maintenance.engines, same = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
const blank = (cash = 5e8) => fillAll(world, bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, now, { economy: { ...world.economy, startingCash: cash }, version: 1 }), world));
const go = (save, change, at = now) => act(save, at, world, 'maintenance', (_, copy, out) => change(copy, out));
const take = (save, finance = 'buy', type = 'a320-200', pick = () => true) => { const x = usedOn(world, save, now).filter((u) => u.type === type && pick(u)).sort((a, b) => b.built - a.built)[0], done = go(save, (copy, out) => takeUsed(world, copy, out, { id: x.id, finance, years: finance === 'lease' ? 5 : null, letters: nextLetters(world, copy) }, now)); assert.equal(done.problem, undefined); const plane = done.save.fleet.at(-1); plane.checkedAt = now; for (const key of ['small', 'medium']) done.save.maintenance.planes[plane.id][key] = { at: now, hours: 0, cycles: 0 }; return done.save; };
// Gives an aircraft a week between Melbourne and another place, with its nights at home.
const fly = (save, id, to = 'HBA') => {
  save = structuredClone(save); const plane = save.fleet.find((a) => a.id === id); plane.at = 'MEL'; delete plane.readyAt; const route = ['MEL', to].sort().join('-'), ends = route.split('-'), used = new Set(save.timetables.flatMap((t) => t.legs.map((l) => l.n)));
  const done = startWeek(save, { aircraft: id, legs: fillWeek(planFor(world, plane, save), 'MEL', to, used, now), fares: { [route]: { ends, fares: ends.map((c) => marketOf(world, ...ends).fare(airportOf(world, c), now)) } } }, now, world); assert.equal(done.problem, undefined); return done.save;
};
const record = (save, id = save.fleet[0].id) => save.maintenance.planes[id], nearlyDue = (save, id = save.fleet[0].id, days = 12) => { const r = record(save, id), plane = save.fleet.find((a) => a.id === id); r.set.since = Math.max(0, lifeOf(world, r.set.type, ageOfSet(world, r.set, now)) - 9 * days); assert.ok(engineDue(world, save, plane, now) < now + 28 * DAY); return save; };
const lost = (save) => save.cancelled.filter((c) => [world.flying.cancelled.away, world.maintenance.inCheck].includes(c.why)).length, booked = (save) => save.ledger.filter((x) => x.bill === 'maintenance').reduce((n, x) => n + x.amount, 0);

test('a set is as old as its aircraft until it is changed, and older ones need the workshop sooner', () => {
  const save = take(blank()), [plane] = save.fleet, { set } = record(save); assert.equal(set.built, plane.engineBuilt ?? plane.built); assert.equal(set.first, !plane.engineBuilt); assert.ok(usedOf(world, set, now) <= rules.startsUsed);
  assert.equal(lifeOf(world, set.type, rules.usualYears), rules.life.narrow); assert.ok(lifeOf(world, set.type, 0) > lifeOf(world, set.type, 20)); assert.equal(lifeOf(world, set.type, rules.oldestYears), lifeOf(world, set.type, rules.oldestYears + 9));
  const old = { ...set, built: now - 30 * yearMs(world) }, young = { ...set, built: now }; assert.ok(upkeepTimes(world, old, now) > 1 && upkeepTimes(world, young, now) < 1 && Math.abs(upkeepTimes(world, { ...set, built: now - rules.usualYears * yearMs(world) }, now) - 1) < 1e-9); assert.equal(upkeepTimes(world, null, now), 1);
});
test('some used aircraft of ten years or more have newer engines, which count in the price and not in the rent', () => {
  const list = usedOn(world, blank(), now), changed = list.filter((x) => x.engineBuilt); assert.ok(changed.length > 20 && changed.every((x) => x.years > rules.used.changedFrom - 0.2 && x.engineYears < x.years && x.engineAdds >= 0)); assert.ok(list.filter((x) => !x.engineBuilt).every((x) => x.engineAdds === 0));
});
test('without a spare a hired set flies, the own set comes back, and no booking is lost, live or closed', () => {
  const save = nearlyDue(fly(take(blank()), 1)), own = record(save).set, end = now + 60 * DAY, once = advance(save, end, world); let live = save, seen = false; for (let at = now; at < end; at += 11.3 * 60 * 60 * 1000) { live = JSON.parse(JSON.stringify(advance(live, at, world))); seen ||= Boolean(record(live).set.hired); }
  same(advance(live, end, world), once); assert.ok(seen, 'a hired set was on it'); assert.equal(lost(once), 0); const { set, out } = record(once); assert.equal(out, undefined); assert.equal(set.built, own.built); assert.ok(set.since < own.since && set.hours > own.hours);
  const [visit] = once.maintenance.log.filter((x) => x.kind === 'engines'); assert.equal(visit.cost, 0, 'it is paid for with each flight'); assert.equal(booked(once), -once.maintenance.log.reduce((n, x) => n + x.cost, 0) + booked(save)); assert.ok(isUsableSave(once, 1, world));
});
test('a spare of the same make flies instead, gives the hire back, and the old set becomes the spare', () => {
  let save = take(blank()); const [plane] = save.fleet, bought = go(save, (s, out) => buySet(world, s, out, { type: typeOf(world, plane), make: plane.engines }, now)).save; assert.equal(bought.cash, save.cash - setWorth(world, plane.type, 0)); assert.equal(spareFor(world, bought, plane, now), null, 'it is still coming'); assert.ok(spareFor(world, bought, plane, now + 8 * DAY));
  save = nearlyDue(fly(bought, 1)); const own = record(save).set, spare = save.maintenance.engines[0], end = advance(save, now + 40 * DAY, world), [visit] = end.maintenance.log.filter((x) => x.kind === 'engines'); assert.equal(-visit.cost, visitCost(world, plane).hire); assert.equal(hiredNow(end, plane.engines), 0);
  assert.equal(record(end).set.id, spare.id); assert.equal(record(end).out, undefined); assert.equal(end.maintenance.engines.length, 1); assert.equal(end.maintenance.engines[0].built, own.built); assert.equal(end.maintenance.engines[0].since, 0); assert.equal(lost(end), 0);
});
test('a leased aircraft gets its own engines back, and a spare on it goes back to storage', () => {
  let save = take(blank(), 'lease'); const [plane] = save.fleet; save = nearlyDue(fly(go(save, (s, out) => buySet(world, s, out, { type: plane.type, make: plane.engines }, now)).save, 1)); const own = record(save).set, spare = save.maintenance.engines[0], away = advance(save, now + 20 * DAY, world); assert.equal(record(away).set.id, spare.id); assert.equal(away.maintenance.engines.length, 0);
  const back = advance(away, now + 50 * DAY, world); assert.equal(record(back).set.built, own.built); assert.equal(back.maintenance.engines[0].id, spare.id);
  const left = act(away, away.advancedTo, world, 'orders', (_, s, out) => giveUp(world, s, out, 1, away.advancedTo)); if (!left.problem) assert.equal(left.save.maintenance.engines[0].id, spare.id, 'the spare is the player’s own');
  assert.equal(go(save, (s, out) => strip(world, s, out, 1, now)).problem.kind, 'leased');
});
test('a third set of a make hired at once costs more', () => {
  let save = blank(); for (let i = 0; i < 3; i++) save = take(save); const make = save.fleet[0].engines; for (const plane of save.fleet) { plane.engines = make; record(save, plane.id).set.make = make; } for (const [i, to] of ['HBA', 'SYD', 'ADL'].entries()) save = nearlyDue(fly(save, i + 1, to), i + 1);
  const end = advance(save, now + 26 * DAY, world), costs = end.maintenance.log.filter((x) => x.kind === 'engines').map((x) => x.cost).sort((a, b) => a - b); assert.equal(costs.length, 3); assert.deepEqual(costs.slice(0, 2), [0, 0]); assert.ok(costs[2] > 0);
});
test('a visit close to a medium or big check is done in the same stay', () => {
  const save = nearlyDue(fly(take(blank()), 1)), [plane] = save.fleet; plane.checkedAt = Math.round(now - world.orders.heavyCheck.narrow * yearMs(world) + 30 * DAY); const { days } = world.maintenance.engines.visit, way = waysFor(world, save, plane, 'big', now).ways.find((w) => !w.late && w.job.until - w.job.startsAt >= days * DAY), booked = changeStay(save, { aircraft: plane.id, kind: 'big', place: way.job.place, day: way.day }, now, world); assert.equal(booked.problem, undefined); const end = advance(booked.save, now + 80 * DAY, world), [visit] = end.maintenance.log.filter((x) => x.kind === 'engines'), big = end.maintenance.log.find((x) => x.kind === 'big');
  assert.ok(visit && big); assert.equal(visit.at, big.at); assert.equal(-visit.cost, visitCost(world, end.fleet[0]).hire, 'three weeks in the hangar, so nothing is hired'); assert.equal(record(end).set.hired, undefined); assert.equal(lost(end), 0);
});
test('stripping an aircraft fills storage, stops its checks, and never makes money', () => {
  for (const type of ['a320-200', 'atr72-600']) for (const young of [true, false]) {
    const save = take(blank(), 'buy', type, (x) => (young ? !x.engineBuilt : x.engineBuilt)), [plane] = save.fleet, paid = plane.bought.price, whole = leavingOf(world, save, plane, now).value, done = go(save, (s, out) => strip(world, s, out, 1, now)); assert.equal(done.problem, undefined); const bare = done.save, [set] = bare.maintenance.engines;
    assert.equal(record(bare).set, null); assert.equal(whole - leavingOf(world, bare, bare.fleet[0], now).value, setWorth(world, type, ageOfSet(world, set, now))); assert.ok(leavingOf(world, bare, bare.fleet[0], now).amount + setPays(world, set, now) < paid, 'both parts bring less than it cost');
    assert.ok(weekProblems(world, bare, { aircraft: 1, legs: fillWeek(planFor(world, bare.fleet[0], bare), 'MEL', 'HBA', new Set(), now) }, now).some((x) => x.title === 'No Engines') || bare.fleet[0].at !== 'MEL'); assert.equal(go(bare, (s, out) => ferry(world, s, out, 1, 'SYD', now)).problem.kind, 'bare');
    const later = advance(bare, now + 150 * DAY, world); assert.equal(later.maintenance.log.length, 0, 'nothing falls due'); assert.ok(isUsableSave(later, 1, world)); const shares = sharesOf(world, bare, bare.fleet[0], now), on = go(later, (s, out) => fitSet(world, s, out, 1, set.id, now + 150 * DAY), now + 150 * DAY); assert.equal(on.problem, undefined);
    assert.equal(on.save.maintenance.engines.length, 0); assert.ok(Math.abs(sharesOf(world, on.save, on.save.fleet[0], now + 150 * DAY).small - shares.small) < 0.02, 'the time it stood does not count'); assert.equal(on.save.fleet[0].readyAt, now + 150 * DAY + world.maintenance.engines.swapHours * DAY / 24);
  }
});
test('an aircraft with a week, or with its engines away, can’t be stripped', () => {
  const save = fly(take(blank()), 1); assert.equal(go(save, (s, out) => strip(world, s, out, 1, now)).problem.kind, 'week'); const away = advance(nearlyDue(save), now + 20 * DAY, world); assert.ok(record(away).out); assert.equal(go(away, (s, out) => strip(world, s, out, 1, away.advancedTo), away.advancedTo).problem.kind, 'away');
});
test('inspections apart split the small check’s time and price, and both get done', () => {
  let save = take(blank()); const [plane] = save.fleet, small = checkCost(world, save, plane, 'small', now), hours = hoursFor(world, save, plane, 'small'); save = go(save, (s) => setApart(world, s, 1, true)).save;
  assert.ok(Math.abs(checkCost(world, save, plane, 'small', now) + checkCost(world, save, plane, 'inspect', now) - small) < 1e-6); assert.ok(hoursFor(world, save, plane, 'small') < hours && hoursFor(world, save, plane, 'inspect') < hoursFor(world, save, plane, 'small')); assert.ok(dueAt(world, save, plane, 'inspect', now, { hours: 60, cycles: 40 }) > now);
  save = fly(save, 1); for (const key of ['small', 'inspect']) record(save)[key].at = now - 112 * DAY; const end = advance(save, now + 30 * DAY, world), kinds = end.maintenance.log.map((x) => x.kind); assert.ok(kinds.includes('small') && kinds.includes('inspect'), kinds.join()); assert.equal(lost(end), 0); assert.ok(isUsableSave(end, 1, world));
  const again = go(end, (s) => setApart(world, s, 1, false), end.advancedTo).save; assert.equal(sharesOf(world, again, again.fleet[0], again.advancedTo).inspect, undefined);
});
test('older saves keep every stored set, and their aircraft get engines of their own age', () => {
  const save = take(blank()), [plane] = save.fleet, { family } = world.aircraftTypes.types.find((t) => t.id === plane.type), old = structuredClone(save); delete old.maintenance.planes[1].set; old.maintenance.engines = [{ family, make: listed(world, plane.type).engines[0], count: 2, price: 1e7 }]; assert.ok(isUsableSave(old, 1, world));
  const filled = fillAll(world, bringForward(old, world)); assert.equal(filled.maintenance.engines.length, 2); assert.equal(new Set(filled.maintenance.engines.map((s) => s.id)).size, 2); assert.equal(record(filled).set.built, plane.engineBuilt ?? plane.built); assert.ok(isUsableSave(filled, 1, world)); assert.ok(enginesOn(world, filled, filled.fleet[0]));
  const again = fillAll(world, bringForward(structuredClone(filled), world)); same(again.maintenance, filled.maintenance);
});

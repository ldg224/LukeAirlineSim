// What the Used Market says about a first aircraft has to be what then happens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward } from '../sim/airline.js';
import { goodFirst, neverFlown, readyFrom } from '../sim/first-aircraft.js';
import { usedOn } from '../sim/aircraft-market.js';
import { airlineFares, act, advance, nextMidnight, planFor, startOf, startWeek } from '../sim/live.js';
import { HOUR, MINUTE, localAt } from '../sim/clock.js';
import { airportOf, routeId } from '../sim/demand.js';
import { fillAll } from '../sim/systems.js';
import { fillWeek, newLeg } from '../sim/timetable.js';
import { forecast, placesFrom } from '../sim/routes.js';
import { hiringFor, personnel } from '../sim/systems/personnel.js';
import { typeFacts } from '../sim/fleet.js';
import { nextLetters, refitUsed, takeUsed } from '../sim/systems/orders.js';
import { wagesWeekly } from '../sim/personnel.js';
import { newStaffWeekly, staffLine } from '../app/week.js';

const now = Date.UTC(2026, 11, 27, 3), start = (home, at = now) => fillAll(world, bringForward(foundAirline({ name: 'First Air', iata: 'BZ', icao: 'BZZ', home, colour: world.founding.colour }, at, { economy: world.economy, version: 1 }), world));
const take = (save, x, design = null) => act(save, now, world, 'orders', (_, mine, out) => takeUsed(world, mine, out, { id: x.id, finance: 'lease', years: world.orders.leaseUsed.usual, letters: nextLetters(world, mine), design }, now)).save;
const planned = (save, to) => { const [plane] = save.fleet, home = save.airline.home, ends = [home, to]; return { plane, week: { aircraft: plane.id, legs: fillWeek(planFor(world, plane, save), home, to, [], now), fares: { [routeId(...ends)]: { ends, fares: airlineFares(world, save, ends, now) } } } }; };

// Its last flight home, with nobody on board, was longer than any it can fly with a full cabin.
const beyond = (x, { way }) => way?.legs.at(-1).km > typeFacts(world, x.type).rangeKm;
test('with another cabin, it can first fly from home once the cabin is in and it has flown there', () => {
  const home = 'MEL', save = { ...start(home), cash: 1e10 }, zone = airportOf(world, home).zone, step = world.flying.stepMinutes; let seen = 0;
  for (const x of usedOn(world, save, now)) {
    const design = world.cabin.starts.find((s) => s.aircraft === x.type && s.id !== x.came), refit = design && refitUsed(world, save, x, 'lease', design, now), ready = refit && !refit.why && readyFrom(world, save, x, home, now, { design, readyAt: refit.readyAt }); if (!ready || ready.way?.stops.length || beyond(x, ready)) continue;
    // Somewhere to fly that takes as long to get ready for as going back would, and isn't where it is parked, so it has to come home first.
    const mine = take(save, x, design), [plane] = mine.fleet, plan = planFor(world, plane, mine), last = ready.way?.legs.at(-1), turn = (to) => last && plan.ground(last, { from: home, to }).minutes, to = last ? world.airports.find((a) => ![home, x.at, last.from].includes(a.iata) && plan.trip(home, a.iata).km < plan.craft.rangeKm && turn(a.iata) === turn(last.from)).iata : 'SYD';
    const at = localAt(ready.at, zone).minutes, legs = (m) => [newLeg(101, home, to, { at: m }), newLeg(102, to, home, { follows: 101 })]; assert.equal(startOf(world, mine, plane, legs(at), now).at, ready.at, `${x.id} from ${x.at}`); if (last) assert.ok(ready.way.legs[0].leavesAt >= refit.readyAt);
    if (at >= step) assert.ok(startOf(world, mine, plane, legs(at - step), now).at > ready.at); if (++seen === 12) break;
  }
  assert.equal(seen, 12);
});
test('an aircraft can first fly from home exactly when the Used Market says', () => {
  const home = 'MEL', save = start(home), zone = airportOf(world, home).zone, list = usedOn(world, save, now), step = world.flying.stepMinutes;
  // Some that are home already, some close by and some far enough away to need fuel on the way.
  const tried = list.map((x) => ({ x, ready: readyFrom(world, save, x, home, now) })).filter((y) => y.ready && !beyond(y.x, y.ready)), some = [tried.find((y) => !y.ready.way), ...tried.filter((y) => y.ready.way && !y.ready.way.stops.length).slice(0, 6), ...tried.filter((y) => y.ready.way?.stops.length).slice(0, 4)]; assert.ok(some.length > 8);
  for (const { x, ready } of some) {
    const mine = take(save, x), [plane] = mine.fleet, plan = planFor(world, plane, mine), last = ready.way?.legs.at(-1), turn = (to) => last && plan.ground(last, { from: home, to }).minutes;
    // Somewhere else to fly that takes as long to get ready for as going back would. From where it is parked it could start with passengers.
    const to = last ? world.airports.find((a) => ![home, x.at, last.from].includes(a.iata) && plan.trip(home, a.iata).km < plan.craft.rangeKm && turn(a.iata) === turn(last.from)).iata : 'SYD', at = localAt(ready.at, zone).minutes, legs = (m) => [newLeg(101, home, to, { at: m }), newLeg(102, to, home, { follows: 101 })];
    const first = startOf(world, mine, plane, legs(at), now); assert.equal(first.at, ready.at, `${x.id} from ${x.at}`); if (ready.way) assert.deepEqual(first.empty.legs, ready.way.legs);
    if (at >= step) assert.ok(startOf(world, mine, plane, legs(at - step), now).at > ready.at, `${x.id} any earlier has to wait for the next day`);
  }
});
test('good first aircraft are close, affordable and different, and earn money where the tour sends the player', () => {
  const { first: rules } = world.orders;
  for (const home of ['MEL', 'NAN', 'AKL', 'DPS']) {
    const save = start(home), list = goodFirst(world, save, now); assert.equal(list.length, rules.show, home); assert.equal(new Set(list.map((y) => y.x.type)).size, list.length); assert.equal(new Set(list.map((y) => y.why)).size, list.length);
    for (const { x, ready, term, why } of list) {
      assert.ok(ready.at <= now + rules.readyHours.at(-1) * HOUR && term.deposit <= save.cash * rules.cashShare && x.condition >= rules.condition, `${home} ${x.id}`); assert.ok(rules.reasons.includes(why));
      const mine = take(save, x), craft = planFor(world, mine.fleet[0], mine).craft, [{ a, quiet }] = placesFrom(world, mine, craft, home, 1), { week } = planned(mine, a.iata); assert.equal(quiet, false); assert.ok(forecast(world, mine, week, Object.keys(week.fares)[0], now).profit > 0, `${home} ${x.id} to ${a.iata}`);
    }
    const soon = list.find((y) => y.why === 'soonest'); assert.ok(list.every((y) => y.ready.at >= soon.ready.at));
    assert.ok(neverFlown(save)); assert.equal(neverFlown(take(save, list[0].x)), false, 'they go after the first lease');
  }
});
test('hiring and wages are said before starting exactly as midnight then charges them', () => {
  for (const [home, to] of [['MEL', 'HBA'], ['NAN', 'SUV']]) {
    const mine = take(start(home), goodFirst(world, start(home), now)[0].x), { week } = planned(mine, to), said = hiringFor(world, mine, week, now), before = JSON.stringify(mine), done = startWeek(mine, week, now, world); assert.equal(done.problem, undefined); assert.ok(said.weekly > 0 && said.who.length);
    const later = advance(done.save, nextMidnight(world, done.save, now) + MINUTE, world), hired = later.ledger.filter((x) => x.bill === 'hiring').reduce((n, x) => n - x.amount, 0);
    assert.equal(hired, said.cost); assert.ok(Math.abs(wagesWeekly(world, later.personnel) - said.weekly) < 1); assert.equal(JSON.stringify(mine), before, 'asking changes nothing'); assert.equal(hiringFor(world, later, week, now), null, 'and nobody else has to join');
    assert.equal(hiringFor(world, { ...mine, personnel: { ...mine.personnel, auto: false } }, week, now), null);
    // The message names the aircraft the player has, not the licence.
    const { name } = typeFacts(world, mine.fleet[0].type), note = later.notes.find((n) => n.kind === 'hired'), fmt = { count: (n, one, many) => `${n} ${n === 1 ? one : many}`, whole: String, money: String }; assert.ok(personnel.tells.hired(world, later, note, fmt).text.includes(`for the ${name}`));
  }
});
test('the week planner can take the new staff wages off the likely profit, and says which way', () => {
  const mine = take(start('MEL'), goodFirst(world, start('MEL'), now)[0].x), { week } = planned(mine, 'HBA');
  const said = hiringFor(world, mine, week, now); assert.ok(said.weekly > 0 && said.who.length);
  const ctx = { world, save: mine, now: () => now }, fmt = { money: (v) => `$${Math.round(v)}`, whole: String, count: (n, one, many) => `${n} ${n === 1 ? one : many}` };
  assert.ok(Math.abs(newStaffWeekly(ctx, week) - said.weekly) < 1, 'the weekly wages match hiringFor');
  const line = (inProfit) => staffLine({ ...ctx, fmt, isPhone: () => false }, week, inProfit);
  assert.match(line(false), /leaves out/); assert.match(line(true), /taken off the likely profit/); assert.doesNotMatch(line(true), /leaves out/);
  // A week that hires nobody adds nothing to take off, and says nothing.
  const empty = { aircraft: week.aircraft, legs: [], fares: {} };
  assert.equal(newStaffWeekly(ctx, empty), 0); assert.equal(staffLine({ ...ctx, fmt, isPhone: () => false }, empty), '');
});
test('an aircraft that flew home further than it can with passengers is ready no later than the Used Market says', () => {
  const home = 'MEL', to = 'SYD', save = start(home), zone = airportOf(world, home).zone, long = usedOn(world, save, now).map((x) => ({ x, ready: readyFrom(world, save, x, home, now) })).filter((y) => y.ready && beyond(y.x, y.ready)).slice(0, 6); assert.ok(long.length > 3);
  for (const { x, ready } of long) { const mine = take(save, x), at = localAt(ready.at, zone).minutes; assert.equal(startOf(world, mine, mine.fleet[0], [newLeg(101, home, to, { at }), newLeg(102, to, home, { follows: 101 })], now).at, ready.at, `${x.id} from ${x.at}`); }
});

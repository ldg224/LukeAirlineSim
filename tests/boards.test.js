// What flies at an airport: the week's timetable, the board, and the counts on the Airports and Countries pages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { boardAt, busyness, flownFrom, timetableAt } from '../sim/boards.js';
import { foundAirline, bringForward } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { craftOf } from '../sim/fleet.js';
import { plannerFor, fillWeek } from '../sim/timetable.js';
import { advance, marketOf, startWeek } from '../sim/live.js';
import { airportOf, routeId } from '../sim/demand.js';
import { DAY, HOUR, localAt, momentOf, mondayOf } from '../sim/clock.js';
import { weekOf } from '../sim/airlines.js';

const began = Date.UTC(2026, 11, 28, 2), now = began + 2 * DAY, hours = { before: 1, after: 24 }, add = (list, value) => list.reduce((n, x) => n + value(x), 0);
const day = localAt(now, airportOf(world, 'SYD').zone).day, empty = { seed: 'boards-test', airline: { iata: '9C' }, fleet: [], timetables: [], flights: [], cancelled: [] };
function flying() {
  let save = leaseAircraft(foundAirline({ name: 'Southern Crest', iata: '9C', icao: 'SCT', home: 'SYD', colour: '#07402f' }, began, { economy: world.economy, version: 1 }), world.leases.offers[0], 'VH-SCA', began, world.leases);
  const legs = fillWeek(plannerFor(world, craftOf(world, save.fleet[0])), 'SYD', 'MEL', new Set(), began), id = routeId('SYD', 'MEL'), ends = id.split('-');
  const { save: next, problem } = startWeek(bringForward(save, world), { aircraft: 1, legs, fares: { [id]: { ends, fares: ends.map((c) => marketOf(world, ...ends).fare(airportOf(world, c), began)) } } }, began, world);
  assert.equal(problem, undefined); return next;
}

test('the counts, the timetable and the other end all agree', () => {
  const save = flying(), busy = busyness(world, save, day);
  for (const iata of ['SYD', 'HBA', 'NAN']) {
    const week = timetableAt(world, save, iata, day), leaving = week.filter((f) => f.from === iata);
    assert.equal(add(leaving, (f) => f.days.length), busy.get(iata).flights, iata);
    assert.deepEqual(new Set(leaving.map((f) => f.to)), new Set(busy.get(iata).places.keys()), iata);
    for (const f of week) { assert.ok(f.from === iata || f.to === iata); assert.ok(f.minutes > 0 && f.days.length, f.number); }
  }
  const to = timetableAt(world, save, 'SYD', day).filter((f) => f.to === 'HBA').map((f) => f.number).sort(), from = timetableAt(world, save, 'HBA', day).filter((f) => f.from === 'SYD').map((f) => f.number).sort();
  assert.ok(to.length); assert.deepEqual(to, from);
});

test('the board is in time order, says the same thing twice, and knows no secrets', () => {
  for (const arriving of [false, true]) {
    const board = boardAt(world, empty, 'SYD', now, arriving, hours); assert.ok(board.length); assert.deepEqual(board, boardAt(world, empty, 'SYD', now, arriving, hours));
    board.forEach((f, i) => {
      assert.ok(!i || board[i - 1].at <= f.at); assert.equal(arriving ? f.to : f.from, 'SYD'); assert.ok(f.really >= now - hours.before * HOUR && f.at <= now + hours.after * HOUR);
      if (['departed', 'landed'].includes(f.state)) assert.ok(f.really <= now); else if (f.state !== 'cancelled') assert.ok(f.really > now, f.state);
      if (f.state === 'boarding') assert.ok(!arriving);
    });
  }
});

test('a flight leaves one board and lands on the other', () => {
  const long = { before: 0, after: 2 * hours.after }, leaves = boardAt(world, empty, 'SYD', now, false, long).filter((f) => f.to === 'HBA' && f.landsAt < now + long.after * HOUR), lands = boardAt(world, empty, 'HBA', now, true, long).filter((f) => f.from === 'SYD');
  assert.ok(leaves.length); for (const f of leaves) assert.ok(lands.some((x) => x.number === f.number && x.leavesAt === f.leavesAt && x.landsAt === f.landsAt && x.late === f.late), f.number);
});

test("the player's own flights are on the board with everyone else's", () => {
  const save = advance(flying(), now, world), own = boardAt(world, save, 'SYD', now, false, hours).filter((f) => !f.airline);
  assert.ok(own.length); for (const f of own) { assert.match(f.number, /^9C\d+$/); assert.equal(f.to, 'MEL'); assert.ok(f.name); }
  assert.ok(boardAt(world, save, 'MEL', now, true, hours).some((f) => !f.airline)); assert.equal(boardAt(world, empty, 'SYD', now, false, hours).filter((f) => !f.airline).length, 0);
});

test('every country has its facts, and every airport a place name', () => {
  assert.deepEqual(world.countries.countries.map((c) => c.code).sort(), Object.keys(world.region.countries).sort());
  for (const c of world.countries.countries) { assert.ok(c.capital && c.people > 0 && c.peopleYear, c.code); assert.equal(Boolean(c.incomeUsd), Boolean(c.incomeYear), c.code); }
  for (const a of world.airports) { assert.ok(a.city, a.iata); assert.ok(world.region.countries[a.country], a.iata); }
});

test('passengers flown in seven days: a share of two weeks for the others, and the real count for the player', () => {
  const save = flying(), monday = mondayOf(day), at = (d, h = 0) => momentOf(d, h * 60, airportOf(world, 'SYD').zone), inWeek = (d, id) => add([...weekOf(world, save, d).routes].filter(([route]) => route.split('-').includes('SYD')).flatMap(([, list]) => list), (x) => (x.airline === id ? x.passengers : 0));
  const start = flownFrom(world, save, 'SYD', at(monday)), one = [...start.keys()].find((id) => id && inWeek(monday, id) && inWeek(monday - 7, id)); assert.ok(one);
  assert.equal(start.get(one), inWeek(monday - 7, one), 'on Monday at midnight it is all last week');
  const half = flownFrom(world, save, 'SYD', at(monday + 3, 12)).get(one), [low, high] = [inWeek(monday, one), inWeek(monday - 7, one)].sort((x, y) => x - y); assert.ok(half >= low - 1 && half <= high + 1);
  const later = advance(save, now, world), mine = later.flights.filter((f) => f.from === 'SYD' && f.leavesAt <= now); assert.ok(mine.length, 'some have left'); assert.equal(flownFrom(world, later, 'SYD', now).get(null), add(mine, (f) => f.sold));
  assert.equal(flownFrom(world, save, 'SYD', began).get(null), undefined, 'nothing has left yet');
});

test('the board knows which of the player\'s own flights each line is', () => {
  const save = flying(), own = boardAt(world, save, 'SYD', now, false, hours).filter((f) => f.airline === null); assert.ok(own.length); for (const f of own) assert.ok(save.flights.some((x) => x.id === f.id));
});

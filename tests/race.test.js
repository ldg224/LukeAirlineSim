// The race after The Great Reset: Monday's table near the player, and what others did on the player's routes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { world } from './load.js';
import { foundAirline, bringForward } from '../sim/airline.js';
import { DAY, localAt, weekday } from '../sim/clock.js';
import { onYourRoutes, raceOf, tableSince } from '../sim/race.js';
import { MEASURES, everyAirline, rankingOf } from '../sim/world.js';
import { homeZone } from '../sim/live.js';
import { airlinesNow } from '../sim/living.js';

const START = Date.UTC(2027, 0, 4), on = { ...world, living: { ...world.living, on: true } }, begin = (w) => bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, START, w), w), { race } = JSON.parse(readFileSync(new URL('../config/settings.json', import.meta.url))).ui;
const fresh = begin(on), others = airlinesNow(on, fresh), place = (airline, aircraft, people) => ({ airline, aircraft, people, profit: 0 }), withTables = (...tables) => fleets({ ...fresh, living: { ...fresh.living, table: tables.map((places, week) => ({ week, places })) } }, tables.at(-1));
// The same save with each airline holding so many aircraft today, and no other airline still open.
const plane = { offer: on.leases.offers[0].id, type: on.founding.firstTypes[0], id: 'test', trips: [], base: null, registration: 'VH-TST' };
const fleets = (save, held, others = false) => ({ ...save, fleet: Array(held.find((x) => x.airline === 'you')?.aircraft ?? 0).fill(plane), living: { ...save.living, airlines: Object.fromEntries(held.filter((x) => x.airline !== 'you').map((x) => [x.airline, { ...save.living.airlines[x.airline], planes: Array(x.aircraft).fill(plane) }])) } });
const rows = (n, mine) => { const list = others.slice(0, n - 1).map((id, i) => place(id, n - i + 1, 1000)); list.splice(mine - 1, 0, place('you', list[mine - 1]?.aircraft ?? 1, 1500)); return list; };

test('before the first Monday there is no table, only when it comes', () => {
  const { table, me, near, above, gap, next } = raceOf(on, fresh, START, race); assert.deepEqual([table, near], [[], []]); assert.deepEqual([me, above, gap], [null, null, null]);
  const { day, minutes } = localAt(next, homeZone(on, fresh)); assert.equal(weekday(day), 'Mon'); assert.equal(minutes, 0); assert.ok(next > START && next <= START + 7 * DAY); assert.equal(tableSince(on, fresh, START, next + DAY), false); assert.deepEqual(onYourRoutes(on, fresh, START, race), []);
});
test('the leader, the player and the ones around them show wherever the player is', () => {
  for (const mine of [1, 2, 3, 6, 11, 12]) { const { near, me } = raceOf(on, withTables(rows(12, mine)), START, race); assert.equal(near.length, race.ahead + race.behind + 2, String(mine)); assert.equal(near[0].place, 1); assert.ok(near.includes(me)); assert.equal(me.place, mine); assert.equal(new Set(near).size, near.length); }
  assert.equal(raceOf(on, withTables(rows(3, 2)), START, race).near.length, 3); assert.equal(raceOf(on, withTables([place('you', 1, 10)]), START, race).near.length, 1);
});
test('places moved are told from the week before, and never in the first table', () => {
  const first = rows(6, 4), later = rows(6, 2); assert.ok(raceOf(on, withTables(first), START, race).table.every((x) => x.moved === null));
  const { table, me } = raceOf(on, withTables(first, [...later, place(others[10], 0, 0)]), START, race); assert.equal(me.moved, 2); assert.equal(table.at(-1).moved, 'new'); assert.ok(table.some((x) => x.moved < 0));
});
test('aircraft are counted today, passengers are last week\'s, and only open airlines are placed', () => {
  const [a, b, c] = others, monday = [place(a, 0, 30), place(b, 0, 20), place('you', 0, 10)], table = raceOf(on, fleets(withTables(monday), [place('you', 2), place(b, 5), place(c, 1)]), START, race).table;
  assert.deepEqual(table.map((x) => [x.airline, x.aircraft, x.people, x.place]), [[b, 5, 20, 1], ['you', 2, 10, 2], [c, 1, 0, 3]]);
});
test('what is missing to catch the one above is in aircraft first, then in passengers', () => {
  const [a] = others; assert.deepEqual(raceOf(on, withTables([place(a, 4, 9), place('you', 1, 20)]), START, race).gap, { aircraft: 3 }); assert.deepEqual(raceOf(on, withTables([place(a, 1, 90), place('you', 1, 20)]), START, race).gap, { people: 71 }); assert.equal(raceOf(on, withTables([place('you', 4, 9), place(a, 1, 20)]), START, race).gap, null);
});
test('World Overview ranks aircraft by the same table, and only counts airlines that are flying', () => {
  const save = withTables(rows(6, 4), rows(6, 2)), list = rankingOf(on, save, START + 8 * DAY, 'aircraft'); assert.deepEqual(list.map((x) => (x.own ? 'you' : x.airline.id)), save.living.table[1].places.map((x) => x.airline)); assert.equal(list.find((x) => x.own).moved, 2);
  assert.equal(everyAirline(on, save, START).length, 6); assert.equal(everyAirline(on, fresh, START).length, others.length + 1); for (const { id } of MEASURES) assert.ok(Array.isArray(rankingOf(on, save, START, id)), id);
});
test('an airline from before the reset keeps every airline in its rankings', () => { const save = begin(world); assert.equal(everyAirline(world, save, START).length, world.airlines.airlines.length + 1); assert.equal(tableSince(world, save, START, START + 9 * DAY), false); });

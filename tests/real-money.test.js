// What it costs to sell a seat and look after it goes by the service, and older airlines are moved to the new fares once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { bringForward, foundAirline, isUsableSave } from '../sim/airline.js';
import { airportOf, marketFor } from '../sim/demand.js';
import { craftOf } from '../sim/fleet.js';
import { flightMoney } from '../sim/costs.js';
import { crewOn } from '../sim/personnel.js';
import { newProfile } from '../sim/service.js';

const now = Date.UTC(2027, 0, 4), ends = ['MEL', 'HBA'], start = () => bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: ends[0], colour: '#07402f' }, now, world), world);
const styled = (id) => { const save = start(); return { ...save, service: { ...save.service, profiles: [{ ...newProfile(world, 1, id, id) }], bands: save.service.bands.map(() => 1), own: {} } }; }, { seatsPerCrew } = world.personnel, { selling } = world.service;
const plane = (test) => { const from = world.cabin.starts.map((s) => ({ came: s.id, craft: craftOf(world, { came: s.id, type: s.aircraft, engines: world.aircraftMarket.types.find((t) => t.id === s.aircraft).engines[0] }), s })).filter((x) => test(x.craft)); return from.sort((a, b) => b.craft.seats - a.craft.seats)[0]; };
const allEconomy = plane((c) => c.cabins.every((x) => x.class === 'economy')), withFront = plane((c) => c.cabins.some((x) => world.service.cabins[x.class].posh));
const sellEach = (style, { craft, came, s }, by) => { const [a, b] = ends.map((x) => airportOf(world, x)), n = Object.values(by).reduce((x, y) => x + y, 0), m = marketFor(world, a, b); return flightMoney(world, styled(style), { plane: { came, type: s.aircraft, id: 1 }, craft, number: 1, from: a.iata, to: b.iata, km: m.km, abroad: false, hours: 2, leavesAt: now, by }, n, 0).spent.selling / n; };

test('a seat with no bag and no meal costs least to sell, and a front cabin most', () => {
  const usual = world.flightCosts.sellingPerPassenger * world.economy.costTimes.selling, kind = withFront.craft.cabins.find((x) => world.service.cabins[x.class].posh).class;
  for (const [style, times] of [['bare', selling.simple], ['low', selling.simple], [world.service.usual, selling.usual], ['full', selling.usual], ['best', selling.usual]]) assert.ok(Math.abs(sellEach(style, allEconomy, { economy: 50 }) - usual * times) < 1e-9, style);
  assert.ok(Math.abs(sellEach('full', withFront, { [kind]: 4 }) - usual * selling.front) < 1e-9);
});
test('crew never go below the legal least, and free meals and bars or front cabins need more', () => {
  const crew = (style, { craft }) => crewOn(world, craft, { save: styled(style), from: 'SYD', to: 'SIN' }), least = Math.ceil(allEconomy.craft.seats / seatsPerCrew);
  assert.equal(crew('bare', allEconomy), least); assert.equal(crew('low', allEconomy), least); assert.ok(crew('full', allEconomy) > least); assert.ok(crew('low', withFront) >= Math.ceil(withFront.craft.seats / seatsPerCrew));
});
test('an airline from before keeps its fares the same beside the usual one, and is moved only once', () => {
  const { fareLevel, ...old } = start(), [a, b] = ends.map((x) => airportOf(world, x)), id = [...ends].sort().join('-'), was = { ...world, fares: { ...world.fares, ...world.fares.level.was } }, route = (w, times) => [...ends].sort().map((x) => Math.round(times * marketFor(w, a, b).fare(airportOf(world, x), now)));
  assert.equal(fareLevel, world.fares.level.number); const before = { ...old, routes: [{ id, ends: [...ends].sort(), fares: route(was, 1.2), own: true }] }, after = bringForward(before, world);
  after.routes[0].fares.forEach((v, i) => assert.ok(Math.abs(v - route(world, 1.2)[i]) <= 1)); assert.ok(isUsableSave(after, world.version ?? after.version, world)); assert.equal(after.cash, before.cash);
  assert.deepEqual(bringForward(after, world).routes, after.routes);
});

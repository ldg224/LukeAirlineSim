// The other airlines: invented and joke names flying what the real airlines fly, the same way every time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { world } from './load.js';
import { airlinesIn, airlinesOn, airlinesAt, networkOf, fleetOf, flightsOn, changesIn, weekOf, typeOf, whoHasCode } from '../sim/airlines.js';
import { rivals } from '../sim/systems/rivals.js';
import { airportOf, marketFor, rivalFlights } from '../sim/demand.js';
import { distanceKm } from '../sim/geo.js';
import { mondayOf } from '../sim/clock.js';

const save = { seed: 'airlines-test' }, day = 20813, add = (list, value) => list.reduce((n, x) => n + value(x), 0), list = airlinesIn(world), { rules } = world.airlines;
const reach = (id) => id.split('-').map((x) => airportOf(world, x));

test('a code belongs to one airline only, and anyone can ask whose it is', () => {
  const codes = list.flatMap((x) => [x.iata, x.icao]); assert.equal(new Set(codes).size, codes.length);
  for (const x of list) { assert.equal(whoHasCode(world, x.iata), x); assert.equal(whoHasCode(world, ` ${x.icao.toLowerCase()} `), x); }
  for (const free of ['', null, undefined, '--']) assert.equal(whoHasCode(world, free), null);
});

test('every airline has its own name, codes and real airports and aircraft', () => {
  for (const key of ['id', 'name', 'iata', 'icao']) assert.equal(new Set(list.map((x) => x[key])).size, list.length, key);
  for (const x of list) {
    assert.match(x.iata, /^[A-Z0-9]{2}$/, x.id); assert.match(x.icao, /^[A-Z]{3}$/, x.id); assert.ok(x.bases[x.home], `${x.id} home`); assert.ok(world.airlines.kinds[x.kind], x.id);
    for (const b of [...Object.keys(x.bases), ...x.lounges.map((l) => l.airport)]) assert.ok(airportOf(world, b) && x.nations.includes(airportOf(world, b).country), `${x.id} ${b}`);
    for (const t of x.types) assert.ok(typeOf(world, t), `${x.id} ${t}`);
  }
});
test('between them they fly as many flights as the real airlines, on every route', () => {
  let flights = 0, real = 0; for (const [id, on] of weekOf(world, save, day).routes) { const m = marketFor(world, ...reach(id)), n = 2 * add(on, (x) => x.flights); assert.ok(Math.abs(n - m.rivalFlightsAWeek) <= 1.0001, `${id} ${n} of ${m.rivalFlightsAWeek}`); assert.ok(Math.abs(add(on, (x) => x.share) - 1) < 1e-9, id); flights += n; real += m.rivalFlightsAWeek; }
  assert.ok(Math.abs(flights / real - 1) < 0.01, `${flights} of ${Math.round(real)}`);
});
test('they only fly where they are from, with aircraft that reach, and never sell more seats than they have', () => {
  for (const x of list) for (const r of networkOf(world, save, x.id, day)) {
    const ends = reach(r.route), type = typeOf(world, r.type); assert.ok(ends.some((e) => x.nations.includes(e.country)), `${x.id} ${r.route}`); assert.ok(type.rangeKm >= distanceKm(...ends, world.astronomy) * rules.rangeSpareTimes, `${x.id} ${r.route} ${r.type}`);
    assert.ok(r.flights > 0 && r.passengers >= 0 && r.passengers <= r.flights * r.seats, `${x.id} ${r.route}`);
  }
});
test('every airline has routes, a fleet and a base it really uses', () => {
  for (const x of list) { const n = networkOf(world, save, x.id, day), fleet = fleetOf(world, save, x.id, day); assert.ok(n.length > 2, `${x.id} ${n.length}`); assert.ok(add(fleet, (f) => f.aircraft) > 0 && add(fleet, (f) => f.aircraft) < 500, x.id); assert.ok(airlinesAt(world, save, x.home, day).some((a) => a.airline === x.id), `${x.id} ${x.home}`); }
});
test('the same seed and week always give the same airlines, and time changes them slowly', () => {
  const again = { ...world, airlines: structuredClone(world.airlines) }, monday = mondayOf(day); assert.deepEqual([...weekOf(again, { ...save }, monday + 6).routes], [...weekOf(world, save, monday).routes]);
  assert.notDeepEqual([...weekOf(world, { seed: 'other' }, day).routes], [...weekOf(world, save, day).routes]);
  for (let w = 0; w < 6; w++) { const c = changesIn(world, save, day + 7 * w); assert.ok(c.opened.length < 60 && c.closed.length < 60, `${c.opened.length} ${c.closed.length}`); for (const x of c.opened) assert.ok(airlinesOn(world, save, x.route, day + 7 * w).some((y) => y.airline === x.airline)); }
});
test('timetables hold every flight, on real days, with a number of its own', () => {
  const seen = new Set(); for (const id of [...weekOf(world, save, day).routes.keys()].filter((_, i) => i % 7 === 0)) {
    const all = flightsOn(world, save, id, day); assert.equal(add(all, (f) => f.days.length), 2 * add(airlinesOn(world, save, id, day), (x) => x.flights), id);
    for (const f of all) { assert.ok(!seen.has(f.number), f.number); seen.add(f.number); assert.match(f.number, /^[A-Z0-9]{2}\d{1,4}$/); assert.ok(f.leaves >= 0 && f.leaves < 1440 && f.minutes > 0, f.number); }
  }
});
test('the rival flights shown for a route are the ones its airlines fly, there and back', () => {
  let odd = 0; for (const id of weekOf(world, save, day).routes.keys()) { const market = marketFor(world, ...reach(id)); assert.equal(rivalFlights(market), 2 * add(airlinesOn(world, save, id, day), (x) => x.flights), id); if (Math.round(market.rivalFlightsAWeek) !== rivalFlights(market)) odd++; }
  assert.ok(odd, 'rounding the total on its own would differ from the list of airlines');
});
test('a sale takes some passengers for a week, and over time sales take nothing away', () => {
  const pays = []; for (let w = 0; w < 400; w++) pays.push(rivals.sway(world, save, { from: 'MEL', to: 'HBA', day: day + 7 * w, at: day * 864e5 })?.pay ?? 0);
  assert.ok(Math.min(...pays) < -3 && Math.max(...pays) > 0); const usual = marketFor(world, airportOf(world, 'MEL'), airportOf(world, 'HBA')).fare(airportOf(world, 'MEL'), day * 864e5); assert.ok(Math.abs(add(pays, (x) => x) / pays.length) < usual * 0.01, String(add(pays, (x) => x) / pays.length));
});
test('the player hears when an airline joins, leaves or has a sale on a route of theirs, and about nothing else', () => {
  const player = { seed: save.seed, airline: { home: 'MEL' }, routes: [{ id: 'MEL-SYD' }, { id: 'HBA-MEL' }] }, kinds = {}; let resold = 0;
  for (let d = 0; d < 7 * 80; d++) rivals.daily(world, player, (day + d) * 864e5 + 13 * 36e5, { tell: (kind, details) => { (kinds[kind] ??= []).push(details); const words = rivals.tells[kind](world, player, details); assert.ok(words.title && words.text && !/undefined|NaN/.test(words.title + words.text)); }, resell: (...r) => { resold += 1; for (const id of r) assert.ok(player.routes.some((x) => x.id === id)); } });
  assert.ok(kinds.sale.length > 5 && resold > 5); for (const all of [kinds.joined ?? [], kinds.left ?? []]) for (const x of all) assert.ok(player.routes.some((r) => r.id === x.route));
});

test('every airline has a tail that can be read', () => {
  const light = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  for (const x of airlinesIn(world)) {
    assert.match(x.colour, /^#[0-9a-f]{6}$/, x.name);
    if (!x.symbol) continue;
    assert.match(readFileSync(new URL(`../assets/tails/${x.symbol}.svg`, import.meta.url), 'utf8'), /^<svg /, x.name); assert.ok(1.05 / (light(x.colour) + 0.05) >= 3, `${x.name}: white on ${x.colour}`);
  }
  assert.equal(airlinesIn(world).filter((x) => x.symbol).length, airlinesIn(world).filter((x) => x.nations.includes('AU')).length, 'every Australian airline has a symbol');
});

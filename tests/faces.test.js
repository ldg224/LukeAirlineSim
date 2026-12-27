// What the other airlines are called: today's names, or the new ones and their square logos once everything has started again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { world } from './load.js';
import { foundAirline, bringForward } from '../sim/airline.js';
import { airlineOf, airlinesIn, airlinesOn, whoHasCode } from '../sim/airlines.js';
import { airlinesFor, worldFor } from '../sim/faces.js';
import { onlyThoseIn } from '../sim/living.js';
import { pictureOfTheirs } from '../app/aircraft-picture.js';
import { named, tail } from '../app/tail.js';
import { isPainted, paintedFor, wearsNow } from '../app/plane.js';

const START = Date.UTC(2027, 0, 4), on = { ...world, living: { ...world.living, on: true } }, begin = (w) => bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, START, w), w), before = begin(world), after = begin(on), root = new URL('../', import.meta.url);

test('an airline from before keeps the names it knows, and one started afterwards has the new ones, whatever the setting says later', () => {
  assert.equal(worldFor(world, before), world); assert.equal(worldFor(on, before).airlines, world.airlines);
  for (const from of [world, on]) for (const x of airlinesIn(worldFor(from, after))) { const was = airlineOf(world, x.id); assert.equal(x.name, was.after.name); assert.equal(x.square, x.id); assert.deepEqual([x.iata, x.icao, x.home, x.kind, x.bases, x.dials], [was.after.iata ?? was.iata, was.after.icao ?? was.icao, was.after.home ?? was.home, was.kind, was.after.bases ?? was.bases, was.dials]); assert.ok(!('after' in x) && !('symbol' in x)); }
  const there = worldFor(world, after); assert.equal(worldFor(world, after), there, 'it is made once'); assert.equal(airlinesFor(there, before), world.airlines, 'and leads back');
  assert.equal(airlinesFor(on, null), there.airlines, 'a new airline is checked against the names it will meet'); assert.equal(airlinesFor(world, null), world.airlines);
});

test('no airline in the new world keeps the code it had, and no two share one', () => {
  const { founding } = world, all = airlinesIn(world), taken = new Set(all.flatMap((x) => [x.iata, x.icao])), list = airlinesIn(worldFor(onlyThoseIn(on), after)), codes = list.flatMap((x) => [x.iata, x.icao]); assert.equal(list.length, world.living.who.length); assert.equal(new Set(codes).size, codes.length);
  for (const x of list) { assert.ok(!taken.has(x.iata) && !taken.has(x.icao), x.name); assert.match(x.iata, new RegExp(founding.iataPattern)); assert.match(x.icao, new RegExp(founding.icaoPattern)); assert.equal(whoHasCode(worldFor(onlyThoseIn(on), after), x.iata).id, x.id); }
});

test('new names change no flight, fare or share', () => { const day = Math.floor(START / 864e5); for (const id of ['MEL-SYD', 'BNE-SYD', 'DPS-SIN']) assert.deepEqual(airlinesOn(worldFor(world, after), before, id, day), airlinesOn(world, before, id, day)); });

test('every airline has a name, a reason, a colour and a logo of its own, in two small files', () => {
  const list = airlinesIn(worldFor(world, after)), differ = (value) => assert.equal(new Set(list.map(value)).size, list.length);
  for (const x of list) { assert.ok(x.name && x.why.endsWith('.')); assert.match(x.colour, /^#[0-9a-f]{6}$/); for (const dial of ['bold', 'cheap', 'premium', 'friendly']) assert.ok(x.dials[dial] >= 0 && x.dials[dial] <= 100, x.id); }
  for (const x of list) for (const [size, most] of [['', 20000], ['-small', 4000]]) assert.ok(statSync(new URL(`assets/logos/${x.id}${size}.webp`, root)).size < most, `${x.id}${size}`);
  differ((x) => x.name.toLowerCase()); differ((x) => x.colour); differ((x) => x.why); differ((x) => readFileSync(new URL(`assets/logos/${x.id}.webp`, root)).toString('base64'));
  const old = airlinesIn(world).filter((x) => x.name !== x.after.name).map((x) => x.name.toLowerCase()); for (const x of list) assert.ok(!old.includes(x.name.toLowerCase()), x.name);
});

test('the badge is the square logo afterwards, and the tail before', () => { assert.match(tail(airlineOf(worldFor(world, after), 'bluegum')), /assets\/logos\/bluegum-small\.webp.*loading="lazy"/); assert.match(named(airlineOf(world, 'bluegum')), /assets\/tails\//); });

test('an aircraft in paint there is no picture of is plain white with its registration, and every painted one listed has both its pictures', () => {
  const plain = paintedFor(world, null, 'a320-200', { registration: 'VH-ABC' }); assert.match(plain, /assets\/planes\/a320-200\.webp/); assert.match(plain, />VH-ABC</); assert.equal(paintedFor(world, 'nobody', 'a320-200', { registration: 'VH-ABC' }), plain);
  const painted = { ...world, planes: { ...world.planes, painted: { x: { 'a320-200': { dark: true } } } } }, drawn = paintedFor(painted, 'x', 'a320-200', { registration: 'VH-ABC', small: true }); assert.match(drawn, /assets\/liveries\/x\/a320-200-small\.webp/); assert.ok(drawn.includes(world.liveries.registration.pale));
  for (const [livery, types] of Object.entries(world.planes.painted)) for (const type of Object.keys(types)) for (const size of ['', '-small']) assert.ok(existsSync(new URL(`assets/liveries/${livery}/${type}${size}.webp`, root)), `${livery} ${type}`);
});

test("an aircraft shows the paint it came in until it is painted, and the player's own paint from the player's liveries", () => {
  const save = { fleet: [], brand: { fleet: 1, own: {}, art: { a1: 'data:mine' }, liveries: [{ id: 1, name: 'First', painted: { 'a320-200': { picture: 'a1' } } }] } }, plane = { id: 1, type: 'a320-200', registration: 'VH-ABC' }, old = { ...world, planes: { ...world.planes, painted: { x: { 'a320-200': {} } } } };
  const now = (more) => wearsNow(old, save, { ...plane, ...more }); assert.match(now({}), /data:mine.*/); assert.match(now({ wears: 'x' }), /assets\/liveries\/x\/.*VH-ABC/); assert.doesNotMatch(now({ wears: null }), /data:mine|liveries/); assert.match(now({ wears: 'you', wearsDesign: 1 }), /data:mine/); assert.doesNotMatch(now({ wears: 'you', wearsDesign: 9 }), /data:mine/);
  assert.ok(isPainted(old, save, plane)); assert.ok(!isPainted(old, save, { ...plane, wears: 'x' }));
});
test('another airline\'s aircraft shows how far its new paint has come, and today\'s are plain white', () => {
  const there = worldFor(world, after), x = airlineOf(there, 'bluegum'), type = 'a320-200', show = (step, was = null) => pictureOfTheirs(there, x, { type, registration: 'VH-ABC', paint: { step, was } }), old = Object.keys(world.planes.painted).find((id) => id !== x.id && world.planes.painted[id][type]);
  assert.match(show('full'), /liveries\/bluegum\//); assert.ok(!show('full').includes('assets/planes/')); assert.match(show('tail'), /assets\/planes\/.*clipPath.*liveries\/bluegum\//); const stuck = show('sticker', old); assert.ok(stuck.includes(`liveries/${old}/`) && stuck.includes('logos/bluegum') && stuck.includes(x.name)); assert.match(show('sticker'), /assets\/planes\//);
  for (const step of ['full', 'tail', 'sticker']) assert.ok(show(step).includes('VH-ABC')); assert.ok(!pictureOfTheirs(world, airlineOf(world, 'bluegum'), { type }).includes('liveries/'));
});

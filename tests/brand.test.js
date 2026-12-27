// Liveries: what is saved, what aircraft wear, that old designs keep their look, and that every type can be painted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { json, world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { act } from '../sim/live.js';
import { pictureOfFleet } from '../app/aircraft-picture.js';
import { isPainted, wearsNow } from '../app/plane.js';
import { typesNow } from '../sim/aircraft-market.js';
import { addLivery, cleanPlane, colourFrom, dropLivery, freighterDrawing, liveryOf, nameLivery, paintPlane, wear, wearing } from '../sim/systems/brand.js';
const now = Date.UTC(2026, 11, 28, 2), { liveries: rules } = world, copy = (x) => JSON.parse(JSON.stringify(x)), old = json('tests/old-liveries.json').brand, [first, second] = world.planes.types.filter((t) => !t.like && world.aircraftTypes.types.some((x) => x.id === t.id)).map((t) => t.id);
const blank = () => bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, now, { economy: world.economy, version: 1 }), world);
const change = (save, fn) => act(save, now, world, 'brand', fn), ok = (done) => { assert.equal(done.problem, undefined); return done.save; }, picture = (letters = 4) => ({ data: `data:image/webp;base64,${'A'.repeat(letters)}`, dark: true, tones: ['#112233'] });
const painted = (save, id, drawing, more) => change(save, (mine) => paintPlane(world, mine, id, drawing, { ...picture(), ...more })), withOne = () => ok(painted(ok(change(blank(), (mine) => addLivery(world, mine, 'Livery'))), 1, first));

test('the first livery goes on the whole fleet, and one aircraft can wear another', () => {
  let save = blank(); assert.equal(liveryOf(save, 1), null); for (let i = 0; i < 2; i++) save = ok(change(save, (mine) => addLivery(world, mine, 'Livery')));
  assert.equal(liveryOf(save, 1).name, 'Livery 1'); save = ok(change(save, (mine) => wear(mine, 2, 5))); assert.equal(liveryOf(save, 5).name, 'Livery 2'); assert.equal(liveryOf(save, 6).name, 'Livery 1'); assert.ok(isUsableSave(save, 1, world)); assert.equal(wearing({ ...save, fleet: [{ id: 5 }, { id: 6 }] }, 2).length, 1);
  assert.equal(liveryOf(ok(change(save, (mine) => wear(mine, 1, 5))), 5).name, 'Livery 1'); assert.equal(liveryOf(ok(change(save, (mine) => wear(mine, 2))), 6).name, 'Livery 2'); assert.equal(change(save, (mine) => wear(mine, 9)).problem.kind, 'gone');
  save = ok(change(save, (mine) => { dropLivery(mine, 1); })); assert.equal(liveryOf(save, 6).name, 'Livery 2'); save = ok(change(save, (mine) => { dropLivery(mine, 2); })); assert.equal(liveryOf(save, 6), null); assert.ok(isUsableSave(save, 1, world));
});
test('names are given once and fit, and there is a most of everything', () => {
  let save = withOne(); save = ok(change(save, (mine) => addLivery(world, mine, 'Livery'))); const wrong = (name) => change(save, (mine) => nameLivery(world, mine, 2, name)).problem?.kind;
  assert.equal(wrong('livery 1'), 'taken'); assert.equal(wrong('  '), 'name'); assert.equal(wrong('x'.repeat(rules.most.name + 1)), 'name'); save = ok(change(save, (mine) => nameLivery(world, mine, 2, ` ${'x'.repeat(rules.most.name)} `))); assert.equal(save.brand.liveries[1].name.length, rules.most.name);
  while (save.brand.liveries.length < rules.most.liveries) save = ok(change(save, (mine) => addLivery(world, mine, mine.liveries[1].name, 2))); assert.equal(new Set(save.brand.liveries.map((l) => l.name)).size, rules.most.liveries); assert.ok(isUsableSave(save, 1, world)); assert.equal(change(save, (mine) => addLivery(world, mine, 'Livery')).problem.kind, 'full');
});
test('a painting goes on its own kind of aircraft, two liveries can share it, and it is thrown away when nothing wears it', () => {
  let save = withOne(); assert.deepEqual(Object.keys(save.brand.liveries[0].painted), [first]); assert.ok(isUsableSave(save, 1, world)); assert.equal(painted(save, 1, 'no-such-type').problem.kind, 'design'); assert.equal(painted(save, 1, second, { tones: ['red'] }).problem.kind, 'design');
  save = ok(change(save, (mine) => addLivery(world, mine, 'Livery', 1))); assert.equal(Object.keys(save.brand.art).length, 1); save = ok(painted(save, 2, first, picture(8))); assert.equal(Object.keys(save.brand.art).length, 2); assert.notEqual(save.brand.liveries[0].painted[first].picture, save.brand.liveries[1].painted[first].picture);
  save = ok(change(save, (mine) => { cleanPlane(mine, 1, first); })); assert.equal(Object.keys(save.brand.art).length, 1); save = ok(change(save, (mine) => { dropLivery(mine, 2); })); assert.deepEqual(save.brand.art, {}); assert.ok(isUsableSave(save, 1, world));
  const [type] = Object.keys(world.freighters.types); assert.ok(isUsableSave(ok(painted(save, 1, freighterDrawing(type))), 1, world));
});
test('a new painting is shown just as it was painted, and one from before that keeps the look it had', () => {
  const save = withOne(); assert.equal(save.brand.liveries[0].painted[first].whole, true); for (const whole of [false, true]) { const s = copy(save); s.brand.liveries[0].painted[first].whole = whole; assert.ok(isUsableSave(s, 1, world)); assert.equal(bringForward(s, world).brand.liveries[0].painted[first].whole, whole); }
});
test('the picture that stands for an airline is its first painted aircraft, or its first one, or none at all', () => {
  const fleet = [plane(1, second), plane(2, first), plane(3, first)], shown = (save) => pictureOfFleet(world, { ...save, fleet }).match(/VH-TS\d/)?.[0];
  assert.equal(pictureOfFleet(world, blank()), ''); assert.equal(shown(blank()), 'VH-TS1'); assert.equal(shown(ok(change(blank(), (mine) => addLivery(world, mine, 'Livery')))), 'VH-TS1'); assert.equal(shown(withOne()), 'VH-TS2');
});
test('paintings share one amount of room, and one too many changes nothing', () => {
  const size = rules.most.artLetters - 'data:image/webp;base64,'.length, fits = Math.floor(rules.most.artAll / rules.most.artLetters), types = world.planes.types.filter((t) => world.aircraftTypes.types.some((x) => x.id === t.id)).map((t) => t.id); let save = withOne(); save = ok(change(save, (mine) => { cleanPlane(mine, 1, first); }));
  for (const type of types.slice(0, fits)) save = ok(painted(save, 1, type, picture(size))); assert.ok(isUsableSave(save, 1, world)); const full = painted(save, 1, types[fits], picture()); assert.equal(full.problem.kind, 'art'); assert.equal(full.save, save); assert.equal(painted(save, 1, types[0], picture(size + 4)).problem?.kind ?? (isUsableSave(painted(save, 1, types[0], picture(size + 4)).save, 1, world) ? null : 'refused'), 'art');
});
test("the airline's colour comes from what its fleet wears, and a grey one leaves it alone", () => {
  const save = withOne(), as = (tones) => { const s = copy(save); s.brand.liveries[0].painted[first].tones = tones; return colourFrom(world, s); }; assert.equal(as([rules.unpainted, '#c8102e', '#0f8bc4']), '#c8102e'); assert.equal(as([rules.unpainted, '#777777']), '#07402f'); assert.equal(colourFrom(world, blank()), '#07402f');
});
// An airline saved with the old designs in it: fn changes what was saved, before it is opened.
const plane = (id, type, more) => ({ id, registration: `VH-TS${id}`, type, ...more }), opened = (fn = () => {}) => { const before = { ...blank(), brand: copy(old) }; fn(before.brand, before); assert.ok(isUsableSave(before, 1, world)); const after = bringForward(copy(before), world); assert.ok(isUsableSave(after, 1, world)); return after; };
const paintedOn = (b, id, drawing = first) => { b.art = { a1: picture().data }; b.liveries.find((l) => l.id === id).painted = { [drawing]: { picture: 'a1', dark: true, tones: ['#112233'] } }; };
test('liveries that were only designs made in the game go, and their aircraft are plain white', () => {
  const save = opened((b, all) => { all.airline.logo = `data:image/png;base64,${'A'.repeat(8)}`; all.company = {}; }); assert.deepEqual(save.brand, { liveries: [], next: old.next, fleet: null, own: {}, art: {} }); assert.equal(save.airline.colour, '#07402f'); assert.ok(save.airline.logo);
  const drawn = wearsNow(world, save, plane(1, first)); assert.match(drawn, /VH-TS1/); assert.doesNotMatch(drawn, /Test Air|<path|<g /); assert.equal(isPainted(world, save, plane(1, first)), false); assert.deepEqual(bringForward(copy(save), world).brand, save.brand);
});
test('a livery with paintings keeps them, its name and who wears it, and loses its design', () => {
  const save = opened((b) => { paintedOn(b, 1); b.liveries[0].registration = { show: true, colour: '#cc0000' }; }), { liveries: [one, ...rest], fleet, own } = save.brand; assert.equal(rest.length, 0); assert.deepEqual(Object.keys(one).sort(), ['id', 'name', 'painted', 'registration']); assert.deepEqual([one.id, one.name, fleet, own], [1, old.liveries[0].name, 1, {}]);
  assert.match(wearsNow(world, save, plane(1, first)), /data:image/); const other = wearsNow(world, save, plane(2, second)); assert.match(other, /VH-TS2/); assert.match(other, /#cc0000/); assert.doesNotMatch(other, /data:image|<path/);
});
test('one aircraft with a design of its own goes back to what the fleet wears, and one with a painting keeps it', () => {
  const [[special, id]] = Object.entries(old.own), gone = opened((b) => { paintedOn(b, 1); }); assert.equal(liveryOf(gone, special).id, 1); const kept = opened((b) => { paintedOn(b, id); }); assert.equal(kept.brand.fleet, null); assert.equal(liveryOf(kept, special).id, id); assert.equal(liveryOf(kept, Number(special) + 1), null);
  // It can be taken off again while the fleet wears nothing, and the next new livery is the fleet's.
  const off = ok(change(kept, (mine) => wear(mine, null, special))); assert.equal(liveryOf(off, special), null); assert.equal(ok(change(kept, (mine) => addLivery(world, mine, 'Livery'))).brand.fleet, old.next);
});
test('a converted freighter in an old design is a white freighter, and keeps a painting of its own', () => {
  const [type] = Object.keys(world.freighters.types), drawing = freighterDrawing(type), craft = plane(3, type, { freighter: true }); assert.match(wearsNow(world, opened(), craft), new RegExp(`${drawing}-small.webp`)); assert.doesNotMatch(wearsNow(world, opened(), craft), /data:image/); assert.match(wearsNow(world, opened((b) => { paintedOn(b, 1, drawing); }), craft), /data:image/);
});
test('an empty livery made on the Liveries page stays, whether or not it was saved with the old parts', () => {
  const save = opened((b) => { b.liveries = [{ id: 1, name: 'Livery 1', painted: {}, pieces: [], paint: { body: rules.white, fin: rules.white } }, { id: 2, name: 'Livery 2', painted: {} }, { id: 3, name: 'Red Tail', painted: {}, pieces: [], paint: { body: rules.white, fin: '#cc0000' } }]; b.own = {}; }); assert.deepEqual(save.brand.liveries, [{ id: 1, name: 'Livery 1', painted: {} }, { id: 2, name: 'Livery 2', painted: {} }]); assert.equal(save.brand.fleet, 1);
});
test('a save from before liveries still opens, and one with a bad livery is refused', () => {
  const none = blank(); delete none.brand; assert.ok(isUsableSave(none, 1, world)); assert.equal(bringForward(none, world).brand.fleet, null);
  const save = withOne(); save.brand.liveries[0].registration = { show: true, colour: '#cc0000' }; const bad = (from, fn) => { const s = copy(from); fn(s.brand); return isUsableSave(s, 1, world); }; assert.ok(bad(save, () => {}));
  for (const fn of [(b) => { b.fleet = 9; }, (b) => { b.own = { 1: 9 }; }, (b) => { b.liveries[0].painted[first].picture = 'a9'; }, (b) => { b.liveries[0].painted[first].whole = 'yes'; }, (b) => { b.liveries[0].registration.colour = 'red'; }, (b) => { b.liveries[0].registration = { show: 1, colour: null }; }, (b) => { b.art.a1 = 'https://example.com/a.png'; }]) assert.equal(bad(save, fn), false, String(fn));
});
test('every type in the game, and every aircraft that can be made a freighter, has a white plane to paint', () => {
  for (const { id } of typesNow(world)) { const plane = world.planes.types.find((t) => t.id === id), drawn = plane?.like ? world.planes.types.find((t) => t.id === plane.like) : plane; assert.ok(drawn, id); assert.ok(drawn.fin && drawn.wing && Number.isFinite(drawn.reg + drawn.tail[0]) && drawn.low > drawn.top, id); for (const end of ['', '-small']) assert.ok(existsSync(new URL(`../assets/planes/${drawn.id}${end}.webp`, import.meta.url)), id + end); }
  const drawn = new Set(world.planes.types.map((t) => t.id)); for (const type of Object.keys(world.freighters.types)) assert.ok(drawn.has(freighterDrawing(type)), type);
});

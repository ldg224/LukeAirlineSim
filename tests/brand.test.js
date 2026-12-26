// Liveries: what is saved, what aircraft wear, that old designs keep their look, and that every type can be painted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { json, world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { act } from '../sim/live.js';
import { pictureOfFleet } from '../app/aircraft-picture.js';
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
  const plane = (id, type) => ({ id, registration: `VH-TS${id}`, type }), fleet = [plane(1, second), plane(2, first), plane(3, first)], shown = (save) => pictureOfFleet(world, { ...save, fleet }).match(/VH-TS\d/)?.[0];
  assert.equal(pictureOfFleet(world, blank()), ''); assert.equal(shown(blank()), 'VH-TS1'); assert.equal(shown(ok(change(blank(), (mine) => addLivery(world, mine, 'Livery')))), 'VH-TS1'); assert.equal(shown(withOne()), 'VH-TS2');
});
test('paintings share one amount of room, and one too many changes nothing', () => {
  const size = rules.most.artLetters - 'data:image/webp;base64,'.length, fits = Math.floor(rules.most.artAll / rules.most.artLetters), types = world.planes.types.filter((t) => world.aircraftTypes.types.some((x) => x.id === t.id)).map((t) => t.id); let save = withOne(); save = ok(change(save, (mine) => { cleanPlane(mine, 1, first); }));
  for (const type of types.slice(0, fits)) save = ok(painted(save, 1, type, picture(size))); assert.ok(isUsableSave(save, 1, world)); const full = painted(save, 1, types[fits], picture()); assert.equal(full.problem.kind, 'art'); assert.equal(full.save, save); assert.equal(painted(save, 1, types[0], picture(size + 4)).problem?.kind ?? (isUsableSave(painted(save, 1, types[0], picture(size + 4)).save, 1, world) ? null : 'refused'), 'art');
});
test("the airline's colour comes from what its fleet wears, and a grey one leaves it alone", () => {
  const save = withOne(), as = (tones) => { const s = copy(save); s.brand.liveries[0].painted[first].tones = tones; return colourFrom(world, s); }; assert.equal(as([rules.unpainted, '#c8102e', '#0f8bc4']), '#c8102e'); assert.equal(as([rules.unpainted, '#777777']), '#07402f'); assert.equal(colourFrom(world, blank()), '#07402f');
});
test('designs from before painting moved out of the game keep the colours, lettering and symbol they had', () => {
  const before = { ...blank(), brand: copy(old) }; assert.ok(isUsableSave(before, 1, world)); const { brand } = bringForward(copy(before), world), [one] = brand.liveries; assert.ok(isUsableSave({ ...before, brand }, 1, world));
  assert.deepEqual(Object.keys(brand).sort(), ['art', 'fleet', 'liveries', 'next', 'own', 'pictures']); assert.equal(brand.liveries.length, old.liveries.length); assert.deepEqual([brand.fleet, brand.own], [old.fleet, old.own]); assert.equal(one.paint.fin, '#07402f'); assert.equal(one.paint.tips, old.second); assert.equal(one.lettering, old.lettering); assert.equal(one.symbol, old.mark.symbol);
  for (const [i, l] of brand.liveries.entries()) { assert.ok([...Object.values(l.paint), ...l.pieces.map((p) => p.colour)].every((c) => c.startsWith('#')), l.name); assert.deepEqual(l.pieces.map(({ colour, ...p }) => p), old.liveries[i].pieces.map(({ colour, ...p }) => p)); }
  // A new colour for the airline, or opening it again, changes none of them.
  assert.deepEqual(bringForward(copy({ ...before, brand, airline: { ...before.airline, colour: '#c8102e' } }), world).brand, copy(brand));
});
test('a save from before liveries still opens, and one with a bad livery is refused', () => {
  const none = blank(); delete none.brand; assert.ok(isUsableSave(none, 1, world)); assert.equal(bringForward(none, world).brand.fleet, null);
  const save = withOne(); save.brand.liveries[0].registration = { show: true, colour: '#cc0000' }; const bad = (from, fn) => { const s = copy(from); fn(s.brand); return isUsableSave(s, 1, world); }; assert.ok(bad(save, () => {}));
  for (const fn of [(b) => { b.fleet = 9; }, (b) => { b.own = { 1: 9 }; }, (b) => { b.liveries[0].paint.body = '"><script>'; }, (b) => { b.liveries[0].painted[first].picture = 'a9'; }, (b) => { b.liveries[0].painted[first].whole = 'yes'; }, (b) => { b.liveries[0].registration.colour = 'red'; }, (b) => { b.liveries[0].registration = { show: 1, colour: null }; }, (b) => { b.art.a1 = 'https://example.com/a.png'; }]) assert.equal(bad(save, fn), false, String(fn));
  const before = { ...blank(), brand: copy(old) }; for (const fn of [(b) => { b.liveries[0].pieces[0].x = '1'; }, (b) => { b.liveries[0].pieces[0].shape = 'no'; }, (b) => { b.liveries[0].pieces[0].colour = 'constructor'; }, (b) => { b.pictures = { p1: 'https://example.com/a.png' }; }, (b) => { b.second = 'red'; }, (b) => { b.mark.symbol = 'no'; }, (b) => { b.lettering = 'no'; }]) assert.equal(bad(before, fn), false, String(fn));
});
test('every type in the game, and every aircraft that can be made a freighter, has a white plane to paint', () => {
  for (const { id } of typesNow(world)) { const plane = world.planes.types.find((t) => t.id === id), drawn = plane?.like ? world.planes.types.find((t) => t.id === plane.like) : plane; assert.ok(drawn, id); assert.ok(drawn.fin && drawn.wing && Number.isFinite(drawn.reg + drawn.tail[0]) && drawn.low > drawn.top, id); for (const end of ['', '-small']) assert.ok(existsSync(new URL(`../assets/planes/${drawn.id}${end}.webp`, import.meta.url)), id + end); }
  const drawn = new Set(world.planes.types.map((t) => t.id)); for (const type of Object.keys(world.freighters.types)) assert.ok(drawn.has(freighterDrawing(type)), type);
});

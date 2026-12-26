// Brand and liveries: what is saved, what aircraft wear, and that every type can be painted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { act } from '../sim/live.js';
import { typesNow } from '../sim/aircraft-market.js';
import { dropLivery, liveryOf, saveKit, saveLivery, useKit, wear, wearsKit } from '../sim/systems/brand.js';
const now = Date.UTC(2026, 11, 28, 2), rules = world.liveries, copy = (x) => JSON.parse(JSON.stringify(x));
const blank = () => bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, now, { economy: world.economy, version: 1 }), world);
const change = (save, fn) => act(save, now, world, 'brand', fn), ok = (done) => { assert.equal(done.problem, undefined); return done.save; };
const design = (name, more = {}) => ({ name, ...copy({ paint: rules.starts[0].paint, pieces: rules.starts[0].pieces }), ...more });

test('the first livery goes on the whole fleet, and one aircraft can wear another', () => {
  let save = blank(); assert.equal(liveryOf(save, 1), null); save = ok(change(save, (mine) => saveLivery(world, mine, design('One')))); save = ok(change(save, (mine) => saveLivery(world, mine, design('Two'))));
  assert.equal(liveryOf(save, 1).name, 'One'); save = ok(change(save, (mine) => wear(mine, 2, 5))); assert.equal(liveryOf(save, 5).name, 'Two'); assert.equal(liveryOf(save, 6).name, 'One'); assert.ok(isUsableSave(save, 1, world));
  assert.equal(liveryOf(ok(change(save, (mine) => wear(mine, 1, 5))), 5).name, 'One'); assert.equal(liveryOf(ok(change(save, (mine) => wear(mine, 2))), 6).name, 'Two');
  save = ok(change(save, (mine) => { dropLivery(mine, 1); })); assert.equal(liveryOf(save, 6).name, 'Two'); save = ok(change(save, (mine) => { dropLivery(mine, 2); })); assert.equal(liveryOf(save, 6), null); assert.ok(isUsableSave(save, 1, world));
});
test('names are given once, saving again changes the same livery, and pictures nobody uses are thrown away', () => {
  let save = ok(change(blank(), (mine) => saveLivery(world, mine, design('One')))); const wrong = (d) => change(save, (mine) => saveLivery(world, mine, d)).problem?.kind;
  assert.equal(wrong(design('one')), 'taken'); assert.equal(wrong(design('  ')), 'name'); assert.equal(wrong(design('Two', { paint: { body: 'red' } })), 'design');
  const picture = { kind: 'picture', picture: 'p1', on: 'body', x: 50, y: 50, size: 60, turn: 0, colour: 'main' }, data = { p1: 'data:image/png;base64,AAAA' }; assert.equal(wrong(design('Two', { pieces: [picture] })), 'design');
  save = ok(change(save, (mine) => saveLivery(world, mine, { ...design('One', { pieces: [picture] }), id: 1 }, { pictures: data }))); assert.equal(save.brand.liveries.length, 1); assert.deepEqual(save.brand.pictures, data); assert.ok(isUsableSave(save, 1, world));
  assert.deepEqual(ok(change(save, (mine) => saveLivery(world, mine, { ...design('One'), id: 1 }))).brand.pictures, {});
});
test('a plane painted in another program goes on its own type, and is thrown away with it', () => {
  const art = { a1: 'data:image/webp;base64,AAAA' }, own = (type) => design('One', { painted: { [type]: { picture: 'a1', dark: true, tones: ['#112233'] } } }), type = world.planes.types[0].id; assert.equal(change(blank(), (mine) => saveLivery(world, mine, own('no-such-type'), { art })).problem.kind, 'design'); assert.equal(change(blank(), (mine) => saveLivery(world, mine, own(type))).problem.kind, 'design');
  const save = ok(change(blank(), (mine) => saveLivery(world, mine, own(type), { art }))); assert.deepEqual(save.brand.art, art); assert.ok(isUsableSave(save, 1, world)); assert.deepEqual(ok(change(save, (mine) => saveLivery(world, mine, { ...design('One'), id: 1 }))).brand.art, {});
  const many = Object.fromEntries([...Array(rules.most.art + 1)].map((_, i) => [`a${i}`, art.a1])), painted = Object.fromEntries(Object.keys(many).map((picture, i) => [world.planes.types[i].id, { picture, dark: null, tones: ['#112233'] }])); assert.equal(change(blank(), (mine) => saveLivery(world, mine, design('One', { painted }), { art: many })).problem.kind, 'art');
});
test('a kit brings back the whole look, and aircraft with their own livery keep it', () => {
  let save = ok(change(blank(), (mine) => saveLivery(world, mine, design('One')))); save = ok(change(save, (mine) => saveLivery(world, mine, design('Two')))); save = ok(change(save, (mine, all) => { all.airline = { ...all.airline, logo: 'data:image/png;base64,AAAA' }; return saveKit(world, mine, all.airline, 'Old'); }));
  const [kit] = save.brand.kits; assert.ok(wearsKit(save, kit)); assert.equal(change(save, (mine, all) => saveKit(world, mine, all.airline, 'old')).problem.kind, 'taken');
  save = ok(change(save, (mine, all) => { all.airline = { ...all.airline, colour: '#112233', logo: undefined }; mine.second = '#445566'; mine.lettering = rules.letterings[1].id; wear(mine, 2); wear(mine, 1, 7); })); assert.ok(!wearsKit(save, kit)); assert.ok(isUsableSave(save, 1, world));
  save = ok(change(save, (mine, all) => { all.airline = { ...all.airline }; wear(mine, 2, 7); useKit(mine, all.airline, kit.id); })); assert.ok(wearsKit(save, kit)); assert.equal(save.airline.colour, '#07402f'); assert.ok(save.airline.logo); assert.equal(liveryOf(save, 9).name, 'One');
  save = ok(change(save, (mine) => { dropLivery(mine, 1); })); assert.ok(isUsableSave(save, 1, world)); const bad = copy(save); bad.brand.kits[0].main = 'red'; assert.equal(isUsableSave(bad, 1, world), false);
});
test('a save from before liveries still opens, and one with a bad livery is refused', () => {
  const old = blank(); delete old.brand; assert.ok(isUsableSave(old, 1, world)); assert.equal(bringForward(old, world).brand.fleet, null);
  const save = ok(change(blank(), (mine) => saveLivery(world, mine, design('One')))), bad = (fn) => { const s = copy(save); fn(s.brand); return isUsableSave(s, 1, world); }; assert.ok(bad(() => {}));
  for (const fn of [(b) => { b.fleet = 9; }, (b) => { b.own = { 1: 9 }; }, (b) => { b.liveries[0].paint.body = '"><script>'; }, (b) => { b.liveries[0].pieces[0].x = '1'; }, (b) => { b.liveries[0].pieces[0].shape = 'no'; }, (b) => { b.pictures = { p1: 'https://example.com/a.png' }; }, (b) => { b.second = 'red'; }, (b) => { b.mark = { symbol: 'no', back: 'fin', colour: 'main', backColour: 'main' }; }, (b) => { b.lettering = 'no'; }]) assert.equal(bad(fn), false, String(fn));
});
test('every type in the game can be painted, and every ready design is a sound one', () => {
  for (const { id } of typesNow(world)) { const plane = world.planes.types.find((t) => t.id === id), drawn = plane?.like ? world.planes.types.find((t) => t.id === plane.like) : plane; assert.ok(drawn, id); assert.ok(drawn.fin && drawn.wing && Number.isFinite(drawn.reg + drawn.tail[0]) && drawn.low > drawn.top, id); for (const end of ['', '-small']) assert.ok(existsSync(new URL(`../assets/planes/${drawn.id}${end}.webp`, import.meta.url)), id + end); }
  for (const start of rules.starts) assert.equal(change(blank(), (mine) => saveLivery(world, mine, { ...copy(start), id: undefined })).problem, undefined, start.name);
  for (const id of rules.shown) assert.ok(world.planes.types.some((t) => t.id === id), id);
});
test('every aircraft that can be made a freighter has a freighter drawing', () => {
  const drawn = new Set(world.planes.types.map((t) => t.id)); for (const type of Object.keys(world.freighters.types)) assert.ok(drawn.has(`${type}-freighter`), type);
});

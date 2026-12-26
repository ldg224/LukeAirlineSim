// Brand and liveries: what is saved, what aircraft wear, and that every type can be painted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { act } from '../sim/live.js';
import { typesNow } from '../sim/aircraft-market.js';
import { dropLivery, liveryOf, saveLivery, wear } from '../sim/systems/brand.js';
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
  let save = ok(change(blank(), (mine) => saveLivery(world, mine, design('One')))); const wrong = (d, pictures) => change(save, (mine) => saveLivery(world, mine, d, pictures)).problem?.kind;
  assert.equal(wrong(design('one')), 'taken'); assert.equal(wrong(design('  ')), 'name'); assert.equal(wrong(design('Two', { paint: { body: 'red' } })), 'design');
  const picture = { kind: 'picture', picture: 'p1', on: 'body', x: 50, y: 50, size: 60, turn: 0, colour: 'main' }, data = { p1: 'data:image/png;base64,AAAA' }; assert.equal(wrong(design('Two', { pieces: [picture] })), 'design');
  save = ok(change(save, (mine) => saveLivery(world, mine, { ...design('One', { pieces: [picture] }), id: 1 }, data))); assert.equal(save.brand.liveries.length, 1); assert.deepEqual(save.brand.pictures, data); assert.ok(isUsableSave(save, 1, world));
  assert.deepEqual(ok(change(save, (mine) => saveLivery(world, mine, { ...design('One'), id: 1 }))).brand.pictures, {});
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

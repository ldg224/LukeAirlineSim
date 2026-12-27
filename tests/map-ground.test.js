// The detailed map under every map: reading its pieces, what is drawn and how wide, and moving from one place to another.
import test from 'node:test';
import assert from 'node:assert/strict';
import { json, text, world } from './load.js';
import { AREA, LINE, POINT, readTile } from '../app/map-tile.js';
import { ruleFor, sortPiece, widthAt } from '../app/map-paint.js';
import { frameOf } from '../app/map-ground.js';
import { createHelper } from '../app/map-helper.js';
import { flight } from '../app/map-view.js';
import { ownName, projection, shortName } from '../app/map.js';
import { flatX, flatY } from '../app/gatemap.js';

const settings = json('config/settings.json'), style = json('data/map-ground.json'), { map } = settings;
// A small piece of map, packed the way the real ones are.
const number = (n) => { const out = []; do { out.push((n % 128) + (n >= 128 ? 128 : 0)); n = Math.floor(n / 128); } while (n); return out; }, twist = (n) => (n < 0 ? -2 * n - 1 : 2 * n);
const field = (id, bytes) => [...number(id * 8 + 2), ...number(bytes.length), ...bytes], plain = (id, n) => [...number(id * 8), ...number(n)], letters = (s) => [...new TextEncoder().encode(s)];
const shape = ({ kind, tags = [], path }) => field(2, [...field(2, tags.flatMap(number)), ...plain(3, kind), ...field(4, path.flatMap(number))]);
const layer = (name, shapes, keys, values) => field(3, [...field(1, letters(name)), ...shapes.flatMap(shape), ...keys.flatMap((k) => field(3, letters(k))), ...values.flatMap((v) => field(4, typeof v === 'number' ? plain(4, v) : field(1, letters(v)))), ...plain(5, 4096)]);
const square = [9, twist(100), twist(200), 26, twist(50), 0, 0, twist(50), twist(-50), 0, 15], dot = (x, y) => [9, twist(x), twist(y)];
const piece = new Uint8Array([
  ...layer('water', [{ kind: AREA, tags: [0, 0], path: square }], ['class'], ['ocean']),
  ...layer('transportation', [{ kind: LINE, tags: [0, 0], path: [9, twist(-20), twist(300), 10, twist(4000), 0] }, { kind: LINE, tags: [0, 1], path: [9, 0, 0, 10, 2, 2] }], ['class'], ['motorway', 'ferry']),
  ...layer('place', [{ kind: POINT, tags: [0, 0, 1, 1, 2, 2], path: dot(2048, 1024) }, { kind: POINT, tags: [0, 0, 1, 3], path: dot(-300, 10) }], ['class', 'name', 'rank'], ['town', 'Sunbury', 7, 'Next Door']),
]);
class Pen { said = []; moveTo(x, y) { this.said.push(['to', x, y]); } lineTo(x, y) { this.said.push(['line', x, y]); } closePath() { this.said.push(['close']); } }

test('a piece of the map is read shape by shape, in its own units', () => {
  const found = []; readTile(piece, new Set(['water', 'transportation']), (s) => { const pen = new Pen(); s.walk(pen); found.push([s.layer, s.kind, s.say('class'), s.say('nothing'), pen.said]); });
  assert.equal(found.length, 3); assert.deepEqual(found[0], ['water', AREA, 'ocean', undefined, [['to', 100, 200], ['line', 150, 200], ['line', 150, 250], ['line', 100, 250], ['close']]]); assert.deepEqual(found[1][4], [['to', -20, 300], ['line', 3980, 300]]);
});
test('a piece is sorted by the rules, and only gives the names inside it', () => {
  const { across, paths, names } = sortPiece(piece, style, () => new Pen()); assert.equal(across, 4096);
  assert.deepEqual([...paths.keys()].map((n) => [style.rules[n].in, style.rules[n].is]), [['water', undefined], ['transportation', ['motorway']]]); assert.deepEqual(names, [{ name: 'Sunbury', kind: 'town', rank: 7, at: [0.5, 0.25] }]);
  const line = (is, more = {}) => ruleFor(style.rules, { layer: 'boundary', kind: LINE, say: (k) => ({ admin_level: is, ...more })[k] }); assert.ok(line(4) >= 0); assert.equal(line(6), -1); assert.equal(line(4, { maritime: 1 }), -1);
});
test('every colour the map asks for is in the shared colours, light and dark, and every line grows as you come closer', () => {
  const css = text('styles/tokens.css'), dark = css.slice(css.indexOf('[data-theme="dark"] {')), asked = new Set([...style.rules.map((r) => r.fill ?? r.line), style.coast.fill, style.coast.states, style.coast.countries]);
  for (const name of asked) assert.ok(map.ground.colours.includes(name), name); for (const name of map.ground.colours) assert.ok(css.includes(`--${name}:`) && dark.includes(`--${name}:`), name); for (const name of map.colours) assert.ok(css.includes(`--${name}:`), name);
  for (const r of style.rules) if (r.line) { for (let z = map.ground.from; z < map.ground.closest; z += 0.5) assert.ok(widthAt(r.wide, z + 0.5) >= widthAt(r.wide, z), `${r.in} ${r.is}`); } else assert.ok(r.fill);
  assert.equal(widthAt([[10, 1], [12, 4]], 11), 2); assert.equal(widthAt([[10, 1], [12, 4]], 5), 1); assert.equal(widthAt([[10, 1], [12, 4]], 20), 4);
});
test('the detailed map lies exactly under the game’s own', () => {
  const to = projection(map), frame = frameOf(map), closest = 2 ** map.ground.closest * map.ground.tilePx;
  // Never out by more than a runway's width, even in a corner of the region.
  for (const a of world.airports) { const lon = to.unwrap(a.lon), x = frame.left + to.x(lon) * frame.across, y = frame.top + to.y(a.lat) * frame.down; assert.ok(Math.abs(x - flatX(lon)) * closest < 1, a.iata); assert.ok(Math.abs(y - flatY(a.lat)) * closest < 1, a.iata); }
});
test('close in, the four airports around Melbourne stand clearly apart, and each has a name of its own', () => {
  const to = projection(map), four = world.airports.filter((a) => ['YMMB', 'YMEN', 'YMAV', 'YMML'].includes(a.icao)); assert.equal(four.length, 4); assert.equal(new Set(four.map(ownName)).size, 4); assert.ok(four.every((a) => !/airport/i.test(ownName(a))));
  // All four on a phone's screen, well clear of each other's names.
  const xs = four.map((a) => to.x(a.lon)), ys = four.map((a) => to.y(a.lat)), k = (390 - 2 * 40) / (Math.max(...xs) - Math.min(...xs)); for (let i = 0; i < 4; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(xs[i] - xs[j], ys[i] - ys[j]) * k > 2 * map.labelPx); assert.ok(k < (map.ground.tilePx * 2 ** map.ground.closest) / (to.perDeg * 360));
  assert.equal(shortName({ city: 'Cebu City/Lapu-Lapu City', name: '' }), 'Cebu City');
});
test('gliding from one place to another starts and ends where it should, and rises to see the way', () => {
  for (const [from, to] of [[{ x: 0, y: 0, w: 1 }, { x: 500, y: 200, w: 2 }], [{ x: 3, y: 4, w: 10 }, { x: 3, y: 4, w: 1 }], [{ x: 0, y: 0, w: 50 }, { x: 10, y: 0, w: 50 }]]) { const road = flight(from, to), near = (p, q) => { for (const k of ['x', 'y', 'w']) assert.ok(Math.abs(p[k] - q[k]) < 1e-6 * Math.max(1, Math.abs(q[k])), `${k} ${p[k]} ${q[k]}`); }; near(road.at(0), from); near(road.at(1), to); assert.ok(road.long > 0); }
  assert.ok(flight({ x: 0, y: 0, w: 1 }, { x: 500, y: 0, w: 1 }).at(1 / 2).w > 100);
});
test('with no address in the settings, or nobody answering, the plain coastline is drawn', async () => {
  // The first square may only stand in while the real one is asked for, so each round waits for the last one: nothing is still at work when these are put back.
  const kept = [globalThis.fetch, globalThis.OffscreenCanvas, globalThis.Path2D], asked = [], pen = new Proxy({}, { get: () => () => pen, set: () => true });
  globalThis.OffscreenCanvas = class { getContext() { return pen; } }; globalThis.Path2D = Pen; globalThis.fetch = async (url) => { asked.push(url); if (String(url).startsWith('https:')) throw new Error('no internet'); return { ok: true, json: async () => json(url) }; };
  try {
    for (const source of [undefined, map.ground.source]) {
      asked.length = 0; let finish; const given = [], last = new Promise((done) => { finish = done; }), hear = createHelper((square) => { given.push(square); if (!square.waits) finish(); }); hear({ start: { style: map.ground.drawing, outline: 'assets/map/outline.json', frame: frameOf(map), dots: 1, rules: { ...map.ground, source } } }); hear({ colours: Object.fromEntries(map.ground.colours.map((c) => [c, 'x'])), paint: 1 });
      hear({ want: [{ key: 'a', z: 10, i: 924, j: 628, px: 512, plain: false, bare: true }] }); await last; hear({ want: [] }); assert.ok(given.every((square) => !square.real)); assert.deepEqual(given.map((square) => square.waits), source ? [true, false] : [false]); assert.equal(asked.some((url) => String(url).startsWith('https:')), Boolean(source));
    }
  } finally { [globalThis.fetch, globalThis.OffscreenCanvas, globalThis.Path2D] = kept; }
});

// The cabin builder, both parts of it, with every layout a player or an airline can have. A small stand-in takes the place of the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { json, world as data } from './load.js';
import { formats } from '../app/dom.js';
import { showEditor } from '../app/views/editor.js';
import { airlinesIn } from '../sim/airlines.js';
import { find } from '../sim/cabin.js';
import { cabinOf } from '../sim/rival-planes.js';

const world = { ...data, settings: json('config/settings.json') }, cat = world.cabin, fmt = formats(world.settings.locale, world.economy.currency, world.settings.shortMoney);
const part = () => ({ innerHTML: '', textContent: '', value: '', dataset: {}, disabled: false, style: { setProperty() {} }, setAttribute() {}, addEventListener() {}, focus() {}, matches: () => false });
function open(design) {
  const parts = new Map(), on = {}, root = { innerHTML: '', contains: () => false, querySelectorAll: () => [], querySelector: (s) => { if (!parts.has(s)) parts.set(s, part()); return parts.get(s); }, addEventListener: (kind, run) => { on[kind] = run; }, removeEventListener() {} };
  globalThis.document = { activeElement: part(), getElementById: part };
  showEditor(root, { world, fmt, keep() {}, refreshMenu() {}, isPhone: () => false, save: { seats: { favourites: [] } } }, design);
  const press = (dataset) => { const b = { dataset }; on.click({ target: { closest: (s) => (s === 'button' ? b : null) } }); }, choose = (dataset, value) => on.change({ target: { dataset, value } });
  return { press, choose, html: () => parts.get('[data-controls]').innerHTML };
}
const places = (html) => [...html.matchAll(/data-place="([^"]+)" aria-expanded="(\w+)">.*?<b>(.*?)<\/b>/g)].map(([, key, opened, now]) => ({ key, opened: opened === 'true', now }));
// Opens both parts and presses every Change, there and back. Each place must say what is chosen, and offer it.
function tryAll(design, name) {
  const page = open(structuredClone(design)); assert.match(page.html(), /data-card="0"/, name);
  page.press({ tab: 'onboard' }); const all = places(page.html()), walls = design.cabins.filter((c, i, list) => list.findIndex((x) => (x.deck ?? 0) === (c.deck ?? 0)) !== i).length;
  assert.ok(all.length >= (design.upper ? 5 : 3) && all.length <= (design.upper ? 5 : 3) + walls, `${name}: ${all.length} places`);
  for (const { key, now } of all) {
    page.press({ place: key }); const html = page.html(); assert.deepEqual(places(html).filter((x) => x.opened).map((x) => x.key), [key], `${name}: ${key} opens on its own`);
    const picked = html.match(/<fieldset>.*?<\/fieldset>/s)[0].match(/checked>.*?<b>(.*?)<\/b>/s); if (picked) assert.equal(picked[1], now, `${name}: ${key} offers what is there now`);
    page.press({ place: key }); assert.equal(places(page.html()).filter((x) => x.opened).length, 0, `${name}: ${key} shuts`);
  }
  page.press({ tab: 'seating' }); assert.match(page.html(), /data-card="0"/, name); return all;
}
test('both parts of the builder open for every ready layout, and every place opens', () => { for (const s of cat.starts) tryAll({ ...s, id: 1 }, `${s.aircraft} ${s.name}`); });
test('and for the cabins of every other airline', () => { for (const airline of airlinesIn(world)) for (const type of airline.types) { const c = cabinOf(world, airline, type); if (c) tryAll({ id: 1, name: airline.name, aircraft: type, ...c.design }, `${airline.id} ${type}`); } });
test('a wall between two cabins is a choice like any other: it can be shown, swapped for a food space and put back', () => {
  const saved = structuredClone(cat.starts.find((s) => s.cabins.length > 1 && s.cabins.slice(1).every((c) => !c.before) && cat.between.some((b) => b.for.includes(s.aircraft)))), wall = tryAll({ ...saved, id: 1 }, 'a wall').find((x) => x.key === 'before-1'); assert.equal(wall.now, 'Dividing Wall');
  const page = open(saved), space = cat.between.find((b) => b.for.includes(saved.aircraft)), now = () => places(page.html()).find((x) => x.key === 'before-1').now; page.press({ tab: 'onboard' });
  page.choose({ space: 'before', at: '1' }, space.id); assert.equal(now(), space.name); assert.equal(saved.cabins[1].before, space.id);
  page.choose({ space: 'before', at: '1' }, ''); assert.equal(now(), 'Dividing Wall'); assert.ok(!saved.cabins[1].before); assert.equal(find(world.aircraft, saved.aircraft).id, saved.aircraft);
});

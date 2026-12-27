// The guided tours point at real buttons, so a button that is renamed or a page that goes fails here first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world, text, files } from './load.js';
import { isAt, stopsFor } from '../app/tour.js';
import { stepsDone } from '../sim/summary.js';

const { tours } = world.tours, pages = (items) => items.flatMap((x) => (x.holds ? pages(x.holds) : [x.page])), menu = pages(world.menu), all = files('app/', '.js');
// A page's own file and the ones it is built from.
const code = (page) => { const found = new Set([`app/views/${page}.js`]); for (const f of found) for (const [, name] of text(f).matchAll(/from '\.\.?\/([\w./-]+)'/g)) { const used = all.find((x) => x.endsWith(`/${name.split('/').at(-1)}`)); if (used && name.split('/').at(-1) !== 'dom.js') found.add(used); } return [...found].map(text).join('\n'); };

test('every first step has a tour, and the step before it is a real one', () => {
  const steps = world.checklist.map((s) => s.id); assert.deepEqual(tours.map((t) => t.id), steps);
  for (const t of tours) { if (t.after) assert.ok(steps.indexOf(t.after) >= 0 && steps.indexOf(t.after) < steps.indexOf(t.id), t.id); assert.ok(t.stops[0].go, `${t.id} starts in the menu`); }
  assert.deepEqual(Object.keys(stepsDone({ fleet: [], cabins: [], milestones: {} })), steps);
});
test('every stop has words, a page in the menu, and marks that are really on it', () => {
  for (const { id, stops } of tours) for (const s of stops) {
    const name = `${id}: ${s.text}`, on = [s.on ?? s.go].flat(); assert.ok(s.text.endsWith('.'), name); assert.ok(!/\d/.test(s.text), `${name} has a figure in it`);
    for (const x of on) assert.ok(menu.includes(x.split('/')[0]), name);
    if (s.go) continue;
    const page = code(on[0].split('/')[0]), marks = [...s.find.matchAll(/\[(data-[\w-]+)/g), ...s.find.matchAll(/(?<![\w'])\.([a-z][\w-]*)/g), ...s.find.matchAll(/href\$='([^']+)'/g)].map((m) => m[1]);
    for (const m of marks) assert.ok(page.includes(m.replace(/^\//, '')), `${name} looks for ${m}`);
    if (s.around?.startsWith('[data-')) assert.ok(page.includes(s.around.slice(1, -1)), name);
  }
});
test('a tour follows the player from page to page', () => {
  const { stops } = tours[0], last = stops.length - 1;
  assert.deepEqual(stopsFor(stops, 0, ['dashboard']), [0]); assert.equal(stopsFor(stops, 0, ['used-market'])[0], 1);
  assert.equal(stopsFor(stops, 1, ['used-market', 'one'])[0], last, 'opening one passes over the stops before it');
  assert.equal(stopsFor(stops, last, ['used-market'])[0], last - 1, 'going back goes back a stop'); assert.deepEqual(stopsFor(stops, last, ['news']), [0], 'and wandering off points at the menu');
  const two = [{ go: 'cabins' }, { on: 'cabins/*', find: 'a' }, { go: 'aircraft' }, { on: 'aircraft', find: 'a' }], second = 2;
  assert.deepEqual(stopsFor(two, second, ['cabins', '1']), [second], 'the second page is asked for from the first'); assert.deepEqual(stopsFor(two, second + 1, ['news']), [second]);
  assert.ok(isAt(['a', 'a/*'], ['a', 'x']) && !isAt('a/*', ['a']) && !isAt('a', ['a', 'x']));
});

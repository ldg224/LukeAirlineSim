// The Guide's words match the game.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { world } from './load.js';
import { trail } from '../app/views/guide.js';

const topics = world.guide.groups.flatMap((g) => g.topics), menu = world.menu.items ?? world.menu;
test('every figure in the Guide is found, and none is typed in', () => {
  for (const t of topics.flatMap((x) => (x.afterReset ? [x, { ...x, ...x.afterReset }] : [x]))) for (const s of [...t.text, ...t.tips, ...(t.table?.rows.flat() ?? [])]) {
    for (const [, look, path] of s.matchAll(/\{(\w+):([\w.]+)\}/g)) { assert.ok(['n', 'money', 'percent'].includes(look), s); assert.ok(Number.isFinite(path.split('.').reduce((x, k) => x?.[k], world)), `${t.id}: ${path}`); }
    assert.doesNotMatch(s.replace(/\{[^}]*\}/g, '').replaceAll('$0', ''), /\d/, t.id);
  }
});
test('every page the Guide names is in the menu and made, and no topic is there twice', () => {
  assert.equal(new Set(topics.map((t) => t.id)).size, topics.length);
  for (const t of topics) for (const p of t.pages) { assert.ok(p === 'settings' || trail(menu, p), `${t.id}: ${p}`); assert.doesNotMatch(readFileSync(new URL(`../app/views/${p}.js`, import.meta.url), 'utf8'), /blank as show/, `${t.id}: ${p}`); }
});

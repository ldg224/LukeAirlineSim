// Tabs under one menu line: each can be opened, the line is marked on any of them, and a hidden one isn't drawn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pagesIn, linesIn, isOn } from '../app/pages.js';
import { pageTabs } from '../app/page-tabs.js';

const menu = [{ page: 'one', name: 'One' }, { folder: 'f', name: 'F', holds: [{ page: 'a', name: 'Line', tabs: [{ page: 'a', name: 'First' }, { page: 'b', name: 'Second' }, { page: 'c', name: 'Third', hidden: true }] }] }];

test('every tab can be opened, and the line counts once', () => {
  assert.deepEqual(pagesIn(menu).map((x) => x.page), ['one', 'a', 'b', 'c']); assert.deepEqual(linesIn(menu).map((x) => x.page), ['one', 'a']);
  const [, line] = linesIn(menu); assert.ok(isOn(line, 'c')); assert.ok(!isOn(line, 'one'));
});
test('the tabs show which one is open, and leave out a hidden one', () => {
  const at = (page) => pageTabs({ world: { menu }, page: { page } });
  assert.match(at('b'), /href="#b" aria-current="page">Second/); assert.doesNotMatch(at('b'), /Third/); assert.doesNotMatch(at('c'), /aria-current/); assert.equal(at('one'), '');
});

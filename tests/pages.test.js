import test from 'node:test';
import assert from 'node:assert/strict';
import { json, text, files } from './load.js';
import { pagesIn } from '../app/pages.js';

const menu = json('data/menu.json'), pages = pagesIn(menu), foldersIn = (items) => items.flatMap((x) => (x.holds ? [x, ...foldersIn(x.holds)] : [])), folders = foldersIn(menu), once = (list) => assert.equal(new Set(list).size, list.length, list.find((x, i) => list.indexOf(x) !== i));
const makes = /export (?:const|function) show\b|export \{ blank as show \}/;

test('every page in the menu has its own file, and every page file is in the menu', () => {
  for (const p of pages) assert.match(text(`app/views/${p.page}.js`), makes, p.page);
  for (const f of files('app/views/', '.js')) if (makes.test(text(f))) assert.ok(pages.some((p) => f === `app/views/${p.page}.js`), `${f} is not in the menu`);
});
test('nothing is in the menu twice, and no two pages share a title', () => { once(pages.map((p) => p.page)); once(folders.map((f) => f.folder)); once(pages.map((p) => p.title ?? p.name)); });
test('only the top of the menu has icons, and they all exist', () => {
  const drawn = text('assets/icons.svg'); for (const x of menu) assert.ok(drawn.includes(`id="${x.icon}"`), x.name);
  for (const x of [...folders.flatMap((f) => f.holds)]) assert.equal(x.icon, undefined, x.name);
});
test('a page names its own sizes, but never its own colours', () => {
  for (const f of files('styles/', '.tokens.css')) assert.doesNotMatch(text(f), /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch)\(/i, f);
});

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
test('no file brings in the same name twice, which would stop its page from opening', () => {
  for (const f of [...files('app/', '.js'), ...files('app/views/', '.js')]) { const names = [...text(f).matchAll(/^import \{([^}]*)\} from/gm)].flatMap(([, list]) => list.split(',').map((x) => x.trim().split(' as ').at(-1)).filter(Boolean)); assert.equal(names.find((x, i) => names.indexOf(x) !== i), undefined, f); }
});
test('a page brings in every rule it uses, because one that is missing stops it from opening', () => {
  const rules = new Set(files('sim/', '.js').flatMap((f) => [...text(f).matchAll(/^export (?:const|function\*?) (\w+)/gm)].map(([, name]) => name)));
  for (const f of [...files('app/', '.js'), ...files('app/views/', '.js')]) {
    // A page may have a function of its own by the same name, written name(x) { ... }.
    const code = text(f).replace(/^\s*\/\/.*$/gm, '');
    for (const name of rules) if (new RegExp(`(?<![.\\w$'"-])${name}\\((?![^()]*\\) \\{)`).test(code)) assert.match(code, new RegExp(`import[^;]*\\b${name}\\b[^;]*from|(?:const|let|function\\*?) ${name}\\b|[,{([] ?${name}(?: = | ?[,}:)\\]])|\\b${name} = `), `${f} uses ${name}`);
  }
});
test('a page nobody needs says why in one full sentence or more, and the pages every airline needs are never marked', () => {
  const optional = pages.filter((p) => p.optional !== undefined); assert.ok(optional.length); for (const p of optional) assert.match(p.optional, /^[A-Z][^<>]+\.$/, p.page);
  for (const page of ['dashboard', 'season', 'used-market', 'order-new', 'routes', 'schedules', 'pricing']) assert.equal(pages.find((p) => p.page === page).optional, undefined, page);
});

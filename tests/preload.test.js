// The files index.html asks for up front. A missing one only makes the game slower to open, but one that is gone or asked for twice is a fault.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dataNames } from '../sim/systems.js';
import { firstFiles, helperFiles, listed, missing, pageNow, stampedHelper, versions } from '../tools/preload.mjs';

const paths = listed(readFileSync(new URL('../index.html', import.meta.url), 'utf8'));
test('every file asked for up front exists, and is asked for once', () => {
  assert.ok(paths.length); assert.deepEqual(missing(paths), []); assert.equal(new Set(paths).size, paths.length);
});
test('the list can be made again from the game itself', async () => {
  const { code, data, styles } = await firstFiles(); assert.ok(code.includes('app/main.js')); assert.deepEqual(missing([...code, ...data, ...styles]), []);
  for (const name of dataNames()) assert.ok(data.includes(`data/${name}.json`), name);
});
const lf = (words) => words.replaceAll('\r\n', '\n'), file = (path) => lf(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
test('every file carries the version it has now: run node tools/preload.mjs after any change', async () => {
  assert.ok(file('index.html') === lf((await pageNow()).page), 'index.html is out of date'); for (const path of helperFiles) assert.ok(file(path) === lf(stampedHelper(path)), `${path} is out of date`);
});
test('no code, data or style is asked for without its version', () => {
  const html = file('index.html'), is = versions(), asked = [...html.matchAll(/(?:href|src)="((?:app|sim|config|data|styles)\/[^"]+)"/g)].map(([, path]) => path); assert.ok(asked.length > paths.length);
  for (const path of asked) assert.equal(path, is[path.split('?')[0]]); assert.ok(html.indexOf('type="importmap"') < html.search(/type="module"|modulepreload/), 'the versions come before any code');
});

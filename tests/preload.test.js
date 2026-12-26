// The files index.html asks for up front. A missing one only makes the game slower to open, but one that is gone or asked for twice is a fault.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dataNames } from '../sim/systems.js';
import { firstFiles, listed, missing } from '../tools/preload.mjs';

const paths = listed(readFileSync(new URL('../index.html', import.meta.url), 'utf8'));
test('every file asked for up front exists, and is asked for once', () => {
  assert.ok(paths.length); assert.deepEqual(missing(paths), []); assert.equal(new Set(paths).size, paths.length);
});
test('the list can be made again from the game itself', async () => {
  const { code, data, styles } = await firstFiles(); assert.ok(code.includes('app/main.js')); assert.deepEqual(missing([...code, ...data, ...styles]), []);
  for (const name of dataNames()) assert.ok(data.includes(`data/${name}.json`), name);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { files, text } from './load.js';
import { camel, loadWorld } from '../app/store.js';

// The tests read every data file there is, but the game only fetches the ones on its list. One left off it stops the game from opening.
test('every data file the rules use is one the game fetches', async () => {
  const web = globalThis.fetch; let world; globalThis.fetch = async (path) => ({ ok: true, json: async () => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')) });
  try { world = await loadWorld(); } finally { globalThis.fetch = web; }
  const code = files('sim/', '.js').map(text).join('\n').replace(/^\s*\/\/.*$/gm, ''), names = files('data/', '.json').filter((f) => f.split('/').length === 2).map((f) => camel(f.slice('data/'.length, -'.json'.length)));
  const used = names.filter((n) => new RegExp(`\\bworld\\.${n}\\b|\\{[^{}]*\\b${n}\\b[^{}]*\\}[^;]{0,3}= world\\b|\\(\\{[^{}()]*\\b${n}\\b[^{}()]*\\}[,)]`).test(code)); assert.ok(used.includes('rangeRules') && used.length > 40);
  // Some are only fetched when a page that needs them opens. Those are named in full in data/menu.json or app/main.js.
  const later = `${text('data/menu.json')} ${text('app/main.js')} ${files('app/', '.js').map(text).join(' ')}`, kebab = (n) => n.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  assert.deepEqual(used.filter((n) => world[n] === undefined && !new RegExp(`['"]${kebab(n)}['"]`).test(later)), []);
});

// No hardcoded values. Fails on stray numbers, colours, sizes, times or names in the code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { json, text, files } from './load.js';
const allowed = new Set(json('tests/plain-numbers.json').allowed);
const code = [...files('sim/', '.js'), ...files('app/', '.js')];
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;{}])\/\/.*$/gm, '$1');
const noRegex = (s) => s.replace(/([=(,:!&|?]\s*)\/(?![/*])(?:\\.|\[(?:\\.|[^\]\n])*\]|[^/\n\\[])+\/[a-z]*/g, '$1');
// Takes out words in quotes and template text, but keeps the code inside ${...}.
function onlyCode(s) {
  let out = '', i = 0; const stack = [];
  while (i < s.length) {
    const top = stack[stack.length - 1];
    if (top === '`') { if (s[i] === '\\') i += 2; else if (s[i] === '`') { stack.pop(); i++; } else if (s[i] === '$' && s[i + 1] === '{') { stack.push('{'); out += ' '; i += 2; } else i++; continue; }
    if (s[i] === "'" || s[i] === '"') { const q = s[i++]; while (i < s.length && s[i] !== q) i += s[i] === '\\' ? 2 : 1; i++; out += ' '; continue; }
    if (s[i] === '`') { stack.push('`'); i++; out += ' '; continue; }
    if (s[i] === '{' && stack.length) stack.push('{'); else if (s[i] === '}' && stack.length) stack.pop();
    out += s[i++];
  }
  return out;
}
const numbersIn = (s) => (onlyCode(noRegex(noComments(s))).match(/(?<![\w$.])(?:\d[\d_]*\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi) ?? []).map(Number).filter((n) => !allowed.has(n));

test('the checker itself catches planted values', () => {
  assert.deepEqual(numbersIn('const a = 42; const b = `x ${7.5 + c}`; // 99'), [42, 7.5]);
  assert.deepEqual(numbersIn("const a = '42'; const b = /[0-9]{6}/.test(c); b1 = x[0]"), []);
});
test('no stray numbers in the code', () => { for (const f of code) assert.deepEqual(numbersIn(text(f)), [], f); });
test('no colours, sizes or timings typed into the code', () => {
  for (const f of code) { const s = noComments(text(f)); assert.equal(s.match(/#[0-9a-f]{3,8}\b(?!\w)/gi), null, f); assert.equal(s.match(/\brgba?\(|\bhsla?\(/), null, f); assert.equal(s.match(/\b[1-9]\d*(?:px|rem|em|vh|vw|ms)\b/), null, f); }
});
test('styles use shared values only', () => {
  for (const f of files('styles/', '.css').filter((x) => !x.endsWith('tokens.css'))) {
    const s = noComments(text(f));
    assert.equal(s.match(/#[0-9a-f]{3,8}\b/gi), null, f); assert.equal(s.match(/\brgba?\(|\bhsla?\(/), null, f);
    assert.deepEqual([...s.matchAll(/(?<![\w-])-?\d*\.?\d+(px|rem|em|vh|vw|dvh|ch|ms|s|deg|%)?(?![\w-])/g)].map((m) => m[0]).filter((v) => !['0', '1', '-1', '2', '100%', '50%', '-50%', '100dvh'].includes(v)), [], f);
  }
});
test('the code never names an airport, aircraft, country, seat or class', () => {
  const cat = json('data/cabin.json');
  const names = [...json('data/airports.json').map((a) => a.iata).filter((c) => !['AIR', 'MAP', 'USE', 'UTC', 'TOP', 'END', 'ALL', 'SET', 'SHA'].includes(c)), ...json('data/aircraft.json').flatMap((a) => [a.id, a.name, a.short]), ...Object.values(json('data/region.json').countries)];
  const ids = [...cat.seats, ...cat.classes, ...cat.front, ...cat.rear, ...cat.wifi].map((x) => x.id).filter((x) => x !== 'none' && x !== 'comfort' && x !== 'standard');
  const dataFiles = files('data/', '.json').map((f) => f.slice('data/'.length, -'.json'.length));
  for (const f of code) { const s = noComments(text(f)); for (const n of names) assert.ok(!new RegExp(`(?<![\\w])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w])`).test(s), `${f} names ${n}`); // store.js lists data file names, and one file shares its name with a class.
    for (const i of ids) if (!(f === 'app/store.js' && dataFiles.includes(i))) assert.ok(!new RegExp(`['"\`]${i}['"\`]`).test(s), `${f} names ${i}`); }
});
// A page's style files stay loaded after you leave it, so a size set in two of them would change whichever page came first.
test('each size name is set in one style file', () => {
  const where = {}; for (const f of new Set([...files('styles/', '.tokens.css'), 'styles/tokens.css'])) for (const [, name] of text(f).matchAll(/(--[a-z0-9-]+)\s*:/g)) (where[name] ??= new Set()).add(f);
  assert.deepEqual(Object.entries(where).filter(([, at]) => at.size > 1).map(([name, at]) => `${name}: ${[...at].join(', ')}`), []);
});

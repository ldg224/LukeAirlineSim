// Added to a phone's home screen the game has its own name, icon and window.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const root = new URL('../', import.meta.url), file = (name) => readFileSync(new URL(name, root)), page = String(file('index.html')), app = JSON.parse(file('app.webmanifest'));
const sideOf = (name) => { const b = file(name); assert.equal(b.toString('latin1', 1, 4), 'PNG'); assert.equal(b.readUInt32BE(16), b.readUInt32BE(20)); return b.readUInt32BE(16); };
test('the home screen app opens the game in its own window, with icons that are there and the size they say', () => {
  assert.ok(page.includes('rel="manifest" href="app.webmanifest"')); assert.equal(app.display, 'standalone'); assert.equal(app.start_url, './'); assert.ok(app.icons.some((x) => x.purpose === 'maskable'));
  for (const x of app.icons) assert.equal(`${sideOf(x.src)}x${sideOf(x.src)}`, x.sizes); assert.equal(sideOf(page.match(/rel="apple-touch-icon" href="([^"]+)"/)[1]), 180);
});

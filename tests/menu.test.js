import test from 'node:test';
import assert from 'node:assert/strict';
import { text } from './load.js';

// On a phone the folders sit inside sheets that are hidden until a tab is pressed. A folder that says "visible" shows its links to taps and the Tab key through a hidden sheet.
test('an open folder never shows through a closed sheet', () => {
  const rule = text('styles/app.css').match(/\[aria-expanded="true"\] \+ \.folder \{([^}]*)\}/); assert.ok(rule); assert.match(rule[1], /visibility: inherit/);
});

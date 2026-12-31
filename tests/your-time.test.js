// What happens to the player is shown on their own clock, wherever their airline lives.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { formats } from '../app/dom.js';
import { yourNote, yourWhen, yourZone } from '../app/your-time.js';

const at = Date.UTC(2026, 11, 31, 14, 30), fmt = formats('en-AU', 'AUD'), inZone = (zone, run) => { const real = Intl.DateTimeFormat.prototype.resolvedOptions; Intl.DateTimeFormat.prototype.resolvedOptions = function () { return { ...real.call(this), timeZone: zone }; }; try { return run(); } finally { Intl.DateTimeFormat.prototype.resolvedOptions = real; } };

test('a delivery to Jakarta is told in the clock of the player, who is somewhere else, and says so', () => {
  inZone('Australia/Sydney', () => { assert.equal(yourZone(), 'Australia/Sydney'); assert.equal(yourWhen(fmt, at, 'Asia/Jakarta'), `${fmt.day(at, 'Australia/Sydney')}, 01:30 your time`); });
});
test('nothing is added when the clock at home shows the same, whatever the place is called', () => {
  for (const zone of ['Asia/Jakarta', 'Asia/Bangkok']) inZone(zone, () => { assert.equal(yourNote(fmt, at, 'Asia/Jakarta'), ''); assert.ok(yourWhen(fmt, at, 'Asia/Jakarta').endsWith('21:30')); });
});
test('a browser that doesn’t say where it is still shows a time', () => inZone(undefined, () => assert.ok(yourWhen(fmt, at, 'Asia/Jakarta').endsWith('14:30 your time'))));

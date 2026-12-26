// The big numbers are words on the page, so they can be read aloud, copied and found.
import test from 'node:test';
import assert from 'node:assert/strict';
import { json } from './load.js';
import { formats } from '../app/dom.js';
import { drawFigures } from '../app/figures.js';

test('every gain, loss and share is written out in the big numbers', () => {
  const settings = json('config/settings.json'), fmt = formats(settings.locale, json('data/economy.json').currency, settings.shortMoney), fig = drawFigures();
  for (const n of [-1234567890, -500, 0, 500, 1234567890]) for (const text of [fmt.money(n), fmt.change(n), fmt.whole(n)]) assert.equal(fig(text), `<b class="figure">${text}</b>`);
  assert.match(fig('-', 'None yet'), /aria-label="None yet"/);
});

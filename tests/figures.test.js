// The big numerals are drawn by hand. If one is missing the whole figure turns into small plain text, so every way money and shares are written has to be covered.
import test from 'node:test';
import assert from 'node:assert/strict';
import { json } from './load.js';
import { formats } from '../app/dom.js';
import { drawFigures } from '../app/figures.js';

test('every gain, loss and share can be drawn in the big numerals', () => {
  const settings = json('config/settings.json'), fmt = formats(settings.locale, json('data/economy.json').currency, settings.shortMoney), fig = drawFigures(json(settings.figures));
  for (const n of [-1234567890, -500, 0, 500, 1234567890]) for (const text of [fmt.money(n), fmt.change(n), fmt.whole(n)]) assert.match(fig(text), /^<svg/, text);
  for (const n of [0, 0.5, 1]) assert.match(fig(fmt.percent(n)), /^<svg/);
  for (const n of [0, 3.6, 5]) assert.match(fig(fmt.one(n)), /^<svg/);
});

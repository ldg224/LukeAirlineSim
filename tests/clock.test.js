import test from 'node:test';
import assert from 'node:assert/strict';
import { makeClock } from '../app/online/clock.js';
import { makeCloud } from '../app/online/cloud.js';
import { json } from './load.js';

const REAL = Date.parse('2027-01-10T00:00:00Z'), DAY = 24 * 60 * 60 * 1000;
function computer(wall) { const c = { wall, steady: 5000 }; c.clock = makeClock({ wall: () => c.wall, steady: () => c.steady }); c.wait = (ms) => { c.wall += ms; c.steady += ms; }; return c; }

test('without an answer from the store it is the computer’s time', () => { const c = computer(REAL); assert.equal(c.clock.now(), REAL); c.wait(1000); assert.equal(c.clock.now(), REAL + 1000); assert.equal(c.clock.isApart(1), false); });
test('a computer’s clock put forward, before or while playing, changes nothing', () => {
  const c = computer(REAL + 7 * DAY); c.clock.hear(new Date(REAL).toISOString()); assert.equal(c.clock.now(), REAL); c.wait(60000); assert.equal(c.clock.now(), REAL + 60000);
  c.wall += 30 * DAY; assert.equal(c.clock.now(), REAL + 60000); assert.ok(c.clock.isApart(1000)); c.clock.hear(new Date(REAL + 60000).toISOString()); assert.equal(c.clock.isApart(1000), false); assert.equal(c.clock.now(), REAL + 60000);
});
test('after a sleep that stopped the stopwatch, the next answer puts it right, and time never goes back', () => {
  const c = computer(REAL); c.clock.hear(new Date(REAL).toISOString()); c.wall += DAY; assert.ok(c.clock.isApart(1000)); c.clock.hear(new Date(REAL + DAY).toISOString()); assert.equal(c.clock.now(), REAL + DAY);
  c.clock.hear(new Date(REAL + DAY - 500).toISOString()); assert.equal(c.clock.now(), REAL + DAY); c.clock.hear(undefined); c.clock.hear('nonsense'); assert.equal(c.clock.now(), REAL + DAY);
});
test('the store’s time is heard from every kind of answer', async () => {
  const heard = [], rules = { ...json('config/online.json'), project: 'p', key: 'k' }, at = '2027-01-10T00:00:00.123456Z';
  const fetch = async (url) => ({ ok: true, json: async () => (/token/.test(url) ? { id_token: 'x', refresh_token: 'r', expires_in: '3600' } : /:commit/.test(url) ? { writeResults: [{}], commitTime: at } : [{ readTime: at }]) });
  const cloud = makeCloud({ rules, now: () => 0, fetch, hear: (x) => heard.push(x) }); cloud.use({ uid: 'u', refresh: 'r' }); await cloud.cards(null, 5); await cloud.claim('one-1', 'u-1'); assert.deepEqual(heard, [at, at]); assert.ok(Number.isFinite(Date.parse(at)));
});

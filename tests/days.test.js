// Old daily records are added together so a save stops growing, and nothing a page shows may change because of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { world } from './load.js';
import { airline, start, week } from './made-up.js';
import { advance } from '../sim/live.js';
import { DAY, WEEK } from '../sim/clock.js';
import { foldDays, daysGone } from '../sim/days.js';
import { routeWeeks } from '../sim/routes.js';
import { bringForward, isUsableSave } from '../sim/airline.js';
import { daysFlown, milestones } from '../sim/story.js';
import { pack, unpack } from '../app/pack.js';

const { periods, historyWeeks } = JSON.parse(readFileSync(new URL('../config/settings.json', import.meta.url), 'utf8')).network, began = Date.UTC(2026, 0, 5), { days: kept, together } = world.flying.keepDaily, add = (list, key) => list.reduce((sum, x) => sum + x[key], 0);
// Two real months, then the same days again and again for two years, a little different each time.
const flown = (() => { let s = airline('MEL', ['a220-asp'], began); s = start(s, week(s, 1, 'MEL', 'HBA', began), began); return advance(s, began + 60 * DAY, world); })(), real = flown.days.filter((d) => d.route !== 'none');
const old = { ...flown, days: Array.from({ length: 730 }, (_, i) => i).flatMap((i) => ['HBA-MEL', 'AKL-MEL'].map((route, r) => { const d = real[(i + r) % real.length]; return { ...d, at: Math.floor(flown.advancedTo / DAY - world.flying.keepDays - 1 - (729 - i)) * DAY, route, sold: d.sold - (i % 9), profit: d.profit + i * 3.25 }; })).sort((a, b) => a.at - b.at || (a.route < b.route ? -1 : 1)) };
const folded = { ...old }; foldDays(world, folded, flown.advancedTo);

test('the daily records stop growing, and every page that looks back finds the same', () => {
  assert.ok(folded.days.length <= 2 * kept); assert.ok(folded.months.length <= 2 * (Math.ceil(730 / together) + 1)); const most = Math.max(...periods, historyWeeks); assert.ok(kept > most * WEEK.length, 'kept for longer than the furthest back a page looks');
  for (const id of ['HBA-MEL', 'AKL-MEL']) for (const weeks of [historyWeeks, ...periods]) for (const hours of [0, 23]) assert.deepEqual(routeWeeks(folded, id, flown.advancedTo + hours * 60 * 60 * 1000, weeks), routeWeeks(old, id, flown.advancedTo + hours * 60 * 60 * 1000, weeks));
});
test('nothing is lost when days are added together, and every day keeps its own total', () => {
  for (const key of ['flights', 'seats', 'sold', 'late', 'sales']) assert.equal(add(folded.days, key) + add(folded.months, key), add(old.days, key), key); assert.ok(Math.abs(add(folded.days, 'profit') + add(folded.months, 'profit') - add(old.days, 'profit')) < 0.01);
  assert.deepEqual(daysGone(world, folded), daysGone(world, old)); assert.ok(folded.dayTotals.every((t) => t.abroad), 'a day with a flight abroad is still known as one');
});
test('it never matters how often it is done, and doing it changes no other save', () => {
  const was = JSON.stringify(old), often = { ...old }; for (let at = flown.advancedTo - 500 * DAY; at < flown.advancedTo; at += 17 * DAY) { const before = JSON.stringify(often), next = { ...often }; foldDays(world, next, at); assert.equal(JSON.stringify(often), before); Object.assign(often, next); }
  foldDays(world, often, flown.advancedTo); assert.deepEqual([often.days, often.months, often.dayTotals], [folded.days, folded.months, folded.dayTotals]); assert.equal(JSON.stringify(old), was);
});
test('an airline with old days opens, plays on and is kept as before', () => {
  assert.ok(isUsableSave(old, 1, world)); const next = advance(old, old.advancedTo + 2 * DAY, world); assert.ok(next.months.length && next.dayTotals.length); assert.ok(isUsableSave(next, 1, world)); assert.deepEqual(unpack(pack(next, 1)), JSON.parse(JSON.stringify(next)));
  assert.equal(isUsableSave({ ...next, dayTotals: [{ at: 'x' }] }, 1, world), false); assert.equal(next.cash, advance({ ...old, days: [] }, old.advancedTo + 2 * DAY, world).cash);
});
test('milestones keep the day they were reached, and a save from before the books and messages opens with all its days', () => {
  assert.deepEqual(daysFlown(world, folded), daysFlown(world, old)); assert.deepEqual(milestones(world, folded), milestones(world, old));
  const { inbox, books, ...bare } = old, opened = bringForward(bare, world), next = advance(opened, opened.advancedTo + 2 * DAY, world); assert.deepEqual(opened.days, old.days); assert.ok(opened.inbox.flown.includes('AKL-MEL'), 'a route last flown long ago still counts as flown'); assert.ok(Object.keys(opened.books).length >= 700); assert.ok(next.dayTotals.length); assert.ok(next.inbox.flown.includes('AKL-MEL')); assert.equal(next.inbox.best, Math.max(next.inbox.best, opened.inbox.best));
});

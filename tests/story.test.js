// The Inbox, News and Airline History.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { DAY, weekday, WEEK } from '../sim/clock.js';
import { markRead, messages, milestones, news, timeline, turn, unread } from '../sim/story.js';

const began = Date.UTC(2026, 11, 2, 3), fresh = () => bringForward(foundAirline({ name: 'Story Air', iata: '9C', icao: 'STY', home: 'SYD', colour: '#07402f' }, began, { economy: world.economy, version: 1 }), world);
const fmt = new Proxy({}, { get: () => String }), sale = (id) => ({ id, at: began + id, system: 'rivals', kind: 'sale', airline: 'bluegum', percentOff: 10, routes: ['MEL-SYD'] });

test('messages are newest first, new until read, and a kind can be turned off', () => {
  const save = { ...fresh(), notes: [sale(1), sale(2), { id: 3, at: began + 3, system: 'none', kind: 'unknown' }] };
  assert.deepEqual(messages(world, save, fmt).map((m) => [m.id, m.fresh]), [[2, true], [1, true]]);
  turn(save, 'rivals', false); assert.equal(messages(world, save, fmt).length, 0); turn(save, 'rivals', true);
  markRead(save); assert.equal(unread(world, save), 0); assert.ok(messages(world, save, fmt).every((m) => !m.fresh)); assert.ok(isUsableSave(save, 1, world));
});
test('a new airline has no milestones, and they are reached by what was flown', () => {
  const save = fresh(); assert.ok(milestones(world, save).every((m) => m.at === null && m.have === 0)); assert.deepEqual(timeline(world, save).map((x) => x.kind), ['founded']);
  const at = Math.floor(began / DAY) * DAY, row = (n, route, sold) => ({ at: at + n * DAY, route, flights: 60, seats: 9000, sold, late: 0, sales: 0, profit: 1 }); save.days = [row(1, 'MEL-SYD', 600), row(2, 'AKL-SYD', 600)];
  const by = Object.fromEntries(milestones(world, save).map((m) => [m.id, m.at])); assert.equal(by['landed-1'], at + DAY); assert.equal(by['abroad-1'], at + 2 * DAY); assert.equal(by['passengers-1000'], at + 2 * DAY); assert.equal(by['flights-100'], at + 2 * DAY); assert.equal(by['flights-1000'], null);
});
test('news goes back to the first week and no further, and is the same each time', () => {
  const save = fresh(); assert.equal(news(world, save, began + DAY).length, 1); const later = news(world, save, began + 60 * DAY); assert.equal(later.length, world.story.newsWeeks);
  assert.ok(later.every((w) => weekday(w.monday) === WEEK[0] && w.items.length)); assert.deepEqual(later, news(world, save, began + 60 * DAY));
  const all = new Set(world.story.topics.flatMap((t) => t.from)); assert.equal(all.size, world.story.topics.flatMap((t) => t.from).length);
});

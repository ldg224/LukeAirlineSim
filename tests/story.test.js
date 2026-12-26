// The Inbox, News and Airline History.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { DAY, weekday, WEEK } from '../sim/clock.js';
import { inbox } from '../sim/systems/inbox.js';
import { biggestAt, mark, markAllRead, messages, milestones, news, timeline, turn, unread } from '../sim/story.js';

const began = Date.UTC(2026, 11, 2, 3), fresh = () => bringForward(foundAirline({ name: 'Story Air', iata: '9C', icao: 'STY', home: 'SYD', colour: '#07402f' }, began, { economy: world.economy, version: 1 }), world);
const fmt = new Proxy({}, { get: () => String }), sale = (id) => ({ id, at: began + id, system: 'rivals', kind: 'sale', airline: 'bluegum', percentOff: 10, routes: ['MEL-SYD'] });

test('messages are newest first, new until read, and a kind can be turned off', () => {
  const save = { ...fresh(), notes: [sale(1), sale(2), { id: 3, at: began + 3, system: 'none', kind: 'unknown' }] };
  assert.deepEqual(messages(world, save, fmt).map((m) => [m.id, m.fresh]), [[2, true], [1, true]]);
  turn(save, 'rivals', false); assert.equal(messages(world, save, fmt).length, 0); turn(save, 'rivals', true);
  mark(save, 2, true); assert.deepEqual(messages(world, save, fmt).map((m) => m.fresh), [false, true]); mark(save, 2, true); assert.equal(messages(world, save, fmt)[0].fresh, false);
  markAllRead(save); assert.equal(unread(world, save), 0); assert.ok(messages(world, save, fmt).every((m) => !m.fresh)); assert.ok(isUsableSave(save, 1, world));
  mark(save, 1, false); assert.equal(unread(world, save), 1); mark(save, 1, true); assert.equal(unread(world, save), 0); mark(save, 1, false); save.notes.push(sale(4)); assert.equal(unread(world, save), 2); markAllRead(save); assert.equal(unread(world, save), 0);
});
test('good news: a first flight once, a full route and a best week, none of them too often', () => {
  const save = fresh(), told = [], monday = Date.UTC(2026, 11, 13, 13), out = { tell: (kind, details) => told.push({ kind, ...details }) }, { quietDays } = world.story.good;
  const flight = (n, sold) => ({ number: 101, route: 'MEL-SYD', from: 'SYD', to: 'MEL', landed: true, landsAt: monday - n * DAY / 2, seats: 100, sold, profit: 1000 }); save.routes = [{ id: 'MEL-SYD' }];
  save.flights = Array.from({ length: 8 }, (_, i) => flight(i + 1, 99)); for (const f of save.flights) inbox.landed(world, save, f, out); assert.deepEqual(told.map((x) => x.kind), ['maiden']);
  inbox.daily(world, save, monday, out); assert.deepEqual(told.map((x) => x.kind), ['maiden', 'full']); assert.equal(save.inbox.best, 8000);
  save.flights = save.flights.map((f) => ({ ...f, landsAt: f.landsAt + 7 * DAY, profit: 2000 })); inbox.daily(world, save, monday + 7 * DAY, out); assert.deepEqual(told.map((x) => x.kind), ['maiden', 'full', 'record']);
  save.flights = save.flights.map((f) => ({ ...f, landsAt: f.landsAt + 7 * DAY, profit: 3000 })); inbox.daily(world, save, monday + 14 * DAY, out); assert.equal(told.length, 3); assert.ok(quietDays > 14);
  assert.ok(isUsableSave({ ...fresh(), inbox: save.inbox }, 1, world)); for (const x of told) assert.ok(inbox.tells[x.kind](world, save, x, fmt).title);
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

test('a week in profit, places, a long route, being the biggest and anniversaries are all noticed', () => {
  const save = fresh(), by = () => Object.fromEntries(milestones(world, save).map((m) => [m.id, m])); save.routes = ['MEL', 'BNE', 'HBA', 'PER', 'DPS'].map((c, i) => ({ id: [c, 'SYD'].sort().join('-'), ends: ['SYD', c], openedAt: began + i * DAY })); save.advancedTo = began + 40 * DAY;
  assert.equal(by()['places-5'].at, began + 4 * DAY); assert.equal(by()['far-4000'].at, began + 4 * DAY); assert.equal(by()['week-1'].at, null); assert.equal(by()['top-1'].at, null);
  save.books = { [Math.floor(began / DAY) + 8]: { tickets: 5000 } }; const { at } = by()['week-1']; assert.ok(at > began + 8 * DAY && at <= began + 15 * DAY);
  assert.deepEqual(timeline(world, save).filter((x) => x.kind === 'anniversary').map((x) => x.name), ['One Month']); save.advancedTo = began + 800 * DAY; assert.equal(timeline(world, save).filter((x) => x.kind === 'anniversary').length, 5);
  const port = (...seats) => ({ airlines: new Map(seats.map(([airline, n]) => [airline, { airline, seats: n }])) }); assert.equal(biggestAt(new Map([['AAA', port([null, 9])], ['BBB', port([null, 5], ['x', 5])]])), null); assert.equal(biggestAt(new Map([['CCC', port([null, 6], ['x', 5])]])), 'CCC');
  const told = []; save.inbox = undefined; inbox.daily(world, save, Date.UTC(2026, 11, 13, 13), { tell: (k) => told.push(k), day: 1 }); assert.ok(inbox.usable(world, save.inbox)); save.inbox.top = { at: began, iata: 'PER' }; assert.ok(inbox.usable(world, save.inbox)); assert.equal(by()['top-1'].at, began); assert.ok(isUsableSave({ ...fresh(), inbox: save.inbox }, 1, world));
});

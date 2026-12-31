// Airline Seasons: rounds, points, goals, champions and old saves.
import test from 'node:test'; import assert from 'node:assert/strict'; import { world as raw } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js'; import { advance } from '../sim/live.js';
import { DAY, WEEK } from '../sim/clock.js'; import { YOU } from '../sim/living-skies.js';
import { entersFor, seasonOn, standings, score, goalsIn, seasonNow } from '../sim/ladder.js'; import { wordsFor } from '../sim/systems.js'; import { newSister } from '../sim/systems/sisters.js';
const W = WEEK.length, FIRST = Date.UTC(2027, 0, 4), world = { ...raw, version: 1, living: { ...raw.living, on: true }, ladder: { ...raw.ladder, firstMonday: '2027-01-04' } };
const first = FIRST / DAY, L = world.ladder, whole = L.weeks + L.breakWeeks;
const begin = (at = FIRST + 1000) => bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, at, world), world);
const to = (save, days) => advance(save, FIRST + days * DAY + DAY / 2, world);

test('the calendar: before, each round, the break, then the next season', () => {
  assert.equal(seasonOn(world, first - 1).state, 'before');
  for (let day = 0; day < whole * W * 3; day += 1) { const s = seasonOn(world, first + day), week = Math.floor(day / W); assert.equal(s.number, Math.floor(week / whole) + 1); assert.equal(s.state, day % (whole * W) <= L.weeks * W ? s.state : 'break'); }
  assert.equal(seasonOn(world, first).state, 'on'); assert.equal(seasonOn(world, first + L.weeks * W + 1).state, 'break'); assert.equal(seasonOn(world, first + whole * W).number, 2);
});
test('points: ties share, the last round counts more, missing marks earn nothing', () => {
  const row = (airline, onTime, people = 5000) => ({ airline, people, values: { onTime, happy: null, full: null } });
  const rows = score(world, [row('a', 90), row('b', 90), row('c', 80), row('d', null), row('e', 99, 1)], 1), p = Object.fromEntries(rows.map((r) => [r.airline, r.points]));
  assert.deepEqual(p, { a: L.points[0], b: L.points[0], c: L.points[2], d: 0, e: 0 });
  assert.equal(score(world, [row('a', 90)], L.finalTimes)[0].points, L.points[0] * L.finalTimes);
});
test('every season has its goals, the same for everyone', () => { for (let n = 1; n < 9; n += 1) { const g = goalsIn(world, n); assert.equal(g.length, L.goalsEach); assert.equal(new Set(g.map((x) => x.id)).size, g.length); } });
test('two seasons: the same live or caught up, with a champion kept for good', () => {
  const end = (whole * 2 + 1) * W + 1, start = begin(), once = to(start, end); let live = start;
  for (let d = 1; d <= end; d += 1) { live = to(live, d); const now = live.ladder; if (d % (whole * W) === W * L.weeks + 2) { assert.equal(now.rounds.length, L.weeks, 'the final ladder stays through the break'); } }
  assert.deepEqual(live.ladder, once.ladder); assert.equal(once.ladder.past.length, 2); assert.equal(once.ladder.season, 3); assert.equal(once.ladder.rounds.length, 1);
  for (const p of once.ladder.past) { assert.ok(p.top[0].points > 0); assert.ok(p.place >= 1 && p.place <= p.airlines); }
  assert.ok(isUsableSave(JSON.parse(JSON.stringify(once)), 1, world)); assert.ok(standings(once.ladder.rounds).some((x) => x.airline === YOU && x.own));
  const notes = live.notes.filter((n) => n.system === 'ladder'); assert.ok(notes.length); const fmt = { whole: String, count: (n, a, b) => `${n} ${n === 1 ? a : b}` };
  for (const n of notes) { const t = wordsFor(world, live, n, fmt); assert.ok(t.title && !/undefined|NaN|null/.test(t.title + t.text), t.title + t.text); }
});
test('an airline that joins in the middle of a season starts with the next full week', () => { const late = to(begin(FIRST + 9 * DAY), 3 * W + 1); assert.equal(late.ladder.season, 1); assert.ok(late.ladder.rounds.length >= 1 && late.ladder.rounds.length < 3); });
test('a save from before seasons opens and joins', () => { const old = JSON.parse(JSON.stringify(to(begin(), 3))); delete old.ladder; const now = bringForward(old, world); assert.deepEqual(now.ladder.past, []); assert.ok(isUsableSave(now, 1, world)); assert.equal(seasonNow(world, now, FIRST + 3 * DAY).round, 1); assert.equal(to(now, W + 1).ladder.rounds.length, 1); });
test('a second airline has a ladder of its own, and starts it with nothing', () => {
  const parent = to(begin(), 2 * W + 2), was = JSON.stringify(parent.ladder), note = { n: 1, amount: 2e7, found: { at: parent.advancedTo, name: 'Second Air', iata: 'Z9', icao: 'SEC', home: 'BNE', colour: '#07402f' } };
  const second = bringForward(newSister(world, parent, note, 1), world); assert.deepEqual(second.ladder, { season: 0, scored: 0, rounds: [], past: [] }); assert.ok(isUsableSave(JSON.parse(JSON.stringify(second)), 1, world));
  const next = to(second, 3 * W + 1); assert.equal(next.ladder.rounds.length, 1); const mine = next.ladder.rounds[0].rows.find((x) => x.airline === YOU); assert.equal(mine.people, 0); assert.equal(mine.points, 0); assert.equal(JSON.stringify(parent.ladder), was);
});
test('each player has one airline in the season, the first they started', () => {
  const all = ['a-200', 'a-100', 'b-c-300', 'b-c-1000']; assert.equal(entersFor(all, 'a-200'), 'a-100'); assert.equal(entersFor(all, 'a-100'), 'a-100'); assert.equal(entersFor(all, 'b-c-1000'), 'b-c-300'); assert.equal(entersFor([], 'x-1'), 'x-1');
});
test('a round has a result for each measure and nothing else, and how much an airline grew earns nothing', () => {
  const played = to(begin(), 2 * W + 1), ids = L.measures.map((m) => m.id).sort(); for (const { rows } of played.ladder.rounds) for (const x of rows) assert.deepEqual(Object.keys(x.values).sort(), ids);
  const [row] = score(world, [{ airline: 'a', people: 5000, values: { onTime: null, happy: null, full: null, growth: 25 } }], 1); assert.equal(row.points, 0); for (const g of L.goals) assert.ok(!g.measure || ids.includes(g.measure), g.id);
});

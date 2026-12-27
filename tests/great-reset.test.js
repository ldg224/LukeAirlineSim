// The story of The Great Reset agrees with the game's own figures, only an airline in the new world is told it, and the later News waits until it really happens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { bringForward, foundAirline, isUsableSave } from '../sim/airline.js';
import { DAY, WEEK } from '../sim/clock.js';
import { airportOf } from '../sim/demand.js';
import { worldFor } from '../sim/faces.js';
import { distanceKm } from '../sim/geo.js';
import { KINDS, oldJob, resetStories } from '../sim/great-reset.js';
import { advance } from '../sim/live.js';
import { YOU } from '../sim/market.js';
import { storiesIn, weeksOfNews } from '../sim/newsroom.js';
import { messages, unread } from '../sim/story.js';
import { greatReset } from '../sim/systems/great-reset.js';
import { newSister } from '../sim/systems/sisters.js';
import { pack, unpack } from '../app/pack.js';

const START = Date.UTC(2027, 0, 4, 1), after = { ...world, living: { ...world.living, on: true } }, sent = (x) => JSON.parse(JSON.stringify(x)), on = (weeks) => START + weeks * WEEK.length * DAY;
const fmt = { whole: String, money: (n) => `$${n}`, percent: (n) => `${n * 100}%`, cents: String, date: () => '1 March', count: (n, one, many) => `${n} ${n === 1 ? one : many}` };
const begin = (w, home = 'MEL') => bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home, colour: '#07402f' }, START, { ...w, version: 1 }), w), words = world.greatReset, whole = [...words.first.text, ...words.message.text].join(' ');
const first = begin(after), later = advance(first, on(6), after), seen = worldFor(after, later), told = Object.fromEntries(later.greatReset.told.map((x) => [x.kind, x]));

test('the words agree with the figures of the game', () => {
  const { aircraft } = world.reset, old = aircraft.filter((x) => x.years > 15).length, young = aircraft.filter((x) => x.years < 5).length;
  assert.equal(world.oldAirlines.airlines.length, 10); assert.equal(aircraft.length, 50); assert.ok(old > aircraft.length / 2 && young > 0 && young < 10); assert.equal(world.airlines.airlines.length + 1, 45); assert.equal(world.economy.startingCash, 30e6); for (const at of ['PER', 'PPT']) assert.ok(aircraft.some((x) => x.at === at));
  const names = [...whole.matchAll(/“([^”{]+)”/g)].map(([, name]) => name); assert.equal(names.length, 3); for (const name of names) assert.ok(world.oldAirlines.airlines.some((x) => x.short === name), name); for (const x of world.oldAirlines.airlines) assert.ok(x.name.includes(x.short) && airportOf(world, x.home).country === x.country, x.id);
});
test('both films have real photos, each with its photographer and licence', () => {
  for (const shots of [world.intro.shots, world.intro.afterReset]) for (const { photo, line } of shots) { const p = world.photos[photo]; assert.ok(p.by && p.licence && p.licenceUrl && p.page && p.shows && p.alt, photo); assert.ok([...line.matchAll(/\{(\w+)\}/g)].every(([, key]) => ['home', 'cash', 'airports', 'countries'].includes(key))); }
  for (const { photo } of [words.first, ...Object.values(words.later)]) assert.ok(world.photos[photo], photo); assert.deepEqual(Object.keys(words.later).sort(), [...KINDS].sort());
});
test('an airline that starts in the new world finds a letter and the News, and three planes held for it', () => {
  const [letter, ...more] = messages(seen, first, fmt); assert.equal(more.length, 0); assert.equal(letter.title, words.message.title); assert.equal(letter.from, words.message.from); assert.match(letter.text, /“Everyday”.*suit Melbourne\./s); assert.equal(unread(after, first), 1);
  assert.equal(first.market.list.filter((x) => x.held?.airline === YOU).length, 3); const [story, own] = storiesIn(seen, first, START, 0, fmt); assert.equal(story.headline, words.first.headline); assert.equal(story.text.length, words.first.text.length); assert.ok(own.own); assert.ok(isUsableSave(sent(first), 1, after));
});
test('the old job is the nearest closed airline, first in the same country, and an airline in Asia has none', () => {
  for (const [home, name] of [['SYD', 'Intercolonial'], ['BME', 'Drover'], ['DRW', 'Drover'], ['CHC', 'Rangitikei'], ['SUV', 'Sugar Coast'], ['HIR', 'Coffee & Gold'], ['SIN', null], ['DIL', null]]) assert.equal(oldJob(world, home), name, home);
  const { text } = messages(after, begin(after, 'SIN'), fmt)[0]; assert.doesNotMatch(text, /operations|null|undefined|[{}]/); assert.match(text, /suit Singapore\./);
});
test('an airline from before the reset is told none of it', () => { const save = begin(world); assert.equal(save.greatReset, undefined); assert.deepEqual(messages(world, save, fmt), []); assert.deepEqual(resetStories(world, save, fmt), []); });
test('the later News tells what really happened, once each', () => {
  assert.deepEqual(later.greatReset.told.map((x) => x.kind).sort(), [...KINDS].sort()); assert.equal(later.greatReset.landed, null);
  const { rent, listed, winner, type } = told.expensive.facts, result = advance(first, told.expensive.at + DAY / 24, after).market.results.find((x) => x.winner.amount === rent && x.listed === listed); assert.ok(result && result.type === type && result.winner.airline === winner && rent >= listed * words.later.expensive.times); assert.ok(world.reset.aircraft.some((x) => x.registration === result.registration));
  const all = Array.from({ length: weeksOfNews(seen, later, on(6)) }, (_, i) => storiesIn(seen, later, on(6), i, fmt)).flat().filter((s) => s.desk); assert.equal(all.length, KINDS.length + 1);
  for (const s of all) assert.doesNotMatch(`${s.headline} ${s.text.join(' ')}`, /[{}]|undefined|NaN|null/); assert.match(all.find((s) => s.id === 'began:expensive').text[0], /^An? .+ went for \$\d+ a week last night\. It was listed at \$\d+\./);
});
test('the town that is still waiting has had no aircraft, nor has anywhere near it', () => {
  let save = first; const { town, weeks } = told.waiting.facts, days = Math.round((told.waiting.at - START) / DAY); while (!save.greatReset.told.some((x) => x.kind === 'waiting')) { const { landed } = save.greatReset; assert.ok(!landed.some((x) => distanceKm(airportOf(world, x), airportOf(world, town), world.astronomy) < words.later.waiting.nearKm)); save = advance(save, save.advancedTo + DAY, after); }
  assert.equal(weeks, words.later.waiting.weeks + words.later.waiting.emptyBefore); assert.ok(days >= words.later.waiting.weeks * WEEK.length - 1); assert.deepEqual(sent(save.greatReset.told), sent(later.greatReset.told), 'day by day tells the same as all at once');
});
test('nothing is told before it happens', () => {
  const day = first.living.began + WEEK.length * words.later.waiting.weeks, quiet = { ...sent(first), living: { ...first.living, day }, market: { ...first.market, results: [{ day, registration: world.reset.aircraft[0].registration, type: world.reset.aircraft[0].type, listed: 100, winner: { airline: after.airlines.airlines[0].id, kind: 'lease', amount: 100 * words.later.expensive.times - 1 } }] } };
  greatReset.daily(after, quiet, on(words.later.waiting.weeks) - DAY); assert.deepEqual(quiet.greatReset.told, []);
});
test('a second airline of the player\'s joins the same world, and isn\'t told old news', () => {
  const other = bringForward(newSister(after, later, { n: 1, amount: 5e6, found: { at: on(6), name: 'Other Air', iata: 'O7', icao: 'OTH', home: 'PER', colour: '#07402f' } }, 1), after), then = advance(other, on(7), after);
  assert.ok(then.living); assert.deepEqual(then.greatReset.told, []); assert.ok(!then.notes.some((n) => n.kind === 'welcome')); assert.deepEqual(resetStories(worldFor(after, then), then, fmt), []); assert.ok(isUsableSave(sent(then), 1, after));
});
test('the story is kept when an airline is saved and opened again', () => { const back = unpack(sent(pack(later))); assert.deepEqual(sent(back.greatReset), sent(later.greatReset)); assert.ok(isUsableSave(back, 1, after)); assert.ok(!isUsableSave({ ...sent(later), greatReset: { told: [{ kind: 'nothing', at: 1, facts: {} }], landed: null } }, 1, after)); });

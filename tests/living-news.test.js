// The News about the airlines that run themselves: every reason has words, what is told really happened, and a story that has been told stays the same.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { bringForward, foundAirline } from '../sim/airline.js';
import { DAY, WEEK, mondayOf } from '../sim/clock.js';
import { airportOf } from '../sim/demand.js';
import { worldFor } from '../sim/faces.js';
import { advance } from '../sim/live.js';
import { othersNews, withA } from '../sim/living-news.js';
import { storiesIn, weeksOfNews } from '../sim/newsroom.js';
import { news } from '../sim/story.js';

const START = Date.UTC(2027, 0, 4, 1), on = { ...world, living: { ...world.living, on: true } }, fmt = { whole: String, money: (n) => `$${n}`, percent: (n) => `${Math.round(n * 100)}%`, cents: String, count: (n, one, many) => `${n} ${n === 1 ? one : many}` };
const first = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, START, { ...on, version: 1 }), on), later = advance(first, START + 5 * WEEK.length * DAY, on), after = worldFor(on, later), rules = world.livingNews;
const { day } = later.living, monday = mondayOf(day), [a, b] = after.airlines.airlines.map((x) => x.id), type = 'atr72-600', registration = 'VH-TST';
const withMoves = (moves, more = {}) => ({ ...later, routes: [], ...more, living: { ...later.living, moves: moves.map((m) => ({ day: monday, airline: a, ...m })) } }), read = (save) => othersNews(after, save, monday, fmt), text = (save) => storiesIn(after, save, START + 9 * WEEK.length * DAY, 4, fmt);
const move = (kind, id, facts = {}, more = {}) => ({ kind, because: { id, facts }, ...more }), flown = (kind, id, route, more) => move(kind, id, { route }, { route, type, registration, ...more });

test('every kind of story is written in full, whatever is picked', () => {
  const cases = { 'closed-cannot-pay': [move('closed', 'cannot-pay', { aircraft: 3 })], 'closed-losing-money': [move('closed', 'losing-money', { aircraft: 0 })], 'started-new-owners': [move('started', 'new-owners', { since: monday - 200 })], 'started-first-day': [move('started', 'first-day')], 'trouble-cannot-pay': [move('trouble', 'cannot-pay')],
    'fare-down-price-war': [move('fare-down', 'price-war', { route: 'MEL-SYD', filled: 0.8 }, { route: 'MEL-SYD' })], 'fare-down-undercut-you': [move('fare-down', 'undercut', { by: 'you', theirs: 80, filled: 0.5 }, { route: 'MEL-SYD' })], 'fare-down-undercut': [move('fare-down', 'undercut', { by: b, theirs: 80, filled: 0.5 }, { route: 'MEL-SYD' })], 'fare-down-empty-flights': [move('fare-down', 'empty-flights', { filled: 0.4 }, { route: 'MEL-SYD' })], 'fare-up-full-flights': [move('fare-up', 'full-flights', { filled: 1 }, { route: 'MEL-SYD' })] };
  for (const id of ['new-aircraft', 'better-elsewhere', 'losing-money']) cases[`opened-${id}`] = [flown('opened', id, 'MEL-SYD')]; for (const id of ['better-elsewhere', 'losing-money']) { cases[`moved-${id}`] = [flown('left', id, 'BNE-SYD'), flown('opened', id, 'MEL-SYD')]; cases[`left-${id}`] = [flown('left', id, 'BNE-SYD')]; }
  for (const id of ['cannot-pay', 'losing-money', 'old-aircraft']) cases[`retired-${id}`] = [flown('left', id, 'BNE-SYD'), move('retired', id, {}, { type, registration })];
  for (const [name, moves] of Object.entries(cases)) {
    const [story, ...more] = read(withMoves(moves)); assert.equal(more.length, 0, name); assert.equal(story?.name, name); assert.deepEqual(Object.keys(story.set).filter((k) => !['headlines', 'leads', 'ends'].includes(k)), []);
    for (const line of [...story.set.headlines, ...story.set.leads, ...(story.set.ends ?? [])]) for (const [, key] of line.matchAll(/\{(\w+)\}/g)) assert.ok(story.words[key] !== undefined && !/undefined|NaN|null|\$0/.test(story.words[key]), `${name}: ${key} in "${line}"`);
  }
  const deals = ['codeshare', 'host'].map((kind) => read(withMoves([], { partnerships: { ...later.partnerships, rivals: [{ airline: a, with: b, kind, day: monday, until: monday + 100 }] } }))[0]); assert.deepEqual(deals.map((x) => x.name), ['rival-codeshare', 'rival-host']); assert.equal(deals[0].words.you, 'Test Air');
  assert.deepEqual([...Object.keys(cases), ...deals.map((x) => x.name)].sort(), Object.keys(rules.stories).sort()); for (const name of [...rules.big, ...Object.keys(rules.photos)]) assert.ok(rules.stories[name], name); for (const photo of Object.values(rules.photos)) assert.ok(world.photos[photo]);
});
test('every reason the airlines really give has words, or is left out on purpose', () => {
  const quiet = ['aircraft', 'more', 'fewer'], given = new Set(later.living.moves.filter((m) => m.because && !quiet.includes(m.kind)).map((m) => `${m.kind}-${m.because.id}${m.because.facts.by === 'you' ? '-you' : ''}`)); assert.ok(given.has('opened-new-aircraft'));
  // An aircraft given up takes its routes with it, so leaving a route for that reason is told as part of it.
  for (const name of given) assert.ok(rules.stories[name] || name === 'left-cannot-pay' || name === 'left-old-aircraft', name);
});
test('each story is about something that happened that day, and an airline has one a week at most, or its big news', () => {
  let near = 0; for (let back = 0; back < 4; back++) {
    const from = monday - back * WEEK.length, list = othersNews(after, later, from, fmt), seen = new Set(); for (const s of list) { assert.ok(s.day >= from && s.day < from + WEEK.length); assert.ok(later.living.moves.some((m) => m.day === s.day && m.airline === s.airline)); if (!rules.big.includes(s.name)) { assert.ok(!seen.has(s.airline), s.airline); near += s.more.near; } seen.add(s.airline); }
    assert.ok(list.filter((s) => !s.more.near && !rules.big.includes(s.name)).length <= WEEK.length * rules.aDay);
  } assert.equal(near, 0, 'nothing is near a player without routes');
});
test('the player\'s own routes come first', () => { const mine = withMoves([], { routes: [{ id: 'MEL-SYD' }] }), moves = [move('fare-down', 'undercut', { by: 'you', theirs: 80, filled: 0.5 }, { route: 'MEL-SYD' }), flown('opened', 'new-aircraft', 'BNE-CNS', { airline: b, registration: 'VH-TSU' })], list = read({ ...withMoves(moves), routes: mine.routes }); assert.deepEqual(list.map((s) => [s.name, s.more.near]), [['fare-down-undercut-you', true], ['opened-new-aircraft', false]]); });
test('a story that has been told is still there, in the same words, at the end of the week', () => {
  const whole = (save, now) => storiesIn(after, save, now, 0, fmt).filter((s) => s.airline).map(({ id, at, headline, text: words }) => ({ id, at, headline, text: words })); let save = later, before = [];
  for (let n = 1; n <= WEEK.length - 1; n++) { const now = START + (5 * WEEK.length + n) * DAY - 1; save = advance(save, now, on); const all = whole(save, now); for (const s of before) assert.deepEqual(all.find((x) => x.id === s.id), s); before = all; } assert.ok(before.length > 3, `${before.length} stories`);
});
test('the first day\'s airlines are in the first News only, and later ones have a story', () => { assert.ok(!Array.from({ length: weeksOfNews(after, later, START + 5 * WEEK.length * DAY) }, (_, i) => storiesIn(after, later, START + 5 * WEEK.length * DAY, i, fmt)).flat().some((s) => s.id.includes(':started-first-day:') && s.at < START + DAY)); assert.equal(text(withMoves([move('started', 'first-day', {}, { day: later.living.began })])).filter((s) => s.airline).length, 0); });
test('Route Changes has every change of the week it is under', () => { const [, last] = news(after, later, START + 5 * WEEK.length * DAY), opened = later.living.moves.filter((m) => m.kind === 'opened' && m.day >= last.monday && m.day < last.monday + WEEK.length); assert.equal(last.items.filter((x) => x.kind === 'opened').flatMap((x) => x.routes).length, opened.length); assert.ok(opened.length); });
test('a or an', () => { assert.equal(withA('ATR 72-600'), 'an ATR 72-600'); assert.equal(withA('Boeing 737-800'), 'a Boeing 737-800'); assert.ok(airportOf(world, 'MEL')); });

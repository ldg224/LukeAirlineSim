// The News about the airlines that run themselves: every reason has words, what is told really happened, and a story that has been told stays the same.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { bringForward, foundAirline } from '../sim/airline.js';
import { DAY, WEEK, mondayOf, momentOf } from '../sim/clock.js';
import { airportOf } from '../sim/demand.js';
import { worldFor } from '../sim/faces.js';
import { advance } from '../sim/live.js';
import { othersNews, sayAll, withA } from '../sim/living-news.js';
import { storiesIn, weeksOfNews } from '../sim/newsroom.js';
import { news } from '../sim/story.js';

const START = Date.UTC(2027, 0, 4, 1), on = { ...world, living: { ...world.living, on: true } }, fmt = { whole: String, money: (n) => `$${n}`, percent: (n) => `${Math.round(n * 100)}%`, cents: String, date: () => '1 March', count: (n, one, many) => `${n} ${n === 1 ? one : many}` };
const first = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, START, { ...on, version: 1 }), on), later = advance(first, START + 5 * WEEK.length * DAY, on), after = worldFor(on, later), rules = world.livingNews;
const { day } = later.living, monday = mondayOf(day), [a, b] = after.airlines.airlines.map((x) => x.id), type = 'atr72-600', registration = 'VH-TST';
const withMoves = (moves, more = {}) => ({ ...later, routes: [], ...more, living: { ...later.living, moves: moves.map((m) => ({ day: monday, airline: a, ...m })) } }), weekly = { ...after, livingNews: { ...rules, everyWeeks: 1 } }, read = (save) => othersNews(weekly, save, monday, fmt), text = (save) => storiesIn(after, save, START + 9 * WEEK.length * DAY, 4, fmt);
const move = (kind, id, facts = {}, more = {}) => ({ kind, because: { id, facts }, ...more }), flown = (kind, id, route, more) => move(kind, id, { route }, { route, type, registration, ...more });

test('every kind of story is written in full, whatever is picked', () => {
  const cases = { 'closed-cannot-pay': [move('closed', 'cannot-pay', { aircraft: 3 })], 'closed-losing-money': [move('closed', 'losing-money', { aircraft: 0 })], 'started-new-owners': [move('started', 'new-owners', { since: monday - 200 })], 'started-first-day': [move('started', 'first-day')], 'trouble-cannot-pay': [move('trouble', 'cannot-pay')],
    'fare-down-price-war': [move('fare-down', 'price-war', { route: 'MEL-SYD', filled: 0.8 }, { route: 'MEL-SYD' })], 'fare-down-undercut-you': [move('fare-down', 'undercut', { by: 'you', theirs: 80, filled: 0.5 }, { route: 'MEL-SYD' })], 'fare-down-undercut': [move('fare-down', 'undercut', { by: b, theirs: 80, filled: 0.5 }, { route: 'MEL-SYD' })], 'fare-down-empty-flights': [move('fare-down', 'empty-flights', { filled: 0.4 }, { route: 'MEL-SYD' })], 'fare-up-full-flights': [move('fare-up', 'full-flights', { filled: 1 }, { route: 'MEL-SYD' })] };
  cases.ordered = [{ kind: 'ordered', type, aircraft: 3, arrives: monday + 60 }]; for (const id of ['cannot-pay', 'losing-money', 'old-aircraft', 'better-elsewhere']) cases[`left-${id}`] = [flown('left', id, 'BNE-SYD')];
  for (const [name, moves] of Object.entries(cases)) {
    const [story, ...more] = read(withMoves(moves, name.startsWith('left') ? { routes: [{ id: 'BNE-SYD' }] } : {})); assert.equal(more.length, 0, name); assert.equal(story?.name, name); assert.deepEqual(Object.keys(story.set).filter((k) => !['headlines', 'leads', 'ends'].includes(k)), []);
    for (const line of [...story.set.headlines, ...story.set.leads, ...(story.set.ends ?? [])]) for (const [, key] of line.matchAll(/\{(\w+)\}/g)) assert.ok(story.words[key] !== undefined && !/undefined|NaN|null|\$0/.test(story.words[key]), `${name}: ${key} in "${line}"`);
  }
  const deals = ['codeshare', 'host'].map((kind) => read(withMoves([], { partnerships: { ...later.partnerships, rivals: [{ airline: a, with: b, kind, day: monday, until: monday + 100, at: 'SYD' }] } }))[0]); assert.deepEqual(deals.map((x) => x.name), ['rival-codeshare', 'rival-host']); assert.equal(deals[0].words.you, 'Test Air'); for (const s of deals) for (const line of [...s.set.headlines, ...s.set.leads, ...s.set.ends]) for (const [, key] of line.matchAll(/\{(\w+)\}/g)) assert.ok(s.words[key], `${s.name}: ${key}`);
  assert.deepEqual([...Object.keys(cases), ...deals.map((x) => x.name)].sort(), Object.keys(rules.stories).sort()); for (const name of [...rules.big, ...Object.keys(rules.photos)]) assert.ok(rules.stories[name], name); for (const photo of Object.values(rules.photos)) assert.ok(world.photos[photo]);
});
test('an aircraft that goes to work, moves or is given back is never a story, and an airline that drops a route is one only for a player who flies there', () => {
  const routine = ['opened', 'more', 'fewer', 'aircraft', 'retired'].map((kind) => flown(kind, 'new-aircraft', 'BNE-SYD')), left = flown('left', 'losing-money', 'BNE-SYD'); assert.deepEqual(read(withMoves([...routine, left])), []);
  assert.deepEqual(read(withMoves([...routine, left], { routes: [{ id: 'BNE-SYD' }] })).map((s) => [s.name, s.more.near]), [['left-losing-money', true]]);
  const news = ['closed', 'started', 'trouble', 'fare-up', 'fare-down', 'left', 'ordered'], given = new Set(later.living.moves.filter((m) => m.because && news.includes(m.kind)).map((m) => `${m.kind}-${m.because.id}${m.because.facts.by === 'you' ? '-you' : ''}`)); for (const name of given) assert.ok(rules.stories[name], name);
});
test('an order is one story however many aircraft, and says when they come', () => {
  const say = (count) => text(withMoves([{ kind: 'ordered', type, day, aircraft: count, arrives: day + 60 }])).find((s) => s.airline === a), [three, one] = [say(3), say(1)]; assert.match(three.headline, /Three/); assert.match(three.text[0], /three new .+s\. The first one arrives on 1 March\.$/); assert.match(one.text[0], /one new .+[^s]\. It arrives on 1 March\.$/);
});
test('orders from a real run are told as they were made: who, how many of which, and the day the first one comes', () => {
  const ordered = later.living.moves.filter((m) => m.kind === 'ordered'), told = Array.from({ length: 5 }, (_, back) => othersNews(after, later, monday - back * WEEK.length, { ...fmt, date: (ms) => String(ms) })).flat().filter((s) => s.name === 'ordered'); assert.ok(ordered.length && told.length, `${ordered.length} orders, ${told.length} told`);
  const { zone } = airportOf(world, 'MEL'); for (const s of told) { const m = ordered.find((x) => x.airline === s.airline && x.day === s.day); assert.ok(m); assert.equal(s.words.count, rules.numbers[m.aircraft]); assert.ok(s.words.arrives.includes(String(momentOf(m.arrives, 0, zone)))); assert.equal(s.words.types.endsWith('s'), m.aircraft > 1); }
  const written = Array.from({ length: 5 }, (_, back) => storiesIn(after, later, START + 5 * WEEK.length * DAY, back, fmt)).flat().filter((s) => s.id.includes(':ordered:')); assert.ok(written.length); for (const s of written) assert.ok(!/undefined|NaN|\{/.test(`${s.headline} ${s.text.join(' ')}`), s.headline);
});
test('an airline far from the player is never in the News for the same thing two weeks running', () => {
  const seen = Array.from({ length: 5 }, (_, back) => othersNews(after, later, monday - back * WEEK.length, { ...fmt, date: String }).filter((s) => !s.more.near && !rules.big.includes(s.name)).map((s) => `${s.airline} ${s.name.split('-').slice(0, 2).join('-')}`)); assert.ok(seen.flat().length);
  seen.slice(1).forEach((week, i) => assert.deepEqual(week.filter((x) => seen[i].includes(x)), []));
});
test('the first News and the player’s own first story say how many new airlines there are, in words up to ten', () => {
  const nine = { ...after, airlines: { ...after.airlines, airlines: after.airlines.airlines.slice(0, 9) } }, told = (w) => storiesIn(w, first, START, 0, fmt).filter((s) => s.id === 'began' || s.own).map((s) => s.text.join(' ')); assert.equal(told(nine).length, 2); for (const text of told(nine)) assert.ok(text.includes('ten new airlines'), text);
  for (const text of told(after)) assert.ok(text.includes(`${after.airlines.airlines.length + 1} new airlines`), text);
});
test('a move of a kind the News has never seen, or without a reason, never stops the page', () => { for (const kind of ['something-new', 'started', 'closed', 'trouble', 'fare-up', 'fare-down', 'left', 'ordered', 'opened', 'retired']) assert.deepEqual(read(withMoves([{ kind, route: 'MEL-SYD', aircraft: 1, arrives: day, type }], { routes: [{ id: 'MEL-SYD' }] })).map((s) => s.name), kind === 'ordered' ? ['ordered'] : [], kind); });
test('an airline that starts later had its licence all along, and has its first aircraft', () => {
  const late = later.living.began + 12, on_ = mondayOf(late), [s] = othersNews(after, withMoves([move('started', 'first-day', {}, { day: late }), move('aircraft', 'x', {}, { day: late, type, registration })]), on_, fmt).filter((x) => x.name === 'started-first-day'); assert.equal(s.words.waited, '12 days'); assert.match(s.words.firstPlane, /ATR/);
});
test('names in a row never leave one over', () => { assert.equal(sayAll(['A'], 3, fmt), 'A'); assert.equal(sayAll(['A', 'B', 'C', 'D'], 3, fmt), 'A, B, C and D'); assert.equal(sayAll(['A', 'B', 'C', 'D', 'E'], 3, fmt), 'A, B, C and 2 more'); });
test('each story is about something that happened that day, and an airline has one a week at most, or its big news', () => {
  let near = 0; for (let back = 0; back < 4; back++) {
    const from = monday - back * WEEK.length, list = othersNews(after, later, from, fmt), seen = new Set(); for (const s of list) { assert.ok(s.day >= from && s.day < from + WEEK.length); assert.ok(later.living.moves.some((m) => m.day === s.day && m.airline === s.airline)); if (!rules.big.includes(s.name)) { assert.ok(!seen.has(s.airline), s.airline); near += s.more.near; } seen.add(s.airline); }
    assert.ok(list.filter((s) => !s.more.near && !rules.big.includes(s.name)).length <= WEEK.length * rules.aDay);
  } assert.equal(near, 0, 'nothing is near a player without routes');
});
test('the player\'s own routes come first', () => { const mine = withMoves([], { routes: [{ id: 'MEL-SYD' }] }), moves = [move('fare-down', 'undercut', { by: 'you', theirs: 80, filled: 0.5 }, { route: 'MEL-SYD' }), move('fare-up', 'full-flights', { route: 'BNE-CNS', filled: 1 }, { airline: b, route: 'BNE-CNS' })], list = read({ ...withMoves(moves), routes: mine.routes }); assert.deepEqual(list.map((s) => [s.name, s.more.near]), [['fare-down-undercut-you', true], ['fare-up-full-flights', false]]); });
test('a story that has been told is still there, in the same words, at the end of the week', () => {
  const whole = (save, now) => storiesIn(after, save, now, 0, fmt).filter((s) => s.airline).map(({ id, at, headline, text: words }) => ({ id, at, headline, text: words })); let save = later, before = [];
  for (let n = 1; n <= WEEK.length - 1; n++) { const now = START + (5 * WEEK.length + n) * DAY - 1; save = advance(save, now, on); const all = whole(save, now); for (const s of before) assert.deepEqual(all.find((x) => x.id === s.id), s); before = all; } assert.ok(before.length);
  // The same with fares, which change on most days once there are airlines to fly against.
  const ids = after.airlines.airlines.map((x) => x.id), fares = ids.map((id, n) => ({ ...move(n % 2 ? 'fare-up' : 'fare-down', n % 2 ? 'full-flights' : 'empty-flights', { route: 'MEL-SYD', filled: 0.5 }), airline: id, route: 'MEL-SYD', day: monday + (n % WEEK.length) })), upTo = (last) => read(withMoves(fares.filter((m) => m.day <= last))), all = upTo(monday + WEEK.length); assert.ok(all.length > 3 && all.length <= 2 * rules.sameAWeek);
  for (let d = monday; d < monday + WEEK.length; d++) assert.deepEqual(upTo(d), all.filter((s) => s.day <= d));
});
test('the first day\'s airlines are in the first News only, and later ones have a story', () => { assert.ok(!Array.from({ length: weeksOfNews(after, later, START + 5 * WEEK.length * DAY) }, (_, i) => storiesIn(after, later, START + 5 * WEEK.length * DAY, i, fmt)).flat().some((s) => s.id.includes(':started-first-day:') && s.at < START + DAY)); assert.equal(text(withMoves([move('started', 'first-day', {}, { day: later.living.began })])).filter((s) => s.airline).length, 0); });
test('Route Changes has every change of the week it is under', () => { const [, last] = news(after, later, START + 5 * WEEK.length * DAY), opened = later.living.moves.filter((m) => m.kind === 'opened' && m.day >= last.monday && m.day < last.monday + WEEK.length); assert.equal(last.items.filter((x) => x.kind === 'opened').flatMap((x) => x.routes).length, opened.length); assert.ok(opened.length); });
test('a or an', () => { assert.equal(withA('ATR 72-600'), 'an ATR 72-600'); assert.equal(withA('Boeing 737-800'), 'a Boeing 737-800'); assert.ok(airportOf(world, 'MEL')); });

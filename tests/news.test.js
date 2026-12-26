// News stories come from what really happened, and your own announcements keep to their limits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { bringForward, foundAirline, isUsableSave } from '../sim/airline.js';
import { DAY } from '../sim/clock.js';
import { storiesIn, weeksOfNews } from '../sim/newsroom.js';
import { photoOf, postsLeft, publish, takeDown } from '../sim/systems/news.js';

const start = Date.parse('2026-12-07T00:00:00Z'), now = start + 60 * DAY, zone = 'Australia/Sydney', fmt = { whole: String, percent: (n) => `${Math.round(n * 100)}%`, cents: (n) => `$${n.toFixed(2)}`, count: (n, one, many) => `${n} ${n === 1 ? one : many}` };
const save = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, start, { ...world, version: 1 }), world);
test('every story is written in full, dated in the past and never repeated', () => {
  const weeks = weeksOfNews(world, save, now), all = Array.from({ length: weeks }, (_, i) => storiesIn(world, save, now, i, fmt)).flat(); assert.ok(all.length > weeks, `${all.length} stories`);
  for (const s of all) { assert.ok(s.at <= now); assert.doesNotMatch(`${s.headline} ${s.text.join(' ')}`, /[{}]|undefined|NaN/); if (s.picture?.photo) assert.ok(world.photos[s.picture.photo]); }
  assert.equal(new Set(all.map((s) => s.id)).size, all.length); assert.ok(all.some((s) => s.own)); assert.deepEqual(storiesIn(world, save, now, 1, fmt), storiesIn(world, save, now, 1, fmt));
});
test('an announcement whose picture has left the game still opens, without it', () => {
  const [kept] = Object.keys(world.photos), post = { id: 1, at: now, headline: 'We Have Biscuits', body: 'Every seat now comes with a biscuit.', edited: null, photo: 'a220' }, old = { ...save, news: { ...save.news, posts: [post], next: 2 } };
  assert.ok(isUsableSave(old, 1, world)); assert.equal(photoOf(world, bringForward(old, world).news.posts[0]), null); assert.equal(photoOf(world, { photo: kept }), kept); assert.equal(photoOf(world, null), null);
});
test('announcements keep to their length and to so many a day, and can be changed or taken down', () => {
  const mine = structuredClone(save.news), good = { headline: 'We Have Biscuits', body: 'Every seat now comes with a biscuit.', photo: 'no-such-photo' };
  assert.equal(publish(world, mine, { ...good, headline: ' a ' }, now, zone).problem.kind, 'headline'); assert.equal(publish(world, mine, { ...good, body: 'Short' }, now, zone).problem.kind, 'body');
  for (let i = 0; i < world.news.post.aDay; i++) assert.equal(publish(world, mine, good, now, zone).photo, null);
  assert.equal(publish(world, mine, good, now, zone).problem.kind, 'aDay'); assert.equal(postsLeft(world, mine, now + DAY, zone), world.news.post.aDay);
  const [first] = mine.posts; publish(world, mine, { ...good, id: first.id, headline: 'No More Biscuits' }, now, zone); assert.equal(first.headline, 'No More Biscuits'); assert.ok(isUsableSave({ ...save, news: mine }, 1, world));
  takeDown(mine, first.id); assert.equal(mine.posts.length, world.news.post.aDay - 1);
});

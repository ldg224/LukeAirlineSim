// News: your own announcements, and which stories you have seen. The stories themselves are worked out in sim/newsroom.js. What this can plug into is listed at the top of sim/systems.js.
// save.news is { posts, next, seen }. A post is { id, at, headline, body, photo, edited }.
import { localAt } from '../clock.js';

const within = (text, [least, most]) => text.trim().length >= least && text.trim().length <= most;
export const news = {
  data: ['news', 'living-news'],
  fill: (world, save, mine) => mine ?? { posts: [], next: 1, seen: save.advancedTo ?? save.foundedAt },
  usable: (world, mine) => Array.isArray(mine.posts) && Number.isFinite(mine.next) && Number.isFinite(mine.seen) && mine.posts.every((p) => typeof p.headline === 'string' && typeof p.body === 'string' && Number.isFinite(p.at) && (p.photo === null || typeof p.photo === 'string')),
};
export const postsLeft = (world, mine, now, zone) => Math.max(0, world.news.post.aDay - mine.posts.filter((p) => localAt(p.at, zone).day === localAt(now, zone).day).length);
// What is wrong with an announcement, or null: headline or body.
export const postProblem = (world, { headline, body }) => (!within(headline, world.news.post.headline) ? 'headline' : !within(body, world.news.post.body) ? 'body' : null);
// The picture an announcement has. An older one may name a picture the game no longer has, and then it has none.
export const photoOf = (world, post) => (world.photos[post?.photo] ? post.photo : null);
export function publish(world, mine, { id, headline, body, photo }, now, zone) {
  const kind = postProblem(world, { headline, body }), old = id && mine.posts.find((p) => p.id === id), words = { headline: headline.trim(), body: body.trim(), photo: photoOf(world, { photo }) }; if (kind) return { problem: { kind } };
  if (old) { Object.assign(old, words, { edited: now }); return old; }
  if (!postsLeft(world, mine, now, zone)) return { problem: { kind: 'aDay' } };
  const post = { id: mine.next++, at: now, ...words, edited: null }; mine.posts.push(post); return post;
}
export const takeDown = (mine, id) => { mine.posts = mine.posts.filter((p) => p.id !== id); };

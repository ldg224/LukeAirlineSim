// News: stories about what every airline has been doing, your own announcements, and the plain list of route changes. #news/yours, #news/changes and #news/write open the other parts.
import { esc, icon, listMore, nothingYet, photo, placeName, pageHead } from '../dom.js';
import { named, tail } from '../tail.js';
import { createLiveMap } from '../livemap.js';
import { airlineOf } from '../../sim/airlines.js';
import { airportOf } from '../../sim/demand.js';
import { DAY, WEEK } from '../../sim/clock.js';
import { isLiving } from '../../sim/living.js';
import { storiesIn, weeksOfNews } from '../../sim/newsroom.js';
import { news } from '../../sim/story.js';
import { photoOf, postProblem, postsLeft, publish, takeDown } from '../../sim/systems/news.js';
import { openRoutes } from '../../sim/open-routes.js';
import { eventWords } from '../events.js';
import { yourZone } from '../your-time.js';

export const styles = ['story.tokens', 'story', 'news.tokens', 'news'];
export const needs = ['story'];
const PARTS = [['', 'Stories'], ['yours', 'Your Announcements'], ['changes', 'Route Changes']];

export function show(root, ctx, part = '', id = '') {
  if (part === 'write') return write(root, ctx, ctx.save.news.posts.find((p) => p.id === Number(id)));
  const view = PARTS.some(([key]) => key === part) ? part : '';
  root.innerHTML = `<div class="page"><header class="news-head">${pageHead('News', 'What every airline in the world has been doing.')}<a class="button is-main" href="#news/write">Write an Announcement</a></header><nav class="news-tabs" aria-label="News">${PARTS.map(([key, name]) => `<a href="#news${key && `/${key}`}" ${key === view ? 'aria-current="page"' : ''}>${name}</a>`).join('')}</nav><div data-part></div></div>`;
  const box = root.querySelector('[data-part]'); return view === 'changes' ? changes(box, ctx) : feed(box, ctx, view === 'yours');
}

// Your own announcements, as stories.
const posted = (world, save) => save.news.posts.map((p) => ({ id: `post:${p.id}`, post: p, at: p.at, airline: null, own: true, near: false, headline: p.headline, text: p.body.split(/\n\s*\n/), routes: [], picture: photoOf(world, p) ? { photo: p.photo } : null }));

function feed(box, ctx, yours) {
  const { world, save, fmt, home } = ctx, rules = world.news, now = ctx.now(), last = weeksOfNews(world, save, now), seen = save.news.seen, open = new Set(), city = (c) => esc(placeName(airportOf(world, c))), found = []; let back = 0, maps = [];
  // Weeks with nothing in them are passed over, so asking for older news always brings some while there is any.
  const older = (n) => { const before = found.length; for (let until = Math.min(last, back + n); back < until || (back < last && found.length === before); back++) found.push(...storiesIn(world, save, now, back, fmt)); };
  if (!yours) older(rules.weeksFirst);
  const picture = (s) => {
    const p = s.picture; if (!p) return '';
    if (p.photo) return photo(world.photos[p.photo], 'news-pic');
    if (p.map) return `<div class="news-pic live-map" data-map="${esc(s.id)}"></div>`;
    const x = airlineOf(world, s.airline); return `<div class="news-pic is-sale" style="--c:${esc(x.colour)}">${tail(x)}<b>${fmt.percent(p.off / 100)} Off</b></div>`;
  };
  const card = (s, lead) => {
    const who = s.own ? save.airline : s.airline && airlineOf(world, s.airline), long = s.text.join('').length > rules.post.foldAt, name = who ? (s.own ? named(who) : `<a href="#airlines/${who.id}">${named(who)}</a>`) : `<span class="airline-name">${s.desk ? '' : icon('gauge')}<span>${esc(s.desk ?? rules.fuelDesk)}</span></span>`, shown = s.routes.slice(0, rules.linksShown);
    return `<article class="card news-story ${lead ? 'is-lead' : ''} ${s.picture ? '' : 'is-plain'}">${picture(s)}<div class="news-text"><p class="news-who">${name}<time>${fmt.shortDay(s.at, yourZone())}${s.post?.edited ? ', Edited' : ''}</time>${s.near ? '<em>Your Route</em>' : ''}${!s.own && s.at > seen ? '<em class="is-new">New</em>' : ''}</p>
      <h2>${esc(s.headline)}</h2><div class="${long && !open.has(s.id) ? 'is-folded' : ''}">${s.text.map((t) => `<p>${esc(t).replaceAll('\n', '<br>')}</p>`).join('')}</div>${long ? `<button type="button" class="text-button" data-fold="${esc(s.id)}">${open.has(s.id) ? 'Show Less' : 'Read More'}</button>` : ''}
      ${shown.length ? `<p class="news-links">${shown.map((r) => `<a class="row-button" href="#market-overview/${r}">${r.split('-').map(city).join(' to ')}</a>`).join('')}${s.routes.length > shown.length ? '<a href="#news/changes">All of Them</a>' : ''}</p>` : ''}${s.post ? `<p class="news-links"><a href="#news/write/${s.post.id}">Edit</a><button type="button" class="text-button" data-drop="${s.post.id}">Take Down</button></p>` : ''}</div></article>`;
  };
  function draw() {
    for (const m of maps) m.destroy(); maps = [];
    // Your announcements sit among the stories of the weeks on show.
    const from = back < last ? Math.min(...found.map((s) => s.at)) : -Infinity, list = [...(yours ? [] : found), ...posted(world, save).filter((s) => yours || s.at >= from)].sort((a, b) => b.at - a.at);
    box.innerHTML = list.length ? `<div class="news-feed">${list.map((s, i) => card(s, !i && !yours)).join('')}</div>${!yours && back < last ? '<p class="news-more"><button type="button" class="button" data-older>Load Older News</button></p>' : ''}` : (yours ? nothingYet('No Announcements Yet', 'Tell the region about a new route, a new aircraft or anything else.') : `${nothingYet('No News Yet', 'Stories appear here through the week, when something happens.')}${back < last ? '<p class="news-more"><button type="button" class="button" data-older>Load Older News</button></p>' : ''}`);
    for (const el of box.querySelectorAll('[data-map]')) { const s = list.find((x) => x.id === el.dataset.map), routes = s.picture.map.map((r) => r.split('-').map((c) => airportOf(world, c))), map = createLiveMap(el, world); map.draw({ places: [...new Set(routes.flat())], routes, flying: [], label: `Map: ${s.headline}` }); maps.push(map); }
  }
  box.onclick = (e) => {
    const d = e.target.closest('button')?.dataset; if (!d) return;
    if ('older' in d) { older(rules.weeksMore); draw(); } else if (d.fold) { if (!open.delete(d.fold)) open.add(d.fold); draw(); box.querySelector(`[data-fold="${CSS.escape(d.fold)}"]`)?.focus(); } else if (d.drop) { ctx.act('news', (mine) => takeDown(mine, Number(d.drop))); draw(); ctx.notice('Your announcement has been taken down.'); }
  };
  draw();
  // Saved at once when something here was new, or it would be new again after loading the page again. true: nothing was, so another device needn't be told.
  if (!yours) { save.news.seen = now; ctx.keep(!found.some((s) => !s.own && s.at > seen)); }
  return () => { for (const m of maps) m.destroy(); };
}

// What has been typed is kept while the page is open, so a mistake loses nothing.
function write(root, ctx, old) {
  const { world, save, fmt, home } = ctx, rules = world.news.post, left = postsLeft(world, save.news, ctx.now(), home.zone), draft = { headline: old?.headline ?? '', body: old?.body ?? '', photo: photoOf(world, old) }, back = '#news/yours', count = (key) => `${fmt.whole(draft[key].trim().length)} of ${fmt.whole(rules[key][1])}`;
  root.innerHTML = `<div class="page">${pageHead(old ? 'Edit Your Announcement' : 'Write an Announcement', `From ${esc(save.airline.name)}. It appears in News and nowhere else.`, '', [back, 'Your Announcements'])}
    <form class="card news-form"><div class="field"><label for="news-headline">Headline</label><input id="news-headline" name="headline" maxlength="${rules.headline[1]}" value="${esc(draft.headline)}" autocomplete="off"><span class="hint" data-length="headline"></span></div>
      <div class="field"><label for="news-body">Announcement</label><textarea id="news-body" name="body" rows="8" maxlength="${rules.body[1]}">${esc(draft.body)}</textarea><span class="hint" data-length="body"></span></div>
      <fieldset class="news-photos"><legend>Picture</legend><label class="is-none"><input type="radio" name="photo" value="" ${draft.photo ? '' : 'checked'}><span>No Picture</span></label>${Object.entries(world.photos).map(([key, p]) => `<label><input type="radio" name="photo" value="${esc(key)}" ${draft.photo === key ? 'checked' : ''}><img src="${esc(p.file)}" alt="${esc(p.alt)}" loading="lazy"></label>`).join('')}</fieldset>
      <div class="actions"><button class="button is-main" data-send>${old ? 'Save Changes' : 'Publish'}</button><a class="button" href="${back}">Cancel</a><span class="hint">${old ? '' : left ? `${fmt.count(left, 'announcement', 'announcements')} left today.` : 'You have written all you can today. Come back tomorrow.'}</span></div></form></div>`;
  const form = root.querySelector('form'), check = () => { for (const key of ['headline', 'body']) form.querySelector(`[data-length="${key}"]`).textContent = `${count(key)}. ${draft[key].trim().length < rules[key][0] ? `At least ${fmt.whole(rules[key][0])}.` : ''}`; form.querySelector('[data-send]').disabled = Boolean(postProblem(world, draft)) || (!old && !left); };
  form.oninput = (e) => { draft[e.target.name] = e.target.value; check(); };
  form.onsubmit = (e) => { e.preventDefault(); const done = ctx.act('news', (mine) => publish(world, mine, { ...draft, id: old?.id }, ctx.now(), home.zone)); if (done.problem) { check(); return; } ctx.notice(old ? 'Your changes are saved.' : 'Your announcement is in the news.'); location.hash = back; };
  check(); return () => {};
}

// ---- Every route change, a week at a time
const SHOW = [['', 'Everything'], ['near', 'Your Routes'], ['sale', 'Sales']];
let only = '';

function changes(root, ctx) {
  // Airlines after The Great Reset change their fares one route at a time, so there are no sales to show.
  const { world, save, fmt, home } = ctx, shown = SHOW.filter(([key]) => key !== 'sale' || !isLiving(save)); if (!shown.some(([key]) => key === only)) only = '';
  const { newsPerWeek } = world.story, weeks = news(world, save, ctx.now()), open = new Set(), city = (c) => esc(placeName(airportOf(world, c)));
  const mine = new Set(openRoutes(save).map((r) => r.id)), between = (id) => `<a href="#market-overview/${id}">${id.split('-').map(city).join(' to ')}</a>`, list = (ids) => { const names = [...ids].sort((a, b) => mine.has(b) - mine.has(a)).map(between); return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]; };
  const words = { opened: (x) => `Started flying ${list(x.routes)}.`, closed: (x) => `Stopped flying ${list(x.routes)}.`, sale: (x) => `Took ${fmt.percent(x.percentOff / 100)} off every fare until Sunday.` }, titles = { opened: (x) => (x.routes.length > 1 ? `${fmt.whole(x.routes.length)} New Routes` : 'New Route'), closed: (x) => (x.routes.length > 1 ? `${fmt.whole(x.routes.length)} Routes Dropped` : 'Route Dropped'), sale: () => 'Sale' };
  root.innerHTML = `<div class="story-tools"><p class="dim">${isLiving(save) ? 'Airlines can change their routes on any day.' : 'New timetables start each Monday.'}</p><span class="segment" role="group" aria-label="Show">${shown.map(([key, name]) => `<button type="button" data-only="${key}">${name}</button>`).join('')}</span></div><div data-weeks class="story-weeks"></div>`;
  function draw() {
    for (const b of root.querySelectorAll('[data-only]')) b.setAttribute('aria-pressed', b.dataset.only === only);
    root.querySelector('[data-weeks]').innerHTML = weeks.map((w, i) => {
      const items = w.items.filter((x) => !only || (only === 'sale' ? x.kind === 'sale' : x.near)), own = only ? [] : w.own, most = open.has(w.monday) ? items.length : newsPerWeek, from = w.monday * DAY;
      return `<section class="card"><header class="card-head"><h2>${i ? `${fmt.shortDay(from, 'UTC')} to ${fmt.shortDay(from + (WEEK.length - 1) * DAY, 'UTC')}` : 'This Week'}</h2></header>${own.length || items.length ? `<ul class="story-news">${own.map((x) => { const e = eventWords(ctx, x); return `<li class="is-own"><div>${named(save.airline)}</div><div><b>${e.title}</b><p>${e.text}</p></div></li>`; }).join('')}${items.slice(0, most).map((x) => `<li class="${x.near ? 'is-near' : ''}"><div><a href="#airlines/${x.airline}">${named(airlineOf(world, x.airline))}</a></div><div><b>${titles[x.kind](x)}</b>${x.near ? '<em>Your Route</em>' : ''}<p>${words[x.kind](x)}</p></div></li>`).join('')}</ul>${listMore(fmt, most, items.length, w.monday)}` : `<p class="empty"><b>${only === 'sale' ? 'No Sales' : 'Nothing on Your Routes'}</b>${only === 'sale' ? 'No airline had a sale that week.' : 'No airline joined or left a route you fly that week.'}</p>`}</section>`;
    }).join('');
  }
  root.onclick = (e) => { const d = e.target.closest('button')?.dataset; if (d?.only !== undefined) { only = d.only; draw(); } else if (d?.more) { open.add(Number(d.more)); draw(); } };
  draw(); return () => { root.onclick = null; };
}

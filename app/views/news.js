// The region's news, a week at a time: which airlines opened or closed routes, who has a sale, and what the player did.
import { esc, placeName, pageHead } from '../dom.js';
import { named } from '../tail.js';
import { airlineOf } from '../../sim/airlines.js';
import { airportOf } from '../../sim/demand.js';
import { DAY, WEEK } from '../../sim/clock.js';
import { news } from '../../sim/story.js';
import { eventWords } from '../events.js';

export const styles = ['story.tokens', 'story'];
export const needs = ['story'];
const SHOW = [['', 'Everything'], ['near', 'Your Routes'], ['sale', 'Sales']];
let only = '';

export function show(root, ctx) {
  const { world, save, fmt, home } = ctx, { newsPerWeek } = world.story, weeks = news(world, save, ctx.now()), open = new Set(), city = (c) => esc(placeName(airportOf(world, c)));
  const mine = new Set(save.routes.map((r) => r.id)), between = (id) => `<a href="#market-overview/${id}">${id.split('-').map(city).join(' to ')}</a>`, list = (ids) => { const names = [...ids].sort((a, b) => mine.has(b) - mine.has(a)).map(between); return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]; };
  const words = { opened: (x) => `Started flying ${list(x.routes)}.`, closed: (x) => `Stopped flying ${list(x.routes)}.`, sale: (x) => `Took ${fmt.percent(x.percentOff / 100)} off every fare until Sunday.` }, titles = { opened: (x) => (x.routes.length > 1 ? `${fmt.whole(x.routes.length)} New Routes` : 'New Route'), closed: (x) => (x.routes.length > 1 ? `${fmt.whole(x.routes.length)} Routes Dropped` : 'Route Dropped'), sale: () => 'Sale' };
  root.innerHTML = `<div class="page">${pageHead('News', 'What every airline in the region has been doing. New timetables start each Monday.')}<div class="story-tools"><span class="segment" role="group" aria-label="Show">${SHOW.map(([key, name]) => `<button type="button" data-only="${key}">${name}</button>`).join('')}</span></div><div data-weeks class="story-weeks"></div></div>`;
  function draw() {
    for (const b of root.querySelectorAll('[data-only]')) b.setAttribute('aria-pressed', b.dataset.only === only);
    root.querySelector('[data-weeks]').innerHTML = weeks.map((w, i) => {
      const items = w.items.filter((x) => !only || (only === 'sale' ? x.kind === 'sale' : x.near)), own = only ? [] : w.own, most = open.has(w.monday) ? items.length : newsPerWeek, from = w.monday * DAY;
      return `<section class="card"><header class="card-head"><h2>${i ? `${fmt.shortDay(from, 'UTC')} to ${fmt.shortDay(from + (WEEK.length - 1) * DAY, 'UTC')}` : 'This Week'}</h2></header>${own.length || items.length ? `<ul class="story-news">${own.map((x) => { const e = eventWords(ctx, x); return `<li class="is-own"><div>${named(save.airline)}</div><div><b>${e.title}</b><p>${e.text}</p></div></li>`; }).join('')}${items.slice(0, most).map((x) => `<li class="${x.near ? 'is-near' : ''}"><div><a href="#airlines/${x.airline}">${named(airlineOf(world, x.airline))}</a></div><div><b>${titles[x.kind](x)}</b>${x.near ? '<em>Your Route</em>' : ''}<p>${words[x.kind](x)}</p></div></li>`).join('')}</ul>${items.length > most ? `<p class="story-more"><button type="button" class="button" data-more="${w.monday}">Show All ${fmt.whole(items.length)}</button></p>` : ''}` : `<p class="empty"><b>${only === 'sale' ? 'No Sales' : 'Nothing on Your Routes'}</b>${only === 'sale' ? 'No airline had a sale that week.' : 'No airline joined or left a route you fly that week.'}</p>`}</section>`;
    }).join('');
  }
  root.onclick = (e) => { const d = e.target.closest('button')?.dataset; if (d?.only !== undefined) { only = d.only; draw(); } else if (d?.more) { open.add(Number(d.more)); draw(); } };
  draw(); return () => { root.onclick = null; };
}

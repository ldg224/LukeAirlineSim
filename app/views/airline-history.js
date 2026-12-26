// The player's airline so far: what it is, the milestones it has reached and the next ones, its best days, and everything it has done.
import { esc, icon, placeName } from '../dom.js';
import { pictureOfFleet } from '../aircraft-picture.js';
import { tail } from '../tail.js';
import { DAY } from '../../sim/clock.js';
import { daysFlown, milestones, timeline } from '../../sim/story.js';
import { eventWords } from '../events.js';

export const styles = ['airline-pages.tokens', 'airline-pages', 'story.tokens', 'story', 'plane.tokens', 'plane', 'aircraft-picture'];
export const needs = ['story', 'planes'];

export function show(root, ctx) {
  const { world, save, fmt, home } = ctx, days = daysFlown(world, save), goals = milestones(world, save), past = timeline(world, save).filter((x) => x.kind !== 'milestone'), add = (key) => days.reduce((n, d) => n + d[key], 0), { zone } = home, { about, hubs = [] } = save.company ?? {}, port = (iata) => world.airports.find((a) => a.iata === iata), first = port(save.airline.began ?? save.airline.home); let most = world.story.rows, kind = 'all';
  const age = Math.floor((ctx.now() - save.foundedAt) / DAY), best = (key) => days.reduce((top, d) => (d[key] > (top?.[key] ?? 0) ? d : top), null), rich = best('profit'), full = best('passengers'), done = goals.filter((g) => g.have >= g.goal), next = goals.filter((g) => g.have < g.goal).sort((a, b) => b.have / b.goal - a.have / a.goal), fact = ([name, value, note]) => `<div><dt>${name}</dt><dd>${value}</dd><p>${note}</p></div>`, none = '<span class="dim">-</span>';
  const words = (g) => `<span>${esc(g.name)}${g.about ? `<small>${esc(g.about)}</small>` : ''}</span>`, size = (g, n) => (g.unit ? fmt.km(n) : fmt.whole(n));
  root.innerHTML = `<div class="page"><header class="page-head"><div class="al-who">${tail(save.airline)}<div><h1>${esc(save.airline.name)}</h1><p>${esc(save.airline.iata)}, ${esc(save.airline.icao)}. Founded in ${esc(placeName(first))} on ${fmt.date(save.foundedAt, zone)}${age ? `, ${fmt.count(age, 'day', 'days')} ago` : ''}</p>${hubs.length ? `<p>${hubs.length > 1 ? 'Hubs' : 'Hub'}: ${hubs.map((c) => `<a href="#airports/${c}">${esc(placeName(port(c)))}</a>`).join(', ')}</p>` : ''}</div></div></header>
    <section class="card al-hero">${pictureOfFleet(world, save, '', { small: false })}${about ? `<p class="al-about">${esc(about)}</p>` : ''}
      <dl class="strip al-strip">${[['Passengers Carried', fmt.whole(add('passengers')), 'Since the first flight'], ['Flights Landed', fmt.whole(add('flights')), `On ${fmt.count(days.length, 'day', 'days')}`], ['Best Day', rich ? fmt.money(rich.profit) : none, rich ? `Flight profit, ${fmt.shortDay(rich.at, 'UTC')}` : 'No profitable day yet'], ['Busiest Day', full ? fmt.whole(full.passengers) : none, full ? `Passengers, ${fmt.shortDay(full.at, 'UTC')}` : 'No passengers yet']].map(fact).join('')}</dl></section>
    <div class="pair"><section class="card"><header class="card-head"><div><h2>Milestones</h2><p>${fmt.whole(done.length)} of ${fmt.whole(goals.length)} reached.</p></div></header>
        ${next.length ? `<h3 class="al-group">Next</h3><ul class="al-goals">${next.map((g) => `<li>${words(g)}${g.goal > 1 ? `<span class="meter"><i style="--v:${g.have / g.goal}"></i></span><small>${size(g, g.have)} of ${size(g, g.goal)}</small>` : '<small>To Do</small>'}</li>`).join('')}</ul>` : ''}
        ${done.length ? `<h3 class="al-group">Reached</h3><ul class="al-goals">${done.sort((a, b) => (b.at ?? 0) - (a.at ?? 0)).map((g) => `<li class="is-done">${icon('check')}${words(g)}<small>${g.at ? fmt.shortDay(g.at, zone) : 'Done'}</small></li>`).join('')}</ul>` : ''}</section>
      <section class="card"><header class="card-head"><h2>What Happened</h2><select data-kind class="al-pick" aria-label="What to show">${Object.entries(world.story.historyKinds).map(([id, name]) => `<option value="${id}">${name}</option>`).join('')}</select></header><div data-past></div></section></div></div>`;
  const box = root.querySelector('[data-past]');
  function draw() { const list = past.filter((x) => kind === 'all' || x.kind === kind); box.innerHTML = list.length ? `<ul class="story-list">${list.slice(0, most).map((x) => { const e = eventWords(ctx, x); return `<li><time>${fmt.shortDay(x.at, zone)}</time><div><b>${e.title}</b><p>${e.text}</p></div></li>`; }).join('')}</ul>${list.length > most ? `<p class="story-more"><button type="button" class="button" data-more>Show More</button><span>${fmt.whole(most)} of ${fmt.whole(list.length)}</span></p>` : ''}` : `<p class="empty"><b>Nothing Yet</b>${kind === 'anniversary' ? 'The first one is a month after you started.' : 'It is listed here once it happens.'}</p>`; }
  root.querySelector('[data-kind]').onchange = (e) => { kind = e.target.value; most = world.story.rows; draw(); };
  box.onclick = (e) => { if (e.target.closest('[data-more]')) { most += world.story.rows; draw(); } };
  draw();
}

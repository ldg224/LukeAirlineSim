// The player's airline so far: what it is, the milestones it has reached and the next ones, its best days, and everything it has done.
import { esc, icon, placeName } from '../dom.js';
import { tail } from '../tail.js';
import { DAY } from '../../sim/clock.js';
import { daysFlown, milestones, timeline } from '../../sim/story.js';
import { eventWords } from '../events.js';

export const styles = ['airports.tokens', 'airports', 'airlines.tokens', 'airlines', 'story.tokens', 'story'];
export const needs = ['story', 'airport-pages'];

export function show(root, ctx) {
  const { world, save, fmt, home } = ctx, days = daysFlown(world, save), goals = milestones(world, save), past = timeline(world, save).filter((x) => x.kind !== 'milestone'), add = (key) => days.reduce((n, d) => n + d[key], 0), { zone } = home; let most = world.story.rows;
  const age = Math.floor((ctx.now() - save.foundedAt) / DAY), best = (key) => days.reduce((top, d) => (d[key] > (top?.[key] ?? 0) ? d : top), null), rich = best('profit'), full = best('passengers'), done = goals.filter((g) => g.have >= g.goal), next = goals.filter((g) => g.have < g.goal), fact = ([name, value, note]) => `<div><dt>${name}</dt><dd>${value}</dd><p>${note}</p></div>`, none = '<span class="dim">-</span>';
  root.innerHTML = `<div class="page"><section class="card port-top"><header><div><span class="line-tail">${tail(save.airline)}</span><div><h1>${esc(save.airline.name)}</h1><p>${esc(save.airline.iata)}, ${esc(save.airline.icao)}. Founded in ${esc(placeName(home))} on ${fmt.date(save.foundedAt, zone)}${age ? `, ${fmt.count(age, 'day', 'days')} ago` : ''}</p></div></div></header>
      <dl class="port-facts">${[['Passengers Carried', fmt.whole(add('passengers')), 'Since the first flight'], ['Flights Landed', fmt.whole(add('flights')), `On ${fmt.count(days.length, 'day', 'days')}`], ['Best Day', rich ? fmt.money(rich.profit) : none, rich ? `Flight profit, ${fmt.shortDay(rich.at, 'UTC')}` : 'No profitable day yet'], ['Busiest Day', full ? fmt.whole(full.passengers) : none, full ? `Passengers, ${fmt.shortDay(full.at, 'UTC')}` : 'No passengers yet']].map(fact).join('')}</dl></section>
    <div class="pair"><section class="card"><header class="card-head"><div><h2>Milestones</h2><p>${fmt.whole(done.length)} of ${fmt.whole(goals.length)} reached.</p></div></header><ul class="story-goals">${[...next.slice(0, 1), ...done.sort((a, b) => (b.at ?? 0) - (a.at ?? 0)), ...next.slice(1)].map((g) => (g.have >= g.goal ? `<li class="is-done">${icon('check')}<span>${esc(g.name)}</span><small>${g.at ? fmt.shortDay(g.at, zone) : 'Done'}</small></li>` : `<li><i></i><span>${esc(g.name)}${g.goal > 1 ? `<span class="story-bar"><i style="--v:${g.have / g.goal}"></i></span>` : ''}</span><small>${g.goal > 1 ? `${fmt.whole(g.have)} of ${fmt.whole(g.goal)}` : 'To Do'}</small></li>`)).join('')}</ul></section>
      <section class="card"><header class="card-head"><h2>What Happened</h2></header><div data-past></div></section></div></div>`;
  const box = root.querySelector('[data-past]');
  function draw() { box.innerHTML = `<ul class="story-list">${past.slice(0, most).map((x) => { const e = eventWords(ctx, x); return `<li><time>${fmt.shortDay(x.at, zone)}</time><div><b>${e.title}</b><p>${e.text}</p></div></li>`; }).join('')}</ul>${past.length > most ? `<p class="story-more"><button type="button" class="button" data-more>Show More</button><span>${fmt.whole(most)} of ${fmt.whole(past.length)}</span></p>` : ''}`; }
  box.onclick = (e) => { if (e.target.closest('[data-more]')) { most += world.story.rows; draw(); } };
  draw();
}

// Every airline in the region, and a page for each: where it flies, with what, and how it compares. #airlines/<id> opens one.
import { esc, icon, pill, placeName, pageHead } from '../dom.js';
import { withOthers } from '../sister-note.js';
import { tail } from '../tail.js';
import { showAirline } from './airline-page.js';
import { airlineOf, airlinesIn } from '../../sim/airlines.js';
import { airportOf } from '../../sim/demand.js';
import { everyAirline } from '../../sim/world.js';

export const styles = ['airports.tokens', 'airports', 'airlines.tokens', 'airlines'];
export const needs = ['airport-pages', 'airline-pages', 'story', 'alliances'];
const plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(), none = '<span class="dim">-</span>';
let sort = { by: 'passengers', down: true }, land = '', find = '';

export function show(root, ctx, id, part, only) { return id && airlineOf(ctx.world, id) ? showAirline(root, ctx, airlineOf(ctx.world, id), part, only) : showAll(root, ctx); }

function showAll(root, ctx) {
  const { world, save, fmt, isPhone } = ctx, more = ctx.sisters?.count() > 1, whose = (x) => (x.own ? 'You' : x.yours ? 'Also Yours' : ''); let all = everyAirline(world, save, ctx.now()); const kinds = world.airlines.kinds, base = (x) => airportOf(world, x.airline.home), whole = (n) => (n === null ? none : fmt.whole(n)), share = (n) => (n === null ? none : fmt.percent(n));
  const columns = [['name', 'Airline'], ['home', 'Home'], ['aircraft', 'Aircraft', whole], ['routes', 'Routes', whole], ['flights', 'Flights a Week', whole], ['passengers', 'Passengers a Week', whole], ['filled', 'Seats Filled', share]], words = { name: (x) => x.airline.name, home: (x) => placeName(base(x)) };
  const lands = [...new Set(airlinesIn(world).map((x) => airportOf(world, x.home).country))].sort((a, b) => world.region.countries[a].localeCompare(world.region.countries[b]));
  root.innerHTML = `<div class="page">${pageHead('Airlines', `${fmt.whole(all.length - 1 + (ctx.sisters?.count() || 1))} airlines fly in the region, yours included.`)}
    <section class="card"><header class="card-head port-tools"><div class="picker search">${icon('search')}<input type="search" id="line-find" autocomplete="off" spellcheck="false" placeholder="Name, Code or Home" aria-label="Find an airline" value="${esc(find)}"></div>
      <span class="choose"><select id="line-land" aria-label="Country"><option value="">Every Country</option>${lands.map((c) => `<option value="${c}" ${c === land ? 'selected' : ''}>${esc(world.region.countries[c])}</option>`).join('')}</select>${icon('chevron-right')}</span>
      <span class="choose port-sort"><select id="line-sort" aria-label="Order">${columns.map(([key, name]) => `<option value="${key}" ${key === sort.by ? 'selected' : ''}>${name}</option>`).join('')}</select>${icon('chevron-right')}</span></header><div data-list></div></section></div>`;
  const $ = (s) => root.querySelector(s);
  function draw() {
    const way = sort.down ? -1 : 1, list = all.filter((x) => (!land || base(x).country === land) && plain(`${x.airline.name} ${x.airline.iata} ${x.airline.icao} ${placeName(base(x))} ${base(x).iata}`).includes(plain(find.trim()))).sort((a, b) => (words[sort.by] ? words[sort.by](a).localeCompare(words[sort.by](b)) : (a[sort.by] ?? -1) - (b[sort.by] ?? -1)) * way || a.airline.name.localeCompare(b.airline.name));
    const link = (x) => (x.yours ? `<b>${esc(x.airline.name)}</b>` : `<a class="row-button" href="#airlines/${x.airline.id}">${esc(x.airline.name)}</a>`), name = (x) => `<span class="airline-name">${tail(x.airline)}<span>${link(x)} <span class="dim">${esc(x.airline.iata)}</span></span>${more && x.yours && !isPhone() ? pill(whose(x), 'is-good') : ''}</span>`, [, label, show] = columns.find(([key]) => key === (words[sort.by] ? 'passengers' : sort.by));
    $('[data-list]').innerHTML = !list.length ? '<p class="empty"><b>No Airline Found</b>Try a name, a code or a city.</p>' : isPhone()
      ? `<ul class="near-phone port-based">${list.map((x) => { const key = words[sort.by] ? 'passengers' : sort.by; return `<li class="${x.yours ? 'is-own' : ''}"><div>${name(x)}<small>${x.yours ? whose(x) : kinds[x.airline.kind].name}, ${esc(placeName(base(x)))}</small></div><div><b>${show(x[key])}</b><small>${label}</small></div></li>`; }).join('')}</ul>`
      : `<table class="ports lines"><thead><tr>${columns.map(([key, title, num]) => `<th scope="col" class="${num ? 'num' : ''}" aria-sort="${key === sort.by ? (sort.down ? 'descending' : 'ascending') : 'none'}"><button type="button" data-sort="${key}">${title}${icon('chevron-right')}</button></th>`).join('')}</tr></thead><tbody>${list.map((x) => `<tr class="${x.yours ? 'is-own' : ''}"><td>${name(x)}</td><td>${esc(placeName(base(x)))} <small>${esc(world.region.countries[base(x).country])}</small></td>${columns.filter(([, , f]) => f).map(([key, , f]) => `<td class="num">${f(x[key])}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
  const pick = (by) => { sort = { by, down: sort.by === by ? !sort.down : !words[by] }; draw(); };
  $('#line-find').addEventListener('input', (e) => { find = e.target.value; draw(); });
  $('#line-land').onchange = (e) => { land = e.target.value; draw(); };
  $('#line-sort').onchange = (e) => { sort = { by: null }; pick(e.target.value); };
  $('[data-list]').addEventListener('click', (e) => { const by = e.target.closest('[data-sort]')?.dataset.sort; if (by) { pick(by); $(`[data-sort="${by}"]`).focus(); } });
  ctx.relayout = draw; draw();
  // The player's other airlines join the list as soon as they have been flown up to now.
  return withOthers(ctx, (others) => { all = everyAirline(world, save, ctx.now(), others); draw(); });
}

// Every airline in the region, and a page for each: where it flies, with what, and how it compares. #airlines/<id> opens one.
import { esc, icon, placeName, pageHead } from '../dom.js';
import { ALSO, withOthers } from '../sister-note.js';
import { tail } from '../tail.js';
import { showAirline } from './airline-page.js';
import { styles as wishStyles } from '../wish.js';
import { airlineOf, airlinesIn } from '../../sim/airlines.js';
import { airportOf } from '../../sim/demand.js';
import { everyAirline } from '../../sim/world.js';

export const styles = ['airline-pages.tokens', 'airline-pages', 'aircraft-market.tokens', 'aircraft-market', 'plane.tokens', 'plane', 'aircraft-picture.tokens', 'aircraft-picture', 'partners.tokens', 'ally', ...wishStyles];
export const needs = ['airline-pages', 'story', 'planes'];
const plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(), none = '<span class="dim">-</span>';
let sort = { by: 'passengers', down: true }, land = '', find = '';

export function show(root, ctx, id, part, only) { return id && airlineOf(ctx.world, id) ? showAirline(root, ctx, airlineOf(ctx.world, id), part, only) : showAll(root, ctx); }

function showAll(root, ctx) {
  const { world, save, fmt, isPhone } = ctx, whose = (x) => (x.own ? 'You' : ALSO); let all = everyAirline(world, save, ctx.now()); const kinds = world.airlines.kinds, base = (x) => airportOf(world, x.airline.home), whole = (n) => (n === null ? none : fmt.whole(n)), share = (n) => (n === null ? none : fmt.percent(n));
  const columns = [['name', 'Airline'], ['home', 'Home'], ['aircraft', 'Aircraft', whole], ['routes', 'Routes', whole], ['flights', 'Flights a Week', whole, 'Flights'], ['passengers', 'Passengers a Week', whole, 'Passengers'], ['filled', 'Seats Filled', share]], words = { name: (x) => x.airline.name, home: (x) => placeName(base(x)) };
  const lands = [...new Set(airlinesIn(world).map((x) => airportOf(world, x.home).country))].sort((a, b) => world.region.countries[a].localeCompare(world.region.countries[b]));
  root.innerHTML = `<div class="page">${pageHead('Airlines', `${fmt.count(all.length - 1 + (ctx.sisters?.count() || 1), 'airline flies', 'airlines fly')} in the region, yours included.`)}
    <section class="card"><header class="al-tools"><div class="picker search">${icon('search')}<input type="search" id="line-find" autocomplete="off" spellcheck="false" placeholder="Name, Code or Home" aria-label="Find an airline" value="${esc(find)}"></div>
      <select id="line-land" aria-label="Country"><option value="">Any Country</option>${lands.map((c) => `<option value="${c}" ${c === land ? 'selected' : ''}>${esc(world.region.countries[c])}</option>`).join('')}</select><span data-order></span></header><div data-list></div></section></div>`;
  const $ = (s) => root.querySelector(s);
  function draw() {
    const way = sort.down ? -1 : 1, list = all.filter((x) => (!land || base(x).country === land) && plain(`${x.airline.name} ${x.airline.iata} ${x.airline.icao} ${placeName(base(x))} ${base(x).iata}`).includes(plain(find.trim()))).sort((a, b) => (words[sort.by] ? words[sort.by](a).localeCompare(words[sort.by](b)) : (a[sort.by] ?? -1) - (b[sort.by] ?? -1)) * way || a.airline.name.localeCompare(b.airline.name));
    // On a phone each airline shows one figure: the one the list is in order of.
    const key = words[sort.by] ? 'passengers' : sort.by, [, label, show] = columns.find(([k]) => k === key), name = (x, where) => `<span class="airline-name">${tail(x.airline)}<span>${x.yours ? `<b>${esc(x.airline.name)}</b>` : `<a class="al-open" href="#airlines/${x.airline.id}">${esc(x.airline.name)}</a>`}<small>${esc(x.airline.iata)}, ${x.yours ? whose(x) : x.airline.computer ? esc(world.computerAirlines.label) : kinds[x.airline.kind].name}${where}</small></span></span>`;
    $('[data-order]').outerHTML = `<span data-order ${isPhone() ? '' : 'hidden'}><select id="line-sort" aria-label="Order">${columns.map(([k, title, , short = title]) => `<option value="${k}" ${k === sort.by ? 'selected' : ''}>${short}</option>`).join('')}</select></span>`;
    $('[data-list]').innerHTML = !list.length ? '<p class="empty"><b>No Airline Found</b>Try a name, a code or a city.</p>' : isPhone()
      ? `<ul class="al-lines">${list.map((x) => `<li class="${x.yours ? 'is-own' : ''}">${name(x, `, ${esc(placeName(base(x)))}`)}<div><b>${show(x[key])}</b><small>${label}</small></div></li>`).join('')}</ul>`
      : `<table class="al-table"><thead><tr>${columns.map(([k, title, num]) => `<th scope="col" class="${num ? 'num' : ''}" aria-sort="${k === sort.by ? (sort.down ? 'descending' : 'ascending') : 'none'}"><button type="button" data-sort="${k}">${title}${icon('chevron-right')}</button></th>`).join('')}</tr></thead><tbody>${list.map((x) => `<tr class="${x.yours ? 'is-own' : ''}"><td>${name(x, '')}</td><td>${esc(placeName(base(x)))}<small>${esc(world.region.countries[base(x).country])}</small></td>${columns.filter(([, , f]) => f).map(([k, , f]) => `<td class="num">${f(x[k])}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
  const pick = (by) => { sort = { by, down: sort.by === by ? !sort.down : !words[by] }; draw(); };
  $('#line-find').addEventListener('input', (e) => { find = e.target.value; draw(); });
  $('#line-land').onchange = (e) => { land = e.target.value; draw(); };
  $('.al-tools').addEventListener('change', (e) => { if (e.target.id === 'line-sort') { sort = { by: null }; pick(e.target.value); $('#line-sort').focus(); } });
  $('[data-list]').addEventListener('click', (e) => { const by = e.target.closest('[data-sort]')?.dataset.sort; if (by) { pick(by); $(`[data-sort="${by}"]`).focus(); } });
  ctx.relayout = draw; draw();
  // The player's other airlines join the list as soon as they have been flown up to now.
  return withOthers(ctx, (others) => { all = everyAirline(world, save, ctx.now(), others); draw(); });
}

// Every aircraft maker, family and type in the game, and a page of facts for each type. #manufacturers/a320neo opens one.
import { backTo, esc, icon, pill, placeName, pageHead } from '../dom.js';
import { named } from '../tail.js';
import { pictureOfType } from '../aircraft-picture.js';
import { airlinesIn, fleetOf } from '../../sim/airlines.js';
import { localAt } from '../../sim/clock.js';
import { marketOf, stillMade, typesNow, usedOn } from '../../sim/aircraft-market.js';
import { isLiving } from '../../sim/living.js';
import { typeRange } from '../../sim/range.js';

export const styles = ['manufacturers.tokens', 'manufacturers', 'plane.tokens', 'plane', 'aircraft-picture'];
export const needs = ['airline-pages', 'planes'];
const BODY = { turboprop: 'Turboprop', regional: 'Regional Jet', narrow: 'Single Aisle', wide: 'Twin Aisle' };
const plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(), add = (list, value) => list.reduce((n, x) => n + value(x), 0);
let made = false;

// How many of each type fly in the region, and for whom. The player's own come first.
function flyers(world, save, day) {
  const all = new Map(), put = (type, row) => all.set(type, [...(all.get(type) ?? []), row]);
  for (const plane of save.fleet) { const type = plane.type ?? world.leases.offers.find((o) => o.id === plane.offer)?.type, known = all.get(type)?.find((x) => x.own); if (known) known.aircraft++; else put(type, { airline: save.airline, own: true, aircraft: 1 }); }
  for (const airline of airlinesIn(world)) for (const { type, aircraft } of fleetOf(world, save, airline.id, day)) put(type, { airline, aircraft });
  for (const list of all.values()) list.sort((a, b) => Boolean(b.own) - Boolean(a.own) || b.aircraft - a.aircraft);
  return all;
}

export function show(root, ctx, id) {
  const { world, save, home } = ctx, { types } = world.aircraftTypes, flown = flyers(world, save, localAt(ctx.now(), home.zone).day), one = types.find((t) => t.id === id);
  return one ? showOne(root, ctx, one, flown.get(id) ?? []) : showAll(root, ctx, typesNow(world), flown);
}

function showAll(root, { world, fmt }, types, flown) {
  // Families from the smallest to the biggest, and the types in each the same way.
  const least = Object.fromEntries([...Map.groupBy(types, (t) => t.family)].map(([family, group]) => [family, Math.min(...group.map((t) => t.mostSeats))])), inOrder = [...types].sort((a, b) => least[a.family] - least[b.family] || a.family.localeCompare(b.family) || a.mostSeats - b.mostSeats || a.name.localeCompare(b.name));
  const makers = [...Map.groupBy(inOrder, (t) => t.maker)].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])); let find = '';
  root.innerHTML = `<div class="page">${pageHead('Aircraft Manufacturers', `${fmt.whole(types.length)} types from ${fmt.whole(makers.length)} makers. Seats is the most it can hold, and In Use is how many fly in the region.`)}
    <section class="card"><div class="make-tools"><div class="picker search">${icon('search')}<input type="search" id="make-find" autocomplete="off" spellcheck="false" placeholder="Maker, Family or Type" aria-label="Find an aircraft"></div>
      <label class="tick"><input type="checkbox" data-made ${made ? 'checked' : ''}><span>Only Ones Still Made</span></label></div><nav class="make-jump" aria-label="Makers" data-makers></nav></section><div class="makers" data-list></div></div>`;
  const $ = (s) => root.querySelector(s);
  function draw() {
    const fits = (t) => (!made || !t.noLongerMade) && plain(find).split(/\s+/).filter(Boolean).every((w) => plain(`${t.maker} ${t.family} ${t.name} ${BODY[t.body]}`).includes(w));
    const cards = makers.map(([maker, list]) => [maker, list.filter(fits)]).filter(([, list]) => list.length);
    $('[data-makers]').innerHTML = cards.map(([maker]) => `<button type="button" class="text-button" data-jump="${esc(maker)}">${esc(maker)}</button>`).join('');
    $('[data-list]').innerHTML = cards.map(([maker, list]) => `<section class="card maker" data-maker="${esc(maker)}" tabindex="-1"><header class="card-head"><div><h2>${esc(maker)}</h2><p>${esc(world.aircraftTypes.makers[maker])}</p></div><p>${fmt.count(list.length, 'type', 'types')}</p></header>
      <table><thead><tr><th scope="col">Type</th><th scope="col" class="num">Seats</th><th scope="col" class="num">Range</th><th scope="col" class="num">In Use</th></tr></thead>
      ${[...Map.groupBy(list, (t) => t.family)].map(([family, group]) => `<tbody><tr class="make-family"><th scope="rowgroup" colspan="4">${esc(family)}<span>${BODY[group[0].body]}</span></th></tr>${group.map((t) => `<tr><td><a class="row-button" href="#manufacturers/${t.id}">${esc(t.name.startsWith(`${maker} `) ? t.name.slice(maker.length + 1) : t.name)}</a>${t.noLongerMade ? `<small>Made Until ${t.noLongerMade}</small>` : ''}</td><td class="num">${fmt.whole(t.mostSeats)}</td><td class="num">${fmt.km(typeRange(world, t))}</td><td class="num">${flown.has(t.id) ? fmt.whole(add(flown.get(t.id), (x) => x.aircraft)) : '<span class="dim">-</span>'}</td></tr>`).join('')}</tbody>`).join('')}</table></section>`).join('')
      || '<section class="card"><p class="empty make-none"><b>No Aircraft Found</b>Try a maker, such as Airbus, or part of a name.</p></section>';
  }
  $('#make-find').addEventListener('input', (e) => { find = e.target.value; draw(); });
  $('[data-made]').addEventListener('change', (e) => { made = e.target.checked; draw(); });
  $('[data-makers]').onclick = (e) => { const maker = e.target.closest('[data-jump]')?.dataset.jump, card = maker && [...root.querySelectorAll('[data-maker]')].find((x) => x.dataset.maker === maker); if (card) { card.scrollIntoView({ block: 'start' }); card.focus({ preventScroll: true }); } };
  draw();
}

function showOne(root, ctx, t, flown) {
  const { world, save, fmt } = ctx, estimated = t.estimate ?? [];
  const guess = (key) => (estimated.includes(key) ? '<small>Estimate</small>' : ''), none = '<span class="dim">Not Recorded</span>', tonnes = (kg) => `${fmt.one(kg / 1000)} t`, metres = (m) => `${fmt.one(m)} m`;
  const row = (name, key, text) => `<div><dt>${name}</dt><dd>${t[key] === null || t[key] === undefined ? none : text(t[key])}${guess(key)}</dd></div>`, fact = (name, value, note) => `<div><dt>${name}</dt><dd>${value}</dd><p>${note}</p></div>`;
  // The same test Order New uses, so a link never leads nowhere.
  const made = stillMade(t) && world.cabin.starts.some((s) => s.aircraft === t.id), used = usedOn(world, save, ctx.now()).filter((x) => x.type === t.id).sort((a, b) => a.value - b.value), place = (iata) => placeName(world.airports.find((a) => a.iata === iata));
  const buy = made || used.length ? `<section class="card"><header class="card-head"><h2>Getting One</h2></header><ul class="near-phone make-buy">${made ? `<li><div><a class="row-button" href="#order-new/${t.id}">Order New</a><small>From the maker</small></div><div><b>${fmt.money(marketOf(world, t.id).newPrice)}</b><small>Estimate</small></div></li>` : ''}${used.slice(0, world.airlinePages.ranked / 2).map((x) => `<li><div><a class="row-button" href="#used-market/${x.id}">Used, in ${esc(place(x.at))}</a><small>${isLiving(save) ? 'For sale now' : 'Ready today'}</small></div><div><b>${fmt.money(x.value)}</b><small>${fmt.percent(x.condition)} Condition</small></div></li>`).join('')}</ul></section>` : '';
  const picture = pictureOfType(world, t.id, 'make-photo', { small: false }), total = add(flown, (x) => x.aircraft), family = world.aircraftTypes.types.filter((x) => x.maker === t.maker && x.family === t.family && x !== t);
  root.innerHTML = `<div class="page"><section class="card make-top">${picture}<header><div>${backTo('#manufacturers', 'Aircraft Manufacturers')}<h1>${esc(t.name)}</h1><p>${esc(t.maker)}, ${esc(world.aircraftTypes.makers[t.maker])}</p></div>${t.noLongerMade ? pill(`Made Until ${t.noLongerMade}`) : t.inService ? pill('Still Made', 'is-good', 'check') : pill('Not in Service Yet', 'is-warn', 'clock')}</header>
      <dl class="make-facts">${fact('Seats', `${fmt.whole(t.typicalSeats)} to ${fmt.whole(t.mostSeats)}`, `Typical to Most${estimated.includes('typicalSeats') || estimated.includes('mostSeats') ? ', Estimate' : ''}`)}${fact('Range', fmt.km(typeRange(world, t)), 'Usual Seats Full, Estimate')}${fact('Cruise Speed', `${fmt.whole(t.cruiseKmh)} km/h`, estimated.includes('cruiseKmh') ? 'Estimate' : BODY[t.body])}${fact('Runway Needed', fmt.m(t.runwayM), estimated.includes('runwayM') ? 'Estimate' : 'Fully Loaded')}</dl></section>
    <div class="pair"><section class="card"><header class="card-head"><h2>Size and Weight</h2></header><dl class="make-rows">${row('Length', 'lengthM', metres)}${row('Wingspan', 'wingspanM', metres)}${row('Height', 'heightM', metres)}${row('Empty', 'emptyKg', tonnes)}${row('Heaviest at Take-Off', 'maxTakeOffKg', tonnes)}${row('Aisles', 'aisles', fmt.whole)}${row('Pilots', 'crewPilots', fmt.whole)}</dl></section>
    <section class="card"><header class="card-head"><h2>Engines and Fuel</h2></header><dl class="make-rows">${row('Engines', 'engines', esc)}${row('Fuel It Holds', 'fuelKg', tonnes)}${row('Fuel Used', 'fuelKgPerKm', (n) => `${fmt.one(n)} kg a km`)}${row('Its Maker’s Range', 'rangeKm', fmt.km)}${row('First Flight', 'firstFlew', String)}${row('First in Service', 'inService', String)}</dl></section></div>
    <section class="card"><header class="card-head"><div><h2>Who Flies It</h2>${flown.length ? `<p>${fmt.count(total, 'aircraft', 'aircraft')} in the region, with ${fmt.count(flown.length, 'airline', 'airlines')}.</p>` : ''}</div></header>${flown.length ? `<ul class="make-flyers">${flown.map((x) => `<li class="${x.own ? 'is-own' : ''}"><b>${named(x.airline)}</b><span class="make-bar"><i style="--v:${x.aircraft / Math.max(...flown.map((y) => y.aircraft))}"></i></span><b>${fmt.whole(x.aircraft)}</b></li>`).join('')}</ul>` : '<p class="empty"><b>No Airline in the Region Flies It</b>You could be the first.</p>'}</section>
    ${buy}${family.length ? `<section class="card"><header class="card-head"><h2>Same Family</h2></header><p class="make-family-links">${family.map((x) => `<a class="button" href="#manufacturers/${x.id}">${esc(x.name)}</a>`).join('')}</p></section>` : ''}</div>`;
}

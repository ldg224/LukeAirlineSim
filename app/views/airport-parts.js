// Three parts of an airport's page: the places it is linked to, what a stop there costs, and the lounges and hangars.
import { esc, icon, placeName } from '../dom.js';
import { named } from '../tail.js';
import { airlinesIn } from '../../sim/airlines.js';
import { airportOf, airportPeople, isAbroad } from '../../sim/demand.js';
import { craftKey, craftOf } from '../../sim/fleet.js';
import { distanceKm } from '../../sim/geo.js';
import { busyBays, hangarOf } from '../../sim/maintenance.js';
import { stopCost } from '../../sim/turns.js';

const plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(), SORTS = [['flights', 'Most Flights'], ['km', 'Closest'], ['far', 'Furthest'], ['people', 'Busiest'], ['name', 'A to Z']];

export function placesPart(box, ctx, a, here) {
  const { world, save, fmt } = ctx, page = world.airportPages, mine = new Set(save.routes.map((r) => r.id)); let find = '', sort = 'flights', most = page.rows;
  const rows = [...(here?.places ?? [])].map(([iata, flights]) => { const b = airportOf(world, iata), who = [...here.airlines.values()].filter((x) => x.places.has(iata)).length; return { b, flights, who, km: distanceKm(a, b, world.astronomy), people: airportPeople(world, b).people, name: placeName(b), land: world.region.countries[b.country], own: mine.has([a.iata, iata].sort().join('-')) }; });
  const by = { flights: (p, q) => q.flights - p.flights, km: (p, q) => p.km - q.km, far: (p, q) => q.km - p.km, people: (p, q) => q.people - p.people, name: (p, q) => p.name.localeCompare(q.name) };
  if (!rows.length) { box.innerHTML = '<p class="empty"><b>No Flights Here Yet</b>No airline flies here today. You could be the first.</p>'; return; }
  box.innerHTML = `<header class="card-head port-tools"><div><h2>Places</h2><p>Everywhere you can fly to from here without changing.</p></div><div class="picker search">${icon('search')}<input type="search" id="place-find" autocomplete="off" spellcheck="false" placeholder="City or Country" aria-label="Find a place"></div><span class="choose"><select id="place-sort" aria-label="Order">${SORTS.map(([key, name]) => `<option value="${key}">${name}</option>`).join('')}</select>${icon('chevron-right')}</span></header><div data-list></div>`;
  const draw = () => {
    const list = rows.filter((r) => plain(`${r.name} ${r.land} ${r.b.iata}`).includes(plain(find.trim()))).sort((p, q) => by[sort](p, q) || p.name.localeCompare(q.name));
    box.querySelector('[data-list]').innerHTML = list.length ? `<ul class="port-places">${list.slice(0, most).map((r) => `<li class="${r.own ? 'is-own' : ''}"><span class="chip">${r.b.iata}</span><div><a class="row-button" href="#airports/${r.b.iata}">${esc(r.name)}</a><small>${esc(r.land)}${r.own ? ', You Fly This' : ''}</small></div><div class="port-far"><b>${fmt.km(Math.round(r.km))}</b><small>Away</small></div><div class="port-far"><b>${fmt.whole(r.people)}</b><small>Passengers a Year</small></div><div><b>${fmt.whole(r.flights)}</b><small>Flights a Week</small></div><a href="#market-overview/${a.iata}-${r.b.iata}">${fmt.count(r.who, 'Airline', 'Airlines')}</a></li>`).join('')}</ul>${list.length > most ? `<p class="port-more"><button type="button" class="button" data-places>Show More</button><span class="dim">${fmt.whole(most)} of ${fmt.whole(list.length)}</span></p>` : ''}` : '<p class="empty"><b>No Place Found</b>Try a city, a country or a code.</p>';
  };
  box.querySelector('#place-find').oninput = (e) => { find = e.target.value; most = page.rows; draw(); }; box.querySelector('#place-sort').onchange = (e) => { sort = e.target.value; draw(); };
  box.onclick = (e) => { if (e.target.closest('[data-places]')) { most += page.rows; draw(); } }; draw();
}

export function costsPart(box, ctx, a) {
  const { world, save, fmt } = ctx, { stops } = world.airportPages, own = new Map(save.fleet.map((p) => { const craft = craftOf(world, p); return [craftKey({ ...p, id: 0, registration: '' }), craft]; }).map(([key, craft]) => [key, { key, craft, name: `${craft.name}, ${fmt.whole(craft.seats)} seats` }])), offers = world.leases.offers.map((o) => { const craft = craftOf(world, { offer: o.id }); return { key: o.id, craft, name: `${craft.name}, ${fmt.whole(craft.seats)} seats` }; }), list = own.size ? [...own.values()] : offers;
  const overseas = world.internationalAirports.airports.some((x) => x.iata === a.iata); let chosen = list[0], filled = stops.filled, turns = stops.turns, abroad = false;
  const slide = (id, name, value, least, most, text) => `<div class="field"><label for="${id}">${name} <b data-for="${id}">${text}</b></label><input type="range" id="${id}" min="${least}" max="${most}" value="${value}" style="--v:${(value - least) / (most - least)}"></div>`;
  box.innerHTML = `<header class="card-head"><div><h2>What a Stop Costs</h2><p>Landing here once, then leaving with new passengers. Fuel and crew are not in it.</p></div></header><div class="port-stop"><div class="port-choices"><div class="field"><label for="stop-craft">${own.size ? 'Your Aircraft' : 'Aircraft You Could Lease'}</label><span class="choose"><select id="stop-craft">${list.map((x) => `<option value="${esc(x.key)}">${esc(x.name)}</option>`).join('')}</select>${icon('chevron-right')}</span></div>
      ${slide('stop-filled', 'Seats Filled', filled, stops.filledFrom, 100, fmt.percent(filled / 100))}${slide('stop-turns', 'Stops a Week', turns, 1, stops.turnsMost, fmt.whole(turns))}${overseas ? `<label class="tick"><input type="checkbox" id="stop-abroad"><span>The Next Flight Goes Overseas</span></label>` : ''}</div><div data-answer aria-live="polite"></div></div>`;
  const $ = (s) => box.querySelector(s);
  function draw() {
    const x = stopCost(world, chosen.craft, a, { filled: filled / 100, turns, abroad, leavesAt: ctx.now() }), { own: gate } = x, best = gate && gate.total < x.shared, each = (v) => (x.people ? fmt.cents(v / x.people) : '-'), line = (name, shared, mine) => `<tr><th scope="row">${name}</th><td class="num">${shared}</td>${gate ? `<td class="num">${mine}</td>` : ''}</tr>`, money = (v) => fmt.money(Math.round(v));
    $('[data-for="stop-filled"]').textContent = `${fmt.percent(filled / 100)}, ${fmt.count(x.people, 'Passenger', 'Passengers')}`; $('[data-for="stop-turns"]').textContent = fmt.whole(turns);
    $('[data-answer]').innerHTML = `<table class="port-bill"><thead><tr><th scope="col">Each Stop</th><th scope="col" class="num">Shared Gate</th>${gate ? '<th scope="col" class="num">Your Own Gate</th>' : ''}</tr></thead><tbody>${line('Landing', money(x.landing), money(x.landing))}${line('Passengers', money(x.passengers), money(x.passengers))}${gate ? line('Gate Rent', money(0), money(gate.each)) + line('People Pay More', money(0), fmt.change(-Math.round(gate.more))) : ''}</tbody><tfoot>${line('Total', money(x.shared), gate && money(gate.total))}${line('For Each Passenger', each(x.shared), gate && each(gate.total))}</tfoot></table>
      <p class="hint">${gate ? `${best ? 'Your own gate works out better' : 'A shared gate works out better'} at ${fmt.count(turns, 'stop', 'stops')} a week. ${gate.from ? `Your own starts to pay at ${fmt.count(gate.from, 'stop', 'stops')}.` : ''} The rent is ${fmt.money(gate.rent)} a week.` : abroad ? 'Gates for flights overseas are always shared.' : 'Every gate here that fits this aircraft is shared.'}</p>`;
  }
  const slider = (id, set) => { $(id).oninput = (e) => { const v = Number(e.target.value); set(v); e.target.style.setProperty('--v', (v - e.target.min) / (e.target.max - e.target.min)); draw(); }; };
  slider('#stop-filled', (v) => { filled = v; }); slider('#stop-turns', (v) => { turns = v; }); $('#stop-craft').onchange = (e) => { chosen = list.find((x) => x.key === e.target.value); draw(); }; $('#stop-abroad')?.addEventListener('change', (e) => { abroad = e.target.checked; draw(); }); draw();
}

export function buildingsPart(box, ctx, a) {
  const { world, save, fmt } = ctx, mine = (save.lounges?.list ?? []).filter((x) => x.at === a.iata), tiers = world.partnerships.lounges.tiers, others = airlinesIn(world).flatMap((x) => x.lounges.filter((l) => l.airport === a.iata).map((l) => ({ x, tier: tiers[l.tier] }))), rules = world.maintenance;
  const hangars = (save.maintenance?.hangars ?? []).filter((h) => h.iata === a.iata).map((h) => hangarOf(world, h)), shops = rules.workshops.filter((w) => w.iata === a.iata), row = (title, text, right, small, own) => `<li class="${own ? 'is-own' : ''}"><div><b>${title}</b><small>${text}</small></div><div><b>${right}</b><small>${small}</small></div></li>`;
  const lounges = [...mine.map((x) => row(esc(x.name), 'Yours', x.open ? 'Open' : 'Being Built', '', true)), ...others.sort((p, q) => q.tier.quality - p.tier.quality).map(({ x, tier }) => row(`<a href="#airlines/${x.id}">${named(x)}</a>`, esc(tier.name), fmt.whole(tier.quality), 'Quality, of 100'))], checks = (list) => list.map((k) => esc(rules.checks[k]?.name ?? k)).join(', ');
  const works = [...hangars.map((h) => row(esc(h.name), `Yours. ${esc(h.text)}`, fmt.count(h.bays, 'Bay', 'Bays'), h.readyAt > ctx.now() ? 'Being Built' : 'Ready', true)), ...shops.map((w) => row(esc(w.name), `Workshop for Every Airline. ${w.heavy ? 'Every Check' : 'Small Checks and Repairs'}`, `${fmt.whole(w.bays - busyBays(world, save, w, ctx.now()))} of ${fmt.whole(w.bays)}`, 'Bays Free'))];
  box.innerHTML = `<div class="port-buildings"><section><header class="card-head"><h2>Lounges</h2></header>${lounges.length ? `<ul class="near-phone port-based">${lounges.join('')}</ul>` : `<p class="empty"><b>No Lounges Here</b>No airline has one yet.</p>`}</section><section><header class="card-head"><h2>Hangars</h2></header>${works.length ? `<ul class="near-phone port-based">${works.join('')}</ul>` : `<p class="empty"><b>No Hangars Here</b>Aircraft that need work fly to another airport for it.</p>`}</section></div>`;
}

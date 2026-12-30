// The week's timetable at one airport: its places, and every flight to or from each of them. #airports/MEL/timetable opens it.
import { esc, icon } from '../dom.js';
import { named } from '../tail.js';
import { segment } from '../money.js';
import { airportOf, isAbroad } from '../../sim/demand.js';
import { timetableAt } from '../../sim/boards.js';
import { WEEK } from '../../sim/clock.js';

const add = (list, value) => list.reduce((n, x) => n + value(x), 0);
const WAYS = { out: 'Departures', in: 'Arrivals' }, ABROAD = 'abroad', OWN = 'own';
const ORDERS = { name: ['A to Z', () => 0], flights: ['Most Flights', (p, q) => q.flights - p.flights], seats: ['Most Seats', (p, q) => q.seats - p.seats], airlines: ['Most Airlines', (p, q) => q.airlines - p.airlines], first: ['First of the Day', (p, q) => p.first - q.first] };

// say has the words the whole airport page uses for a flight. today is the day it is there now.
export function timetablePart(box, ctx, a, { here, others, today, say }) {
  const { world, save, fmt, isPhone } = ctx, { region, airportPages: page } = world, { city, who, flown, seenAs, craft, own, also, clock, fits, nothing } = say, land = (iata) => region.countries[airportOf(world, iata).country];
  if (!here) { box.innerHTML = `<header class="card-head"><h2>This Week's Timetable</h2></header>${nothing}`; return; }
  const week = timetableAt(world, save, a.iata, today, others), lands = [...new Set([...here.places.keys()].map((iata) => airportOf(world, iata).country))].sort((p, q) => region.countries[p].localeCompare(region.countries[q])), far = [...here.places.keys()].some((iata) => isAbroad(world, a, airportOf(world, iata)));
  const pick = (id, label, options) => `<span class="choose"><select data-set="${id}" aria-label="${label}">${options.map(([key, name]) => `<option value="${esc(key)}">${esc(name)}</option>`).join('')}</select>${icon('chevron-right')}</span>`, seats = (f) => f.seats * f.days.length;
  const wanted = { way: 'out', find: '', airline: '', country: '', order: 'name' }; let most = page.placesShown;
  box.innerHTML = `<header class="card-head port-tools"><div><h2>This Week's Timetable</h2><p>Every time is local to its own airport.</p></div>${segment('side', WAYS, wanted.way, 'Which flights')}<div class="picker search">${icon('search')}<input type="search" id="flight-find" autocomplete="off" spellcheck="false" placeholder="${isPhone() ? 'Find a Flight' : 'City, Airline or Flight Number'}" aria-label="Find a flight"></div>
    <div class="port-filters">${pick('airline', 'Airline', [['', 'Every Airline'], ...[...here.airlines.values()].map((x) => [x.airline ?? OWN, who(x)]).sort((p, q) => p[1].localeCompare(q[1]))])}${lands.length > 1 ? pick('country', 'Country', [['', 'Every Country'], ...(far ? [[ABROAD, 'Overseas Only']] : []), ...lands.map((c) => [c, region.countries[c]])]) : ''}${pick('order', 'Order', Object.entries(ORDERS).map(([key, [name]]) => [key, name]))}<p data-total aria-live="polite"></p></div></header><div data-body></div>`;
  const $ = (s) => box.querySelector(s);

  const days = (f) => `<span class="port-days" role="img" aria-label="${f.days.length === WEEK.length ? 'Every Day' : f.days.join(', ')}">${WEEK.map((d) => `<i class="${f.days.includes(d) ? 'is-on' : ''}">${d[0]}</i>`).join('')}</span>`;
  const number = (f) => (f.airline ? esc(seenAs(f).number) : `<a href="#flight-numbers/${f.n}">${esc(seenAs(f).number)}</a>`), holds = (f) => (f.seats ? fmt.count(f.seats, 'Seat', 'Seats') : 'Freight Only');
  // Whose seats they are, as the airport counts them.
  const seller = (f) => (f.for ? (f.for === save.living.me ? OWN : f.for) : f.airline ?? OWN);
  const side = (f) => { const text = seenAs(f).by; return text ? `, ${text}` : ''; };
  const flights = (list) => (isPhone() ? `<ul class="port-flights">${list.map((f) => `<li class="${own(f)}"><b>${clock(f.leaves)}</b><span>${clock(f.lands)}</span><span>${number(f)}<small>${esc(who(f))}${also(f)}${side(f)}, ${holds(f)}</small><small>${esc(craft(f))}</small></span>${days(f)}</li>`).join('')}</ul>`
    : `<table class="port-flights"><thead><tr><th scope="col">Leaves</th><th scope="col">Lands</th><th scope="col">Flight</th><th scope="col">Airline</th><th scope="col">Aircraft</th><th scope="col" class="num">Seats</th><th scope="col">Leaves On</th></tr></thead><tbody>${list.map((f) => `<tr class="${own(f)}"><td><b>${clock(f.leaves)}</b></td><td>${clock(f.lands)}</td><td>${number(f)}</td><td>${named(flown(f))}<span class="dim">${also(f)}${side(f)}</span></td><td>${esc(craft(f))}</td><td class="num">${f.seats ? fmt.whole(f.seats) : 'Freight Only'}</td><td>${days(f)}</td></tr>`).join('')}</tbody></table>`);
  function draw() {
    const out = wanted.way === 'out', there = (f) => (out ? f.to : f.from), time = (f) => (out ? f.leaves : f.lands), narrowed = wanted.find.trim() || wanted.airline || wanted.country, groups = new Map();
    for (const f of week) {
      if ((out ? f.from : f.to) !== a.iata) continue; const iata = there(f), to = airportOf(world, iata);
      if (wanted.airline && seller(f) !== wanted.airline) continue; if (wanted.country && (wanted.country === ABROAD ? !isAbroad(world, a, to) : to.country !== wanted.country)) continue;
      if (fits(wanted.find, f, city(iata), iata, land(iata))) groups.set(iata, [...(groups.get(iata) ?? []), f]);
    }
    const rows = [...groups].map(([iata, list]) => ({ iata, list: list.sort((p, q) => time(p) - time(q)), flights: add(list, (f) => f.days.length), seats: add(list, seats), airlines: new Set(list.map(seller)).size, first: Math.min(...list.map(time)) })).sort((p, q) => ORDERS[wanted.order][1](p, q) || city(p.iata).localeCompare(city(q.iata)));
    // The top of the page already has how many places and flights there are, so without a filter this only adds the seats.
    $('[data-total]').textContent = !rows.length ? '' : `${narrowed ? `${fmt.count(rows.length, 'place', 'places')}, ${fmt.count(add(rows, (r) => r.flights), 'flight', 'flights')} and ` : ''}${fmt.count(add(rows, (r) => r.seats), 'seat', 'seats')} a week`;
    $('[data-body]').innerHTML = !rows.length ? '<p class="empty"><b>No Flight Found</b>Try a city, a country, an airline or a flight number.</p>'
      : rows.slice(0, most).map((r) => `<details class="port-place" ${rows.length === 1 || (wanted.find.trim() && rows.length <= page.placesShown) ? 'open' : ''}><summary><span class="chip">${r.iata}</span><b>${esc(city(r.iata))}</b><span class="dim">${esc(land(r.iata))}</span><span class="port-count">${fmt.count(r.airlines, 'Airline', 'Airlines')}</span><span class="port-count">${r.seats ? fmt.count(r.seats, 'Seat', 'Seats') : 'Freight Only'}</span><span class="port-sum">${fmt.count(r.flights, 'Flight', 'Flights')} a Week</span>${icon('chevron-right')}</summary>${flights(r.list)}<p class="port-hop"><a href="#airports/${r.iata}/timetable">See Every Flight at ${esc(city(r.iata))}</a></p></details>`).join('')
        + (rows.length > most ? `<p class="list-more"><button type="button" class="button" data-more>Show More</button><span class="dim">${fmt.whole(most)} of ${fmt.whole(rows.length)} Places</span></p>` : '');
  }
  const change = (key, value) => { wanted[key] = value; most = page.placesShown; draw(); };
  $('#flight-find').addEventListener('input', (e) => change('find', e.target.value));
  box.addEventListener('change', (e) => { const key = e.target.dataset.set; if (key) change(key, e.target.value); });
  box.addEventListener('click', (e) => {
    const d = e.target.closest('button')?.dataset; if (d?.more !== undefined) { most += page.placesShown; draw(); } if (!d?.side) return;
    for (const b of box.querySelectorAll('[data-side]')) b.setAttribute('aria-pressed', b === e.target.closest('button')); change('way', d.side);
  });
  ctx.relayout = draw; draw();
}

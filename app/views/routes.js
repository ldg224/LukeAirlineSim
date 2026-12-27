// All routes: the ones the airline has, then where else an aircraft could go.
import { esc, icon, placeName, pageHead } from '../dom.js';
import { bindPicker, searchAirports } from '../picker.js';
import { pageTabs } from '../page-tabs.js';
import { showRoute } from './route.js';
import { airportOf, rivalFlights, routeId } from '../../sim/demand.js';
import { DAY } from '../../sim/clock.js';
import { marketOf } from '../../sim/live.js';
import { levelOf } from '../../sim/pricing.js';
import { aircraftToTry, placesFrom, dailySeats, routeTotals, routeWeeks } from '../../sim/routes.js';
import { profileOn } from '../../sim/service.js';

export const styles = ['network.tokens', 'network', 'schedules.tokens', 'schedules', 'plane.tokens', 'plane', 'aircraft-picture'];
export const needs = ['planes'];
let chosenFrom = null, chosenType = null;
const SORTS = { profit: 'Highest Profit', full: 'Fullest', passenger: 'Best Sales per Passenger km', seat: 'Best Sales per Seat km', flights: 'Most Flights', name: 'Name' }, LEVELS = { airline: "The Airline's", route: 'Its Own' };
const view = { weeks: 0, sort: 'profit', text: '', country: '', full: '', service: '', level: '' };

// #routes is the list, and two different airports after it open the route between them.
export function show(root, ctx, id = '') {
  const pair = id.split('-'), isPair = pair.length === 2 && pair[0] !== pair[1] && pair.every((c) => ctx.world.airports.some((a) => a.iata === c));
  return isPair ? showRoute(root, ctx, id) : showList(root, ctx);
}

function showList(root, ctx) {
  const { world, save, fmt, home, go, isPhone } = ctx, { ui } = world.settings, city = (iata) => esc(placeName(airportOf(world, iata))), now = ctx.now();
  // The player's own aircraft, or the ones for lease before they have any.
  const craft = aircraftToTry(world, save);
  let from = airportOf(world, chosenFrom ?? home.iata), type = craft.find((c) => c.id === chosenType) ?? craft[0];

  const { periods, fillBands, filtersFrom } = world.settings.network; if (!periods.includes(view.weeks)) view.weeks = periods[0];
  const kind = world.cabin.classes.at(-1).id, countries = (r) => [...new Set(r.ends.map((c) => airportOf(world, c).country))], base = save.routes.map((r) => ({ r, name: `${placeName(airportOf(world, r.ends[0]))} to ${placeName(airportOf(world, r.ends[1]))}`, countries: countries(r), service: profileOn(world, save, ...r.ends).name, level: levelOf(world, save, r.id, kind), km: marketOf(world, ...r.ends).km, flights: save.timetables.reduce((sum, t) => sum + t.legs.filter((x) => routeId(x.from, x.to) === r.id).reduce((n, x) => n + x.days.length, 0), 0) }));
  const choose = (key, label, list, any) => `<span class="choose"><select data-set="${key}" aria-label="${label}">${any ? `<option value="">${any}</option>` : ''}${list.map(([v, name]) => `<option value="${esc(v)}" ${String(view[key]) === String(v) ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select>${icon('chevron-right')}</span>`, field = (label, box) => `<div><span class="label">${label}</span>${box}</div>`, unique = (list) => [...new Set(list)].sort().map((x) => [x, x]);
  const many = base.length >= filtersFrom; if (!many) Object.assign(view, { text: '', country: '', full: '', service: '', level: '' });
  const waiting = (save.opened ?? []).filter((id) => !save.routes.some((r) => r.id === id)).map((id) => id.split('-'));
  root.innerHTML = `<div class="page">${pageHead('Routes', base.length ? 'Choose a route to change its flights and fares.' : 'Choose two airports, then plan the flights and fares.')}${pageTabs(ctx)}
    ${base.length ? `<section class="card"><header class="card-head routes-head"><h2>Your Routes</h2><span>Profit Before Rent and Airport Bills</span></header>
      <div class="net-tools">${many ? `<div class="field is-find"><div class="picker search">${icon('search')}<input type="search" data-find placeholder="City or Airport Code" aria-label="Find a route by city or airport code" autocomplete="off" spellcheck="false" value="${esc(view.text)}"></div></div>` : ''}${choose('weeks', 'Period', periods.map((n) => [n, `Last ${fmt.count(n, 'Week', 'Weeks')}`]))}${choose('sort', 'Order', Object.entries(SORTS))}<p class="net-count" aria-live="polite"></p></div>
      ${many ? `<div class="sc-panel">${[field('Country', choose('country', 'Country', [...new Set(base.flatMap((x) => x.countries))].map((c) => [c, world.region.countries[c]]).sort((a, b) => a[1].localeCompare(b[1])), 'Any Country')), field('Seats Filled', choose('full', 'Seats filled', fillBands.map((b) => [b.id, b.name]), 'Any')), field('Service', choose('service', 'Service', unique(base.map((x) => x.service)), 'Any Service')), field('Fare', choose('level', 'Fare', Object.entries(LEVELS), 'Any Fare'))].join('')}</div>` : ''}<div data-mine></div></section>` : ''}
    ${waiting.length ? `<section class="card" data-waiting><header class="card-head"><div><h2>Open, No Flights Yet</h2></div></header><div class="actions">${waiting.map(([a, b]) => `<a class="button" href="#routes/${a}-${b}">${city(a)} to ${city(b)}</a>`).join('')}</div></section>` : ''}
    <section class="card"><header class="card-head"><h2>Open a Route</h2></header>
      <div class="route-from"><div class="field"><label for="from">From</label><div class="picker search">${icon('search')}<input id="from" type="search" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="from-list" aria-autocomplete="list"><ul id="from-list" role="listbox" aria-label="Airports" hidden></ul></div></div>
        <div class="field"><label for="to">To</label><div class="picker search">${icon('search')}<input id="to" type="search" autocomplete="off" spellcheck="false" placeholder="Any Airport" role="combobox" aria-expanded="false" aria-controls="to-list" aria-autocomplete="list"><ul id="to-list" role="listbox" aria-label="Airports" hidden></ul></div></div>
        <div class="field"><label for="type">Aircraft</label><span class="choose"><select id="type">${craft.map((c) => `<option value="${esc(c.id)}" ${c === type ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>${icon('chevron-right')}</span></div></div>
      <div data-places></div></section></div>`;
  const $ = (s) => root.querySelector(s), open = (to) => go(`#routes/${from.iata}-${to}`), nothing = 'No airport found. Try a city or an airport code.';

  // The airline's own routes over the chosen weeks.
  const orders = { name: (a, b) => a.name.localeCompare(b.name), flights: (a, b) => b.flights - a.flights, full: (a, b) => (b.load ?? -1) - (a.load ?? -1), profit: (a, b) => b.profit - a.profit, passenger: (a, b) => (b.perPassengerKm ?? -1) - (a.perPassengerKm ?? -1), seat: (a, b) => (b.perSeatKm ?? -1) - (a.perSeatKm ?? -1) };
  function drawMine() {
    const box = $('[data-mine]'); if (!box) return; const typed = view.text.trim().toLowerCase(), band = fillBands.find((b) => b.id === view.full);
    const list = base.map((x) => { const weeks = routeWeeks(save, x.r.id, now, view.weeks); return { ...x, weeks, ...routeTotals(weeks, x.km), week: x.flights }; }).filter((x) => (!typed || `${x.name}|${x.r.ends.join('-')}|${x.r.ends.join(' ')}`.toLowerCase().includes(typed)) && (!view.country || x.countries.includes(view.country)) && (!view.service || x.service === view.service) && (!view.level || x.level === view.level) && (!band || (x.load !== null && x.load >= band.from && x.load < band.until))).sort(orders[view.sort] === orders.flights ? (a, b) => b.week - a.week : orders[view.sort]);
    $('.net-count').textContent = list.length === base.length ? fmt.count(base.length, 'Route', 'Routes') : `${fmt.whole(list.length)} of ${fmt.count(base.length, 'Route', 'Routes')}`;
    if (!list.length) { box.innerHTML = '<p class="empty"><b>Nothing Matches</b><button type="button" class="as-link" data-clear>Show Every Route</button></p>'; return; }
    const empty = routeWeeks(save, undefined, now, view.weeks).reduce((sum, w) => ({ flights: sum.flights + w.flights, profit: sum.profit + w.profit }), { flights: 0, profit: 0 }), lost = empty.flights && list.length === base.length, bad = (v) => (v < 0 ? 'bad' : ''), money = (x) => (x.flights ? fmt.money(x.profit) : '-'), per = (v) => (v === null ? '-' : fmt.cents(v));
    const flew = (w) => (w.seats ? `${fmt.percent(w.sold / w.seats)} full` : w.flights ? 'freight only' : 'no flights'), trend = (x) => `<span class="rt-trend" role="img" aria-label="Seats filled each week: ${x.weeks.map(flew).join(', ')}">${x.weeks.map((w) => `<i style="--v:${w.seats ? w.sold / w.seats : 0}" title="From ${fmt.day(w.from * DAY, 'UTC')}: ${flew(w)}"></i>`).join('')}</span>`, fare = (r) => (r.fares[0] === r.fares[1] ? fmt.money(r.fares[0]) : `${fmt.money(r.fares[0])}, Back ${fmt.money(r.fares[1])}`), weekly = (x) => (x.week ? fmt.whole(x.week) : 'Not Flying'), to = (x) => `#routes/${x.r.ends.join('-')}`;
    box.innerHTML = isPhone()
      ? `<ul class="near-phone">${list.map((x) => `<li><span class="chip">${x.r.ends[1]}</span><div><a class="row-button" href="${to(x)}">${esc(x.name)}</a><small>${x.week ? `${weekly(x)} Flights a Week` : 'Not Flying'}, ${fare(x.r)}</small></div><div><b class="${bad(x.profit)}">${money(x)}</b><small>${x.load === null ? (x.flights ? 'Freight' : 'None Landed') : `${fmt.percent(x.load)} Full`}</small></div></li>`).join('')}${lost ? `<li><span class="chip">-</span><div>Flown Empty<small>${fmt.count(empty.flights, 'Flight', 'Flights')} to Reach a Route</small></div><div><b class="bad">${fmt.money(empty.profit)}</b></div></li>` : ''}</ul>`
      : `<table class="route-list rt-mine"><thead><tr><th scope="col">Route</th><th scope="col">Fare One Way</th><th scope="col" class="num">Flights a Week</th><th scope="col" class="num">Seats Filled</th><th scope="col">Each Week</th><th scope="col" class="num rt-extra">Sales per Passenger km</th><th scope="col" class="num rt-extra">Sales per Seat km</th><th scope="col" class="num">Flight Profit</th></tr></thead><tbody>${list.map((x) => `<tr><td><a href="${to(x)}">${esc(x.name)}</a><small>${x.r.ends.join(' to ')}, ${esc(x.service)}</small></td><td>${fare(x.r)}<small>${LEVELS[x.level]}</small></td><td class="num">${weekly(x)}</td><td class="num">${x.load === null ? (x.flights ? 'Freight' : '-') : fmt.percent(x.load)}</td><td>${trend(x)}</td><td class="num rt-extra">${per(x.perPassengerKm)}</td><td class="num rt-extra">${per(x.perSeatKm)}</td><td class="num ${bad(x.profit)}">${money(x)}</td></tr>`).join('')}${lost ? `<tr><td colspan="2">Flown Empty, ${fmt.count(empty.flights, 'Flight', 'Flights')} to Reach a Route</td><td class="num" colspan="6"><span class="bad">${fmt.money(empty.profit)}</span></td></tr>` : ''}</tbody></table>`;
  }
  root.oninput = (e) => { if (e.target.matches('[data-find]')) { view.text = e.target.value; drawMine(); } };
  root.onchange = (e) => { const key = e.target.dataset.set; if (!key) return; view[key] = key === 'weeks' ? Number(e.target.value) : e.target.value; drawMine(); };
  root.onclick = (e) => { if (!e.target.closest('[data-clear]')) return; Object.assign(view, { text: '', country: '', full: '', service: '', level: '' }); root.querySelectorAll('.sc-panel select, [data-find]').forEach((x) => { x.value = ''; }); drawMine(); };

  function drawPlaces() {
    $('#from').value = placeName(from); $('#from').placeholder = placeName(from);
    const list = placesFrom(world, save, type.craft, from.iata, ui.routeChoices), { plan } = type, hours = (a) => fmt.lasts(plan.trip(from.iata, a.iata).ms), rivals = (m) => (rivalFlights(m) ? fmt.whole(rivalFlights(m)) : 'None'), link = (a) => `<a class="row-button" href="#routes/${from.iata}-${a.iata}">${esc(placeName(a))}</a>`;
    // Quiet places come last, because the list starts with the most passengers.
    const firstQuiet = list.findIndex((x) => x.quiet), quiet = `<b>Quiet for This Aircraft</b> <span>One trip there and back a day has ${fmt.whole(dailySeats(type.craft))} seats a week, more than the passengers below</span>`;
    $('[data-places]').innerHTML = !list.length ? '<p class="empty"><b>Nowhere in Reach</b>This aircraft can\'t fly to another airport from here. Choose another airport or aircraft.</p>' : isPhone()
      ? `<ul class="near-phone">${list.map(({ a, market: m }, i) => `${i === firstQuiet ? `<li class="quiet">${quiet}</li>` : ''}<li><span class="chip">${a.iata}</span><div>${link(a)}<small>${hours(a)}, ${fmt.money(m.fare(from, now))}</small></div><div><b>${fmt.whole(Math.round(m.peopleAWeek))}</b><small>Passengers a Week</small></div></li>`).join('')}</ul>`
      : `<table class="route-list"><thead><tr><th scope="col">Busiest Places in Reach</th><th scope="col">Country</th><th scope="col" class="num">Passengers a Week</th><th scope="col" class="num">Rival Flights a Week</th><th scope="col" class="num">Usual Fare</th><th scope="col" class="num">Flight Time</th></tr></thead><tbody>${list.map(({ a, market: m }, i) => `${i === firstQuiet ? `<tr class="quiet"><th scope="rowgroup" colspan="6">${quiet}</th></tr>` : ''}<tr><td>${link(a)}</td><td>${esc(world.region.countries[a.country])}</td><td class="num">${fmt.whole(Math.round(m.peopleAWeek))}</td><td class="num">${rivals(m)}</td><td class="num">${fmt.money(m.fare(from, now))}</td><td class="num">${hours(a)}</td></tr>`).join('')}</tbody></table>`;
  }
  const others = (text) => searchAirports(world, text).filter((x) => x.value !== from);
  bindPicker($('#from'), $('#from-list'), { find: (text) => searchAirports(world, text), nothing, onPick: (x) => { from = x.value; chosenFrom = from.iata; drawPlaces(); } });
  bindPicker($('#to'), $('#to-list'), { find: others, nothing, onPick: (x) => open(x.value.iata) });
  $('#from').addEventListener('focus', (e) => e.target.select()); $('#from').addEventListener('blur', () => { $('#from').value = placeName(from); });
  $('#type').onchange = (e) => { chosenType = e.target.value; type = craft.find((c) => c.id === chosenType); drawPlaces(); };
  ctx.relayout = () => ctx.redraw(); drawMine(); drawPlaces(); return () => { root.oninput = root.onchange = root.onclick = null; };
}

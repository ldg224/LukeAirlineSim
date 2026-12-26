// All routes: the ones the airline has, then where else an aircraft could go.
import { esc, icon, placeName, pageHead } from '../dom.js';
import { bindPicker, searchAirports } from '../picker.js';
import { showRoute } from './route.js';
import { airportOf, routeId } from '../../sim/demand.js';
import { planFor } from '../../sim/live.js';
import { placesFrom, dailySeats, routeResults } from '../../sim/routes.js';

let chosenFrom = null, chosenType = null;

// #routes is the list, and two different airports after it open the route between them.
export function show(root, ctx, id = '') {
  const pair = id.split('-'), isPair = pair.length === 2 && pair[0] !== pair[1] && pair.every((c) => ctx.world.airports.some((a) => a.iata === c));
  return isPair ? showRoute(root, ctx, id) : showList(root, ctx);
}

function showList(root, ctx) {
  const { world, save, fmt, home, go, isPhone } = ctx, { ui } = world.settings, city = (iata) => esc(placeName(airportOf(world, iata))), now = ctx.now();
  // The player's own aircraft, or the ones for lease before they have any.
  const craft = save.fleet.length ? save.fleet.map((a) => ({ id: String(a.id), name: `${a.registration}, ${planFor(world, a).craft.name}`, craft: planFor(world, a).craft })) : world.leases.offers.map((o) => ({ id: o.id, name: o.name, craft: planFor(world, { offer: o.id }).craft }));
  let from = airportOf(world, chosenFrom ?? home.iata), type = craft.find((c) => c.id === chosenType) ?? craft[0];

  const mine = save.routes.map((r) => ({ r, flights: save.timetables.reduce((sum, t) => sum + t.legs.filter((x) => routeId(x.from, x.to) === r.id).reduce((n, x) => n + x.days.length, 0), 0), done: routeResults(save, r.id, now, ui.lookBackDays, home.zone) })), empty = routeResults(save, undefined, now, ui.lookBackDays, home.zone);
  const results = isPhone()
    ? `<ul class="near-phone">${mine.map(({ r, flights, done }) => `<li><span class="chip">${r.ends[1]}</span><div><a class="row-button" href="#routes/${r.ends.join('-')}">${city(r.ends[0])} to ${city(r.ends[1])}</a><small>${flights ? `${fmt.whole(flights)} Flights a Week` : 'Not Flying'}</small></div><div><b class="${done.profit < 0 ? 'bad' : ''}">${done.flights ? fmt.money(done.profit) : '-'}</b><small>${done.load === null ? 'None Landed' : `${fmt.percent(done.load)} Full`}</small></div></li>`).join('')}${empty.flights ? `<li><span class="chip">-</span><div>Flown Empty<small>${fmt.count(empty.flights, 'Flight', 'Flights')} to Reach a Route</small></div><div><b class="bad">${fmt.money(empty.profit)}</b><small>No Passengers</small></div></li>` : ''}</ul>`
    : `<table class="route-list"><thead><tr><th scope="col">Route</th><th scope="col" class="num">Flights a Week</th><th scope="col" class="num">Seats Filled</th><th scope="col" class="num">Passengers</th><th scope="col" class="num">Flight Profit</th></tr></thead><tbody>${mine.map(({ r, flights, done }) => `<tr><td><a href="#routes/${r.ends.join('-')}">${city(r.ends[0])} to ${city(r.ends[1])}</a></td><td class="num">${flights ? fmt.whole(flights) : 'Not Flying'}</td><td class="num">${done.load === null ? '-' : fmt.percent(done.load)}</td><td class="num">${done.flights ? fmt.whole(done.sold) : '-'}</td><td class="num ${done.profit < 0 ? 'bad' : ''}">${done.flights ? fmt.money(done.profit) : '-'}</td></tr>`).join('')}${empty.flights ? `<tr><td>Flown Empty, ${fmt.count(empty.flights, 'Flight', 'Flights')} to Reach a Route</td><td class="num">-</td><td class="num">-</td><td class="num">-</td><td class="num bad">${fmt.money(empty.profit)}</td></tr>` : ''}</tbody></table>`;
  root.innerHTML = `<div class="page">${pageHead('Routes', mine.length ? 'Choose a route to change its flights and fares.' : 'Choose two airports, then plan the flights and fares.')}
    ${mine.length ? `<section class="card"><header class="card-head routes-head"><h2>Your Routes</h2><span>Last ${fmt.whole(ui.lookBackDays)} Days, Before Rent and Airport Bills</span></header>${results}</section>` : ''}
    <section class="card"><header class="card-head"><h2>Open a Route</h2></header>
      <div class="route-from"><div class="field"><label for="from">From</label><div class="picker search">${icon('search')}<input id="from" type="search" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="from-list" aria-autocomplete="list"><ul id="from-list" role="listbox" aria-label="Airports" hidden></ul></div></div>
        <div class="field"><label for="to">To</label><div class="picker search">${icon('search')}<input id="to" type="search" autocomplete="off" spellcheck="false" placeholder="Any Airport" role="combobox" aria-expanded="false" aria-controls="to-list" aria-autocomplete="list"><ul id="to-list" role="listbox" aria-label="Airports" hidden></ul></div></div>
        <div class="field"><label for="type">Aircraft</label><span class="choose"><select id="type">${craft.map((c) => `<option value="${esc(c.id)}" ${c === type ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>${icon('chevron-right')}</span></div></div>
      <div data-places></div></section></div>`;
  const $ = (s) => root.querySelector(s), open = (to) => go(`#routes/${from.iata}-${to}`), nothing = 'No airport found. Try a city or an airport code.';

  function drawPlaces() {
    $('#from').value = placeName(from); $('#from').placeholder = placeName(from);
    const list = placesFrom(world, save, type.craft, from.iata, ui.routeChoices), plan = planFor(world, { offer: type.craft.id }), hours = (a) => fmt.lasts(plan.trip(from.iata, a.iata).ms), rivals = (m) => (m.rivalFlightsAWeek ? fmt.whole(Math.round(m.rivalFlightsAWeek)) : 'None'), link = (a) => `<a class="row-button" href="#routes/${from.iata}-${a.iata}">${esc(placeName(a))}</a>`;
    // Quiet places come last, because the list starts with the most passengers.
    const firstQuiet = list.findIndex((x) => x.quiet), quiet = `<b>Quiet for This Aircraft</b> <span>Fewer passengers a week than the ${fmt.whole(dailySeats(type.craft))} seats on one trip there and back a day</span>`;
    $('[data-places]').innerHTML = !list.length ? '<p class="empty"><b>Nowhere in Reach</b>This aircraft can\'t fly to another airport from here. Choose another airport or aircraft.</p>' : isPhone()
      ? `<ul class="near-phone">${list.map(({ a, market: m }, i) => `${i === firstQuiet ? `<li class="quiet">${quiet}</li>` : ''}<li><span class="chip">${a.iata}</span><div>${link(a)}<small>${hours(a)}, ${fmt.money(m.fare(from, now))}</small></div><div><b>${fmt.whole(Math.round(m.peopleAWeek))}</b><small>People a Week</small></div></li>`).join('')}</ul>`
      : `<table class="route-list"><thead><tr><th scope="col">Busiest Places in Reach</th><th scope="col">Country</th><th scope="col" class="num">Passengers a Week</th><th scope="col" class="num">Rival Flights a Week</th><th scope="col" class="num">Usual Fare</th><th scope="col" class="num">Flight Time</th></tr></thead><tbody>${list.map(({ a, market: m }, i) => `${i === firstQuiet ? `<tr class="quiet"><th scope="rowgroup" colspan="6">${quiet}</th></tr>` : ''}<tr><td>${link(a)}</td><td>${esc(world.region.countries[a.country])}</td><td class="num">${fmt.whole(Math.round(m.peopleAWeek))}</td><td class="num">${rivals(m)}</td><td class="num">${fmt.money(m.fare(from, now))}</td><td class="num">${hours(a)}</td></tr>`).join('')}</tbody></table>`;
  }
  const others = (text) => searchAirports(world, text).filter((x) => x.value !== from);
  bindPicker($('#from'), $('#from-list'), { find: (text) => searchAirports(world, text), nothing, onPick: (x) => { from = x.value; chosenFrom = from.iata; drawPlaces(); } });
  bindPicker($('#to'), $('#to-list'), { find: others, nothing, onPick: (x) => open(x.value.iata) });
  $('#from').addEventListener('focus', (e) => e.target.select()); $('#from').addEventListener('blur', () => { $('#from').value = placeName(from); });
  $('#type').onchange = (e) => { chosenType = e.target.value; type = craft.find((c) => c.id === chosenType); drawPlaces(); };
  ctx.relayout = () => ctx.redraw(); drawPlaces();
}

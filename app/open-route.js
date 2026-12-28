// Open a Route: pick the hub, then a destination from cards ranked by demand. No aircraft is chosen here; each card says how many could fly there.
import { esc, icon, placeName } from './dom.js';
import { bindPicker, searchAirports } from './picker.js';
import { createLiveMap } from './livemap.js';
import { airportOf, rivalFlights, routeId, isGuess } from '../sim/demand.js';
import { openRoutes } from '../sim/open-routes.js';
import { aircraftToTry, destinationsFrom } from '../sim/routes.js';

let chosenHub = null, shown = 0;

export function openRouteCard(host, ctx) {
  const { world, save, fmt, home, go } = ctx, { ui, routeMap } = world.settings, now = ctx.now(), airport = (iata) => airportOf(world, iata), crafts = aircraftToTry(world, save).map((c) => c.craft);
  const owned = save.fleet.length, mine = [...new Set([home.iata, ...save.stations.map((s) => s.iata)])];
  let hub = airport(chosenHub ?? home.iata), list = [];
  if (!shown) shown = ui.routeCards;
  const box = (id, label, placeholder) => `<div class="picker search">${icon('search')}<input id="${id}" type="search" placeholder="${placeholder}" aria-label="${label}" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="${id}-list" aria-autocomplete="list"><ul id="${id}-list" role="listbox" aria-label="Airports" hidden></ul></div>`;
  host.innerHTML = `<div class="or-top"><div class="or-ask">
      <h2>Where Will You Fly Next?</h2>
      <p class="or-lead">See how many people want to fly there before you pay anything. A route is only opened when you say so.</p>
      <ol class="or-steps">
        <li><h3>Choose Your Hub</h3><div class="or-hubs" data-hubs></div>${box('or-hub', 'Another airport to fly from', 'Another Airport')}</li>
        <li><h3>Choose a Destination</h3><p data-say></p>${box('or-to', 'Destination city or airport code', 'City or Airport Code')}</li>
      </ol></div><div class="live-map or-map" data-map></div></div>
    <div data-cards></div>`;
  const $ = (s) => host.querySelector(s), map = createLiveMap($('[data-map]'), { ...world, settings: { ...world.settings, liveMap: { ...world.settings.liveMap, ...routeMap } } });
  // A destination already flown, or opened and waiting for flights, is listed higher up the page.
  const taken = (a) => { const id = routeId(hub.iata, a.iata); return openRoutes(save).some((r) => r.id === id) || (save.opened ?? []).includes(id); };
  const reach = (n) => { const all = crafts.length, many = fmt.whole(all); if (!owned) return n === all ? 'Any Starter Aircraft Can Reach It' : `${fmt.whole(n)} of ${many} Starter Aircraft Can Reach It`; if (all === 1) return 'Your Aircraft Can Reach It'; return n === all ? `All ${many} of Your Aircraft Can Reach It` : `${fmt.whole(n)} of Your ${many} Aircraft Can Reach It`; };
  const card = ({ a, market: m, able }, i, most) => {
    const rivals = rivalFlights(m), fact = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
    return `<li class="${i ? '' : 'is-top'}"><a href="#routes/${hub.iata}-${a.iata}">
      <span class="or-place"><b class="or-code">${a.iata}</b><span><b>${esc(placeName(a))}</b><small>${i ? esc(world.region.countries[a.country]) : `Busiest You Don't Fly, ${esc(world.region.countries[a.country])}`}</small></span></span>
      <span class="or-demand"><b>${fmt.whole(Math.round(m.peopleAWeek))}</b><small>Passengers a Week${isGuess(m) ? ', Estimated' : ''}</small><i style="--v:${most ? m.peopleAWeek / most : 0}" aria-hidden="true"></i></span>
      <dl class="or-facts">${fact('Distance', `${fmt.whole(Math.round(m.km))} km`)}${fact('Usual Fare', fmt.money(m.fare(hub, now)))}${fact('Rival Flights', rivals ? `${fmt.whole(rivals)} a Week` : 'None')}</dl>
      <span class="or-foot"><span class="${able < crafts.length ? 'is-some' : ''}">${reach(able)}</span><span class="or-go">See Route${icon('arrow-right')}</span></span></a></li>`;
  };
  function drawCards() {
    const rest = list.length - shown, most = list[0]?.market.peopleAWeek;
    $('[data-cards]').innerHTML = !list.length ? `<p class="empty"><b>Nowhere New in Reach</b>${owned ? 'Your aircraft' : 'The starter aircraft'} can't open a new route from ${esc(placeName(hub))}. Choose another hub.</p>`
      : `<ol class="or-cards">${list.slice(0, shown).map((x, i) => card(x, i, most)).join('')}</ol>${rest > 0 ? `<div class="or-more"><button type="button" class="button" data-more>Show ${fmt.count(Math.min(rest, ui.routeCards + 1), 'More Destination', 'More Destinations')}</button></div>` : ''}`;
  }
  function draw() {
    list = destinationsFrom(world, save, crafts, hub.iata).filter((x) => !taken(x.a));
    const hubs = mine.includes(hub.iata) ? mine : [...mine, hub.iata];
    $('[data-hubs]').innerHTML = hubs.map((c) => `<button type="button" data-hub="${c}" aria-pressed="${c === hub.iata}"><b>${c}</b><span>${esc(placeName(airport(c)))}</span></button>`).join('');
    $('[data-say]').textContent = list.length ? `${fmt.count(list.length, 'new place', 'new places')} in reach of ${placeName(hub)}, busiest first below, or search for one.` : 'Search for any airport.';
    const top = list.slice(0, shown);
    map.draw({ places: [hub, ...top.map((x) => x.a)], routes: top.map((x) => [hub, x.a]), flying: [], label: `Map of the busiest places to fly to from ${placeName(hub)}` });
    drawCards();
  }
  const from = (a) => { hub = a; chosenHub = a.iata; shown = ui.routeCards; draw(); }, nothing = 'No airport found. Try a city or an airport code.';
  bindPicker($('#or-hub'), $('#or-hub-list'), { find: (text) => searchAirports(world, text), nothing, onPick: (x) => { $('#or-hub').value = ''; from(x.value); } });
  bindPicker($('#or-to'), $('#or-to-list'), { find: (text) => searchAirports(world, text).filter((x) => x.value !== hub), nothing, onPick: (x) => go(`#routes/${hub.iata}-${x.value.iata}`) });
  host.onclick = (e) => {
    const b = e.target.closest('[data-hub]'); if (b) { from(airport(b.dataset.hub)); $(`[data-hub="${b.dataset.hub}"]`).focus(); return; }
    if (e.target.closest('[data-more]')) { shown += ui.routeCards + 1; draw(); }
  };
  draw();
  return () => { host.onclick = null; map.destroy(); };
}

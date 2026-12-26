// The full map: every airport, how far an aircraft can fly from home, and the facts about the airport you choose.
import { esc, icon, pill, placeName, pageHead } from '../dom.js';
import { createMap } from '../map.js';
import { distanceKm, flightHours, isDaylight, sunAt } from '../../sim/geo.js';
import { listingOf } from '../../sim/fleet.js';

let satellite = false, chosenType = null;

export function show(root, ctx, focus = null) {
  const { world, save, fmt, home, isPhone } = ctx, { astronomy: astro, flying, settings, region, leases } = world;
  const country = (a) => region.countries[a.country], airport = (iata) => world.airports.find((a) => a.iata === iata);
  // Your own aircraft come first, then the ones you could lease.
  const mine = save.fleet.map((a) => listingOf(world, a)), types = [...new Set([...mine, ...leases.offers])];
  let aircraft = types.find((t) => t.id === chosenType) ?? types[0], chosen = home, sun = sunAt(ctx.now(), astro);

  // Facts about one airport. null means nobody recorded it.
  const runwayOf = (a) => a.runways.reduce((most, r) => (r.lengthM > (most ?? 0) ? r.lengthM : most), null);
  const facts = new Map(world.airports.map((a) => [a.iata, { km: distanceKm(home, a, astro), runway: runwayOf(a) }]));
  const inReach = (a) => facts.get(a.iata).km <= aircraft.rangeKm;
  const canLand = (a) => { const { runway } = facts.get(a.iata); return runway === null ? null : runway >= aircraft.runwayM; };
  const hoursTo = (a) => fmt.hours(flightHours(facts.get(a.iata).km, aircraft, flying));

  root.innerHTML = `<div class="page">${pageHead('Airport Map', `${fmt.whole(world.airports.length)} airports. The dashed line shows how far the aircraft can fly from ${esc(placeName(home))}, and darker areas are in night.`)}
    <div class="split"><section class="card map-card"><header class="card-head"><p class="field is-inline"><label for="reach">Range Of</label><select id="reach">${types.map((t) => `<option value="${esc(t.id)}" ${t === aircraft ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></p>
        <div class="segment" role="group" aria-label="Map style"><button type="button" data-view="map">Map</button><button type="button" data-view="satellite">Satellite</button></div></header>
        <div class="map"><div class="map-host"></div><p class="map-credit"></p></div></section>
      <section class="card spot" aria-label="Airport" aria-live="polite"></section></div>
    <section class="card"><header class="card-head"><h2>Nearest Airports in Range</h2></header><div class="near"></div></section></div>`;
  const $ = (s) => root.querySelector(s);
  const map = createMap($('.map-host'), { settings, outline: world.outline, astro, airports: world.airports, home, onSelect: (a) => choose(a) });

  function drawView() {
    map.setSatellite(satellite);
    const credit = world.credits.find((c) => c.use === (satellite ? 'satellite' : 'map'));
    $('.map-credit').innerHTML = `<a href="${esc(credit.url)}" target="_blank" rel="noopener">${esc(credit.who)}</a>, ${esc(credit.licence)}`;
    root.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.view === 'satellite') === satellite)));
  }

  function drawSpot() {
    const a = chosen, { km, runway } = facts.get(a.iata), isHome = a === home, missing = '<span class="dim">Not Recorded</span>', tile = (name, value) => `<div><dt>${name}</dt><dd>${value}</dd></div>`;
    const answer = (ok, yes, no, none) => pill(ok === null ? none : ok ? yes : no, ok === null ? '' : ok ? 'is-good' : 'is-bad', ok === null ? 'info' : ok ? 'check' : 'x');
    $('.spot').innerHTML = `<header class="card-head"><div><h2>${esc(placeName(a))}</h2><p>${esc(a.name)}</p></div>${isHome ? pill('Home') : ''}</header>
      <div class="spot-body"><p class="chips"><span class="chip">${esc(a.iata)}</span>${a.icao ? `<span class="chip">${esc(a.icao)}</span>` : ''}<span>${esc(country(a))}</span></p>
      <p class="spot-clock"><b data-spot-time></b><span data-spot-day></span></p>
      <dl class="tiles">${isHome ? '' : tile('Distance from Home', fmt.km(km)) + tile('Flight Time, Estimate', inReach(a) ? hoursTo(a) : 'Too Far')}${tile('Longest Runway', runway === null ? missing : fmt.m(runway))}${tile('Height Above Sea', a.elevationM === null || a.elevationM === undefined ? missing : fmt.m(a.elevationM))}</dl>
      <h3>${esc(aircraft.name)}</h3><p class="chips">${isHome ? '' : answer(inReach(a), 'In Range', `${fmt.km(km - aircraft.rangeKm)} Too Far`)}${answer(canLand(a), 'Runway Is Long Enough', 'Runway Is Too Short', 'Runway Not Recorded')}</p>
      <p class="hint">Flies up to ${fmt.km(aircraft.rangeKm)} and needs ${fmt.m(aircraft.runwayM)} of runway. Both are estimates.</p></div>`;
    tick();
  }

  const button = (a) => `<button type="button" class="row-button">${esc(placeName(a))}</button>`, clock = (a) => `<span data-zone="${esc(a.zone)}"></span>`;
  function drawNear() {
    const nearest = world.airports.filter((a) => a !== home && inReach(a) && canLand(a)).sort((a, b) => facts.get(a.iata).km - facts.get(b.iata).km).slice(0, settings.ui.nearestAirports);
    $('.near').innerHTML = !nearest.length ? '<p class="empty">No other airport is close enough.</p>' : isPhone()
      ? `<ul class="near-phone">${nearest.map((a) => `<li data-iata="${esc(a.iata)}"><span class="chip">${esc(a.iata)}</span><div>${button(a)}<small>${esc(country(a))}, ${clock(a)}</small></div><div><b>${fmt.km(facts.get(a.iata).km)}</b><small>${hoursTo(a)}</small></div></li>`).join('')}</ul>`
      : `<table><thead><tr><th scope="col">Airport</th><th scope="col">Code</th><th scope="col">Country</th><th scope="col" class="num">Distance</th><th scope="col" class="num">Flight Time</th><th scope="col" class="num">Local Time</th><th scope="col" class="num">Runway</th></tr></thead><tbody>${nearest.map((a) => `<tr data-iata="${esc(a.iata)}"><td>${button(a)}</td><td><span class="chip">${esc(a.iata)}</span></td><td>${esc(country(a))}</td><td class="num">${fmt.km(facts.get(a.iata).km)}</td><td class="num">${hoursTo(a)}</td><td class="num">${clock(a)}</td><td class="num">${fmt.m(facts.get(a.iata).runway)}</td></tr>`).join('')}</tbody></table>`;
  }

  function choose(a, move = false) {
    chosen = a; map.select(a.iata, { move }); drawSpot();
    root.querySelectorAll('.near [data-iata]').forEach((row) => row.classList.toggle('is-on', row.dataset.iata === a.iata));
  }
  ctx.relayout = () => { drawNear(); choose(chosen); };
  function reach() { map.setReach(aircraft.rangeKm, inReach); drawNear(); choose(chosen); }

  root.firstElementChild.addEventListener('click', (e) => {
    const view = e.target.closest('[data-view]'), row = e.target.closest('.near [data-iata]');
    if (view) { satellite = view.dataset.view === 'satellite'; drawView(); }
    if (row) choose(airport(row.dataset.iata), true);
  });
  $('#reach').onchange = (e) => { chosenType = e.target.value; aircraft = types.find((t) => t.id === chosenType); reach(); };

  const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
  function tick() {
    const now = ctx.now();
    setText($('[data-spot-time]'), fmt.time(now, chosen.zone));
    setText($('[data-spot-day]'), `${fmt.day(now, chosen.zone)}, ${isDaylight(chosen, sun) ? 'Daylight' : 'Night'}`);
    root.querySelectorAll('[data-zone]').forEach((el) => setText(el, fmt.time(now, el.dataset.zone)));
  }
  function moveSun() { sun = sunAt(ctx.now(), astro); map.setSun(sun); tick(); }

  chosen = airport(focus) ?? home; drawView(); reach(); moveSun();
  const wake = focus ? requestAnimationFrame(() => requestAnimationFrame(() => choose(chosen, true))) : 0;
  const timers = [setInterval(tick, settings.ui.clockRefreshMs), setInterval(moveSun, settings.ui.daylightRefreshMs)];
  return () => { timers.forEach(clearInterval); cancelAnimationFrame(wake); map.destroy(); };
}

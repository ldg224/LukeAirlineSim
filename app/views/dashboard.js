// The dashboard: first steps, key figures, live map, airport facts, nearest airports and cabin designs.
import { esc, icon, placeName, pageHead } from '../dom.js';
import { createMap } from '../map.js';
import { distanceKm, flightHours, isDaylight, sunAt } from '../../sim/geo.js';
import { planCabin } from '../../sim/cabin.js';

let satellite = false;

export function showDashboard(root, ctx, focus = null) {
  const { world, save, fmt, home, phone } = ctx;
  const { astronomy: astro, flying, settings, region } = world;
  const country = (a) => region.countries[a.country], airport = (iata) => world.airports.find((a) => a.iata === iata);
  const aircraft = world.aircraft[0];
  let chosen = home, sun = sunAt(ctx.now(), astro);

  // Facts about one airport for the aircraft. null means nobody recorded it.
  const runwayOf = (a) => a.runways.reduce((most, r) => (r.lengthM > (most ?? 0) ? r.lengthM : most), null);
  const facts = new Map(world.airports.map((a) => [a.iata, { km: distanceKm(home, a, astro), runway: runwayOf(a) }]));
  const inReach = (a) => facts.get(a.iata).km <= aircraft.rangeKm;
  const canLand = (a) => { const { runway } = facts.get(a.iata); return runway === null ? null : runway >= aircraft.runwayM; };
  const hoursTo = (a) => fmt.hours(flightHours(facts.get(a.iata).km, aircraft, flying));
  const others = world.airports.filter((a) => a !== home), usable = others.filter((a) => inReach(a) && canLand(a));
  const nearest = [...usable].sort((a, b) => facts.get(a.iata).km - facts.get(b.iata).km).slice(0, settings.ui.nearestAirports);
  const designs = save.cabins.map((d) => ({ d, plan: planCabin(d, world.aircraft.find((a) => a.id === d.aircraft), world.cabin) }));

  const steps = [['Found your airline', true], ['Choose your home airport', true], ['Design your first cabin', designs.length > 0]], done = steps.filter(([, ok]) => ok).length;
  const launch = done === steps.length ? '' : `<section class="card launch"><header class="card-head">${icon('plane-takeoff')}<h2>Launch your airline</h2><span class="launch-count">${done} of ${steps.length} steps completed<span class="meter"><i style="--v:${done / steps.length}"></i></span></span></header>
    <div class="launch-body"><ol>${steps.map(([name, ok], i) => `<li class="${ok ? 'is-done' : 'is-next'}"><span>${ok ? icon('check') : i + 1}</span>${name}</li>`).join('')}</ol>
    <div class="launch-next"><h3>Design your first cabin</h3><p>Choose the classes, seats, legroom, food and Wi-Fi your passengers will have. Start from a ready layout and change anything.</p><a class="button is-main" href="#cabins">Design a cabin ${icon('arrow-right')}</a></div></div></section>`;
  const stat = (name, value, note, extra = '') => `<div><dt>${name}</dt><dd>${value}</dd><p>${note}</p>${extra}</div>`;
  const biggest = designs.reduce((most, x) => (x.plan.seats > (most?.plan.seats ?? 0) ? x : most), null);

  root.innerHTML = `<div class="page">
    ${pageHead('Dashboard', `${esc(save.airline.name)}, based in ${esc(placeName(home))}, ${esc(country(home))}`, `<a class="button" href="#settings">${icon('settings')}Settings</a><a class="button is-main" href="#cabins">${icon('add')}New cabin design</a>`)}
    ${launch}
    <dl class="card stats">${stat('Cash', fmt.money(save.cash), save.cash === world.economy.startingCash ? 'Your starting money, nothing spent yet' : 'Available to spend')}
      ${stat('Airports you can reach', fmt.whole(usable.length), `of ${fmt.whole(others.length)}, flying an ${esc(aircraft.short)}`, `<span class="meter"><i style="--v:${usable.length / others.length}"></i></span>`)}
      ${stat('Countries and territories in reach', fmt.whole(new Set(usable.map((a) => a.country)).size), `of ${fmt.whole(Object.keys(region.countries).length)} on the map`)}
      ${stat('Cabin designs', fmt.whole(designs.length), biggest ? `Largest has ${fmt.count(biggest.plan.seats, 'seat', 'seats')}` : 'None yet')}</dl>
    <div class="split">
      <section class="card map-card"><header class="card-head"><div><h2>Live map</h2><p>Shaded where it is night. The line shows how far an ${esc(aircraft.short)} can fly from home.</p></div>
        <div class="segment" role="group" aria-label="Map style"><button type="button" data-view="map" aria-pressed="${!satellite}">Map</button><button type="button" data-view="satellite" aria-pressed="${satellite}">Satellite</button></div></header>
        <div class="map"><div class="map-host"></div><p class="map-credit"></p></div></section>
      <section class="card spot" aria-label="Airport" aria-live="polite"></section>
    </div>
    <div class="split">
      <section class="card"><header class="card-head"><div><h2>Nearest airports</h2><p>Within reach, with a runway long enough for an ${esc(aircraft.short)}</p></div></header><div class="near"></div></section>
      <section class="card"><header class="card-head"><div><h2>Cabin designs</h2><p>${designs.length ? 'Seats and the cost to fit each aircraft' : 'Layouts you can start from'}</p></div>${designs.length ? '<a class="button" href="#cabins">All designs</a>' : ''}</header>
        <ul class="mini-designs">${(designs.length ? designs : world.cabin.starts.map((s) => { const d = { ...s, aircraft: aircraft.id }; return { d, plan: planCabin(d, aircraft, world.cabin) }; })).slice(0, settings.ui.menuDesigns).map(({ d, plan }) => `<li><a href="#cabins${designs.length ? `/${d.id}` : ''}"><span class="mini-head"><b>${esc(d.name)}</b>${plan.problems.length ? '<span class="pill is-bad">Doesn’t fit yet</span>' : ''}</span>${ctx.cabinPlan(d)}<span class="mini-foot"><span><b>${fmt.whole(plan.seats)}</b> seats</span><span><b>${fmt.money(plan.cost.total)}</b></span></span></a></li>`).join('')}</ul></section>
    </div></div>`;
  const $ = (s) => root.querySelector(s);
  const map = createMap($('.map-host'), { settings, outline: world.outline, astro, airports: world.airports, home, onSelect: (a) => choose(a) });

  function drawView() {
    map.setSatellite(satellite);
    const credit = world.credits.find((c) => c.use === (satellite ? 'satellite' : 'map'));
    $('.map-credit').innerHTML = `<a href="${esc(credit.url)}" target="_blank" rel="noopener">${esc(credit.who)}</a>, ${esc(credit.licence)}`;
    root.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.view === 'satellite') === satellite)));
  }

  function drawSpot() {
    const a = chosen, { km, runway } = facts.get(a.iata), isHome = a === home, missing = '<span class="dim">Not recorded</span>';
    const tile = (name, value) => `<div><dt>${name}</dt><dd>${value}</dd></div>`;
    const pill = (ok, yes, no, none) => `<span class="pill ${ok === null ? '' : ok ? 'is-good' : 'is-bad'}">${icon(ok === null ? 'info' : ok ? 'check' : 'x')}${ok === null ? none : ok ? yes : no}</span>`;
    $('.spot').innerHTML = `<header class="card-head"><div><h2>${esc(placeName(a))}</h2><p>${esc(a.name)}</p></div>${isHome ? `<span class="pill is-accent">${icon('house')}Home</span>` : `<button type="button" class="button" data-home>${icon('house')}Show home</button>`}</header>
      <div class="spot-body"><p class="chips"><span class="chip">${esc(a.iata)}</span>${a.icao ? `<span class="chip">${esc(a.icao)}</span>` : ''}<span>${esc(country(a))}</span></p>
      <p class="spot-clock"><b data-spot-time></b><span data-spot-day></span></p>
      <dl class="tiles">${isHome ? '' : tile('Distance from home', fmt.km(km)) + tile('Flight time, estimate', inReach(a) ? hoursTo(a) : 'Too far')}${tile('Longest runway', runway === null ? missing : fmt.m(runway))}${tile('Height above sea', a.elevationM === null || a.elevationM === undefined ? missing : fmt.m(a.elevationM))}</dl>
      <h3>${esc(aircraft.name)}</h3><p class="chips">${isHome ? '' : pill(inReach(a), 'In reach', `${fmt.km(km - aircraft.rangeKm)} too far`)}${pill(canLand(a), 'Runway is long enough', 'Runway is too short', 'Runway length not recorded')}</p>
      <p class="hint">Flies up to ${fmt.km(aircraft.rangeKm)} and needs ${fmt.m(aircraft.runwayM)} of runway. Both are estimates.</p></div>`;
    tick();
  }

  function choose(a, move = false) {
    chosen = a; map.select(a.iata, { move }); drawSpot();
    root.querySelectorAll('.near [data-iata]').forEach((row) => row.classList.toggle('is-on', row.dataset.iata === a.iata));
  }

  const button = (a) => `<button type="button" class="row-button">${esc(placeName(a))}</button>`, clock = (a) => `<span data-zone="${esc(a.zone)}"></span>`;
  $('.near').innerHTML = phone
    ? `<ul class="near-phone">${nearest.map((a) => `<li data-iata="${esc(a.iata)}"><span class="chip">${esc(a.iata)}</span><div>${button(a)}<small>${esc(country(a))}, ${clock(a)}</small></div><div><b>${fmt.km(facts.get(a.iata).km)}</b><small>${hoursTo(a)}</small></div></li>`).join('')}</ul>`
    : `<table><thead><tr><th scope="col">Airport</th><th scope="col">Code</th><th scope="col">Country</th><th scope="col" class="num">Distance</th><th scope="col" class="num">Flight time</th><th scope="col" class="num">Local time</th><th scope="col" class="num">Runway</th></tr></thead><tbody>${nearest.map((a) => `<tr data-iata="${esc(a.iata)}"><td>${button(a)}</td><td><span class="chip">${esc(a.iata)}</span></td><td>${esc(country(a))}</td><td class="num">${fmt.km(facts.get(a.iata).km)}</td><td class="num">${hoursTo(a)}</td><td class="num">${clock(a)}</td><td class="num">${fmt.m(facts.get(a.iata).runway)}</td></tr>`).join('')}</tbody></table>`;
  if (!nearest.length) $('.near').innerHTML = `<p class="empty">No other airport is close enough for an ${esc(aircraft.short)}.</p>`;

  root.firstElementChild.addEventListener('click', (e) => {
    const view = e.target.closest('[data-view]'), row = e.target.closest('.near [data-iata]');
    if (view) { satellite = view.dataset.view === 'satellite'; drawView(); }
    if (row) choose(airport(row.dataset.iata), true);
    if (e.target.closest('[data-home]')) choose(home, true);
  });

  const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
  function tick() {
    const now = ctx.now();
    setText($('[data-spot-time]'), fmt.time(now, chosen.zone));
    setText($('[data-spot-day]'), `${fmt.day(now, chosen.zone)}, ${isDaylight(chosen, sun) ? 'daylight' : 'night'}`);
    root.querySelectorAll('[data-zone]').forEach((el) => setText(el, fmt.time(now, el.dataset.zone)));
  }
  function moveSun() { sun = sunAt(ctx.now(), astro); map.setSun(sun); tick(); }

  map.setReach(aircraft.rangeKm, inReach);
  drawView(); choose(airport(focus) ?? home); moveSun();
  const wake = focus ? requestAnimationFrame(() => requestAnimationFrame(() => choose(chosen, true))) : 0;
  const timers = [setInterval(tick, settings.ui.clockRefreshMs), setInterval(moveSun, settings.ui.daylightRefreshMs)];
  return () => { timers.forEach(clearInterval); cancelAnimationFrame(wake); map.destroy(); };
}

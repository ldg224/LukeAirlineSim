// The full map: every airport, how far an aircraft can fly from home, and the facts about the airport you choose.
import { esc, icon, pill, placeName, pageHead } from '../dom.js';
import { createMap } from '../map.js';
import { distanceKm, flightHours, isDaylight, sunAt } from '../../sim/geo.js';
import { listingOf, firstPlanes, typeFacts } from '../../sim/fleet.js';
import { busyness } from '../../sim/boards.js';
import { localAt } from '../../sim/clock.js';

export const styles = ['airport-map.tokens', 'airport-map'];
export const needs = ['airport-pages'];
const plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(), SIZE_NAMES = { large: 'Large', medium: 'Medium', small: 'Small' };
// What is being filtered, kept while the player looks at an airport and comes back.
let filters = {};

let satellite = false, chosenType = null;

// The aircraft to choose from, each kind once: the player's own first, then a few a new airline could start with. Two that share a name but not a range say how far each can fly.
export function rangesOf(world, save, km) {
  const kinds = new Map(); for (const t of [...save.fleet.map((a) => listingOf(world, a)), ...firstPlanes(world).map(({ type }) => typeFacts(world, type))]) { const id = `${t.name}, ${km(t.rangeKm)}`; if (!kinds.has(id)) kinds.set(id, { ...t, id }); }
  const list = [...kinds.values()]; return list.map((t) => ({ ...t, label: list.some((x) => x !== t && x.name === t.name) ? t.id : t.name }));
}

export function show(root, ctx, focus = null) {
  const { world, save, fmt, home, isPhone } = ctx, { astronomy: astro, flying, settings, region } = world;
  const country = (a) => region.countries[a.country], airport = (iata) => world.airports.find((a) => a.iata === iata);
  const types = rangesOf(world, save, fmt.km);
  let waiting = 0, aircraft = types.find((t) => t.id === chosenType) ?? types[0], chosen = home, sun = sunAt(ctx.now(), astro);

  // Facts about one airport. null means nobody recorded it.
  const runwayOf = (a) => a.runways.reduce((most, r) => (r.lengthM > (most ?? 0) ? r.lengthM : most), null);
  const facts = new Map(world.airports.map((a) => [a.iata, { km: distanceKm(home, a, astro), runway: runwayOf(a) }]));
  const inReach = (a) => facts.get(a.iata).km <= aircraft.rangeKm;
  const canLand = (a) => { const { runway } = facts.get(a.iata); return runway === null ? null : runway >= aircraft.runwayM; };
  const hoursTo = (a) => fmt.hours(flightHours(facts.get(a.iata).km, aircraft, flying));

  const busy = busyness(world, save, localAt(ctx.now(), home.zone).day), bans = new Set(world.curfews.curfews.map((c) => c.iata)), slots = new Set(world.slots.airports.map((x) => x.iata)), flownBy = new Set(save.routes.flatMap((r) => r.ends ?? r.id.split('-'))), flightsAt = (a) => busy.get(a.iata)?.flights ?? 0;
  // Each filter: its id, name, choices, and the test an airport has to pass.
  const FILTERS = [
    ['size', 'Size', [['', 'Any'], ...Object.entries(SIZE_NAMES)], (a, v) => a.size === v],
    ['flown', 'Flights', [['', 'Any'], ['yes', 'Has Flights'], ['no', 'No Flights'], ['mine', 'You Fly There'], ['new', 'New to You']], (a, v) => ({ yes: flightsAt(a) > 0, no: !flightsAt(a), mine: flownBy.has(a.iata), new: !flownBy.has(a.iata) })[v]],
    ['runway', 'Longest Runway', [['', 'Any'], ...world.airportPages.runwaySteps.map((m) => [String(m), `${fmt.m(m)}+`])], (a, v) => facts.get(a.iata).runway >= Number(v)],
    ['country', 'Country', [['', 'Any'], ...[...new Set(world.airports.map((a) => a.country))].map((c) => [c, region.countries[c]]).sort((x, y) => x[1].localeCompare(y[1]))], (a, v) => a.country === v],
    ['ban', 'Night Ban', [['', 'Any'], ['yes', 'Yes'], ['no', 'No']], (a, v) => bans.has(a.iata) === (v === 'yes')],
    ['slots', 'Slots Needed', [['', 'Any'], ['yes', 'Yes'], ['no', 'No']], (a, v) => slots.has(a.iata) === (v === 'yes')],
  ];
  const passes = (a) => FILTERS.every(([id, , , test]) => !filters[id] || test(a, filters[id]));
  root.innerHTML = `<div class="page">${pageHead('Airport Map', `<span data-count-airports></span> The dashed line shows how far the aircraft can fly from ${esc(placeName(home))}, and darker areas are in night.`)}
    <section class="card air-filters"><div class="air-find"><div class="picker search">${icon('search')}<input type="search" id="air-find" autocomplete="off" spellcheck="false" placeholder="Find an Airport" aria-label="Find an airport"></div><ul data-found hidden></ul></div><button type="button" class="button" data-clear>Clear Filters</button>${FILTERS.map(([id, name, choices]) => `<div class="field"><label for="air-${id}">${name}</label><span class="choose"><select id="air-${id}" data-filter="${id}">${choices.map(([key, text]) => `<option value="${esc(key)}" ${key === (filters[id] ?? '') ? 'selected' : ''}>${esc(text)}</option>`).join('')}</select>${icon('chevron-right')}</span></div>`).join('')}</section>
    <div class="split"><section class="card map-card"><header class="card-head"><p class="field is-inline"><label for="reach">Range Of</label><select id="reach">${types.map((t) => `<option value="${esc(t.id)}" ${t === aircraft ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select></p>
        <div class="segment" role="group" aria-label="Map style"><button type="button" data-view="map">Map</button><button type="button" data-view="satellite">Satellite</button></div></header>
        <div class="map"><div class="map-host"></div><div class="air-card" hidden></div><p class="map-credit"></p></div></section>
      <section class="card spot" aria-label="Airport" aria-live="polite"></section></div>
    <div class="pair air-lists"><section class="card"><header class="card-head"><div><h2>Biggest Airports in View</h2><p>Move the map to change the list.</p></div></header><div data-top></div></section>
    <section class="card"><header class="card-head"><div><h2>Nearest Airports in Range</h2></div></header><div class="near"></div></section></div></div>`;
  const $ = (s) => root.querySelector(s);
  const map = createMap($('.map-host'), { settings, outline: world.outline, astro, airports: world.airports, home, onSelect: (a) => choose(a), onHover: point, onView: () => { point(null); waiting ||= setTimeout(drawTop, world.airportPages.topWaitMs); } });
  function point(a, at) {
    const card = $('.air-card'); card.hidden = !a; if (!a) return; const { runway } = facts.get(a.iata), n = flightsAt(a);
    card.innerHTML = `<b>${esc(placeName(a))}</b><small>${esc(country(a))}, ${esc(a.iata)}</small><span>${n ? `${fmt.count(n, 'Flight', 'Flights')} a Week` : 'Nobody Flies Here'}</span><span>${runway === null ? 'Runway Not Recorded' : `${fmt.m(runway)} of Runway`}</span>`;
    const box = $('.map'); card.style.left = `${Math.min(Math.max(0, at.x - card.offsetWidth / 2), box.clientWidth - card.offsetWidth)}px`; card.style.top = `${at.y > box.clientHeight / 2 ? at.y - card.offsetHeight - settings.map.labelPaddingPx * 2 : at.y + settings.map.labelPaddingPx * 2}px`;
  }
  function drawTop() {
    waiting = 0; const list = map.inView().sort((p, q) => flightsAt(q) - flightsAt(p) || (facts.get(q.iata).runway ?? 0) - (facts.get(p.iata).runway ?? 0)).slice(0, settings.ui.nearestAirports);
    $('[data-top]').innerHTML = list.length ? `<ul class="near-phone">${list.map((a) => `<li data-iata="${esc(a.iata)}" class="${a === chosen ? 'is-on' : ''}"><span class="chip">${esc(a.iata)}</span><div>${button(a)}<small>${esc(country(a))}</small></div><div><b>${flightsAt(a) ? fmt.whole(flightsAt(a)) : 'None'}</b><small>Flights a Week</small></div></li>`).join('')}</ul>` : '<p class="empty"><b>No Airports in View</b>Move the map, or clear a filter.</p>';
  }
  function filter() {
    map.setShown(passes); const left = world.airports.filter(passes), n = left.length; if (n && n < world.airports.length && !map.inView().length) map.fit(left.map((a) => a.iata)); $('[data-count-airports]').textContent = n === world.airports.length ? `${fmt.whole(n)} airports.` : `${fmt.whole(n)} of ${fmt.whole(world.airports.length)} airports.`; $('[data-clear]').disabled = !Object.values(filters).some(Boolean); drawTop(); drawNear();
  }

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
      <dl class="tiles">${isHome ? '' : tile('Distance from Home', fmt.km(km)) + tile('Flight Time, Estimate', inReach(a) ? hoursTo(a) : 'Too Far')}${tile('Flights a Week', flightsAt(a) ? fmt.whole(flightsAt(a)) : 'None') + tile('Airlines', fmt.whole(busy.get(a.iata)?.airlines.size ?? 0)) + tile('Longest Runway', runway === null ? missing : fmt.m(runway))}${tile('Height Above Sea', a.elevationM === null || a.elevationM === undefined ? missing : fmt.m(a.elevationM))}</dl>
      <h3>${esc(aircraft.name)}</h3><p class="chips">${isHome ? '' : answer(inReach(a), 'In Range', `${fmt.km(km - aircraft.rangeKm)} Too Far`)}${answer(canLand(a), 'Runway Is Long Enough', 'Runway Is Too Short', 'Runway Not Recorded')}</p>
      <p class="hint">Flies up to ${fmt.km(aircraft.rangeKm)} and needs ${fmt.m(aircraft.runwayM)} of runway. Both are estimates.</p><p class="air-links">${bans.has(a.iata) ? pill('Night Ban', 'is-warn', 'moon') : ''}${slots.has(a.iata) ? pill('Slots Needed', 'is-warn', 'clock') : ''}<a href="#airports/${a.iata}">Open Its Page</a></p></div>`;
    tick();
  }

  const button = (a) => `<button type="button" class="row-button">${esc(placeName(a))}</button>`, clock = (a) => `<span data-zone="${esc(a.zone)}"></span>`;
  function drawNear() {
    const nearest = world.airports.filter((a) => a !== home && inReach(a) && canLand(a) && passes(a)).sort((a, b) => facts.get(a.iata).km - facts.get(b.iata).km).slice(0, settings.ui.nearestAirports);
    $('.near').innerHTML = !nearest.length ? '<p class="empty">No other airport is close enough.</p>' : isPhone()
      ? `<ul class="near-phone">${nearest.map((a) => `<li data-iata="${esc(a.iata)}"><span class="chip">${esc(a.iata)}</span><div>${button(a)}<small>${esc(country(a))}, ${clock(a)}</small></div><div><b>${fmt.km(facts.get(a.iata).km)}</b><small>${hoursTo(a)}</small></div></li>`).join('')}</ul>`
      : `<table><thead><tr><th scope="col">Airport</th><th scope="col">Code</th><th scope="col">Country</th><th scope="col" class="num">Distance</th><th scope="col" class="num">Flight Time</th><th scope="col" class="num">Local Time</th><th scope="col" class="num">Runway</th></tr></thead><tbody>${nearest.map((a) => `<tr data-iata="${esc(a.iata)}"><td>${button(a)}</td><td><span class="chip">${esc(a.iata)}</span></td><td>${esc(country(a))}</td><td class="num">${fmt.km(facts.get(a.iata).km)}</td><td class="num">${hoursTo(a)}</td><td class="num">${clock(a)}</td><td class="num">${fmt.m(facts.get(a.iata).runway)}</td></tr>`).join('')}</tbody></table>`;
  }

  function choose(a, move = false) {
    chosen = a; map.select(a.iata, { move }); drawSpot();
    root.querySelectorAll(':is(.near, [data-top]) [data-iata]').forEach((row) => row.classList.toggle('is-on', row.dataset.iata === a.iata));
  }
  ctx.relayout = () => { drawNear(); choose(chosen); };
  function reach() { map.setReach(aircraft.rangeKm, inReach); drawNear(); choose(chosen); }

  root.firstElementChild.addEventListener('click', (e) => {
    const view = e.target.closest('[data-view]'), row = e.target.closest(':is(.near, [data-top], [data-found]) [data-iata]');
    if (e.target.closest('[data-clear]')) { filters = {}; root.querySelectorAll('[data-filter]').forEach((s) => { s.value = ''; }); filter(); }
    if (view) { satellite = view.dataset.view === 'satellite'; drawView(); }
    if (row) { if (row.closest('[data-found]')) { $('#air-find').value = ''; look(); } choose(airport(row.dataset.iata), true); }
  });
  root.querySelectorAll('[data-filter]').forEach((s) => { s.onchange = () => { filters = { ...filters, [s.dataset.filter]: s.value }; filter(); }; });
  function look() {
    const words = plain($('#air-find').value).split(/\s+/).filter(Boolean), list = words.length ? world.airports.filter((a) => { const text = plain(`${a.iata} ${a.icao ?? ''} ${a.city} ${a.name} ${country(a)}`); return words.every((w) => text.includes(w)); }).sort((p, q) => (plain(q.iata) === words[0]) - (plain(p.iata) === words[0]) || flightsAt(q) - flightsAt(p)).slice(0, settings.ui.nearestAirports) : [];
    const ul = $('[data-found]'); ul.hidden = !words.length; ul.innerHTML = list.map((a) => `<li data-iata="${a.iata}"><button type="button"><span class="chip">${a.iata}</span>${esc(placeName(a))}<small>${esc(country(a))}</small></button></li>`).join('') || '<li class="empty">No airport found. Try a city, a name or a code.</li>';
  }
  $('#air-find').oninput = look; $('#air-find').onkeydown = (e) => { if (e.key === 'Enter') $('[data-found] button')?.click(); else if (e.key === 'Escape') { e.target.value = ''; look(); } };
  $('#reach').onchange = (e) => { chosenType = e.target.value; aircraft = types.find((t) => t.id === chosenType); reach(); };

  const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
  function tick() {
    const now = ctx.now();
    setText($('[data-spot-time]'), fmt.time(now, chosen.zone));
    setText($('[data-spot-day]'), `${fmt.day(now, chosen.zone)}, ${isDaylight(chosen, sun) ? 'Daylight' : 'Night'}`);
    root.querySelectorAll('[data-zone]').forEach((el) => setText(el, fmt.time(now, el.dataset.zone)));
  }
  function moveSun() { sun = sunAt(ctx.now(), astro); map.setSun(sun); tick(); }

  chosen = airport(focus) ?? home; drawView(); reach(); filter(); moveSun();
  const wake = focus ? requestAnimationFrame(() => requestAnimationFrame(() => choose(chosen, true))) : 0;
  const timers = [setInterval(tick, settings.ui.clockRefreshMs), setInterval(moveSun, settings.ui.daylightRefreshMs)];
  return () => { timers.forEach(clearInterval); cancelAnimationFrame(wake); clearTimeout(waiting); map.destroy(); };
}

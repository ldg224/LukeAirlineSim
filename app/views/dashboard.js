// The dashboard: live map, airport facts, nearest airports and cabin designs.
import { esc } from '../dom.js';
import { createMap } from '../map.js';
import { distanceKm, flightHours, isDaylight, sunAt } from '../../sim/geo.js';
import { planCabin } from '../../sim/cabin.js';

// Without a city, the airport's own name does, minus the word "Airport".
const placeName = (a) => a.city || a.name.replace(/ airport$/i, '');

export function showDashboard(root, ctx) {
  const { world, save, fmt, home, phone } = ctx;
  const { astronomy: astro, flying, settings, region } = world;
  const country = (a) => region.countries[a.country];
  const countLabel = (n, one, many) => `${fmt.whole(n)} ${n === 1 ? one : many}`;
  let aircraft = world.aircraft[0], chosen = home, sun = sunAt(ctx.now(), astro), matches = [], active = -1;

  // Facts about one airport for the chosen aircraft. null means nobody recorded it.
  const runwayOf = (a) => a.runways.reduce((most, r) => (r.lengthM > (most ?? 0) ? r.lengthM : most), null);
  const facts = new Map(world.airports.map((a) => [a.iata, { km: distanceKm(home, a, astro), runway: runwayOf(a) }]));
  const inReach = (a) => facts.get(a.iata).km <= aircraft.rangeKm;
  const canLand = (a) => { const { runway } = facts.get(a.iata); return runway === null ? null : runway >= aircraft.runwayM; };
  const estimated = (field) => (aircraft.estimate.includes(field) ? ' (estimate)' : '');
  const hoursTo = (a) => fmt.hours(flightHours(facts.get(a.iata).km, aircraft, flying));
  const unknown = '<span class="dim">Not recorded</span>';
  const landClass = (a) => ({ true: 'good', false: 'bad', null: 'dim' })[canLand(a)];

  const others = world.airports.filter((a) => a !== home);
  const usable = () => others.filter((a) => inReach(a) && canLand(a));
  const credit = world.credits.find((c) => c.what === 'Satellite map');

  root.innerHTML = `<div class="dash">
    <h1 class="dash-title">Dashboard</h1>
    <section class="dash-top" aria-label="Map and airport">
      <div class="map">
        <div class="map-host"></div>
        <div class="map-key"></div>
        ${credit ? `<p class="map-credit">Map: <a href="${esc(credit.url)}" target="_blank" rel="noopener">${esc(credit.who)}</a>, ${esc(credit.licence)}</p>` : ''}
      </div>
      <aside class="spot" aria-label="Airport">
        <div class="find">
          <label for="find-airport">Find an airport</label>
          <input id="find-airport" type="search" autocomplete="off" spellcheck="false" placeholder="City, airport or code" role="combobox" aria-expanded="false" aria-controls="find-list" aria-autocomplete="list">
          <ul id="find-list" role="listbox" aria-label="Matching airports" hidden></ul>
        </div>
        <div class="spot-facts" aria-live="polite"></div>
      </aside>
    </section>
    <div class="dash-below">
      <section class="near"><h2></h2><div class="near-list"></div></section>
      <section class="dash-designs"></section>
    </div></div>`;
  const $ = (selector) => root.querySelector(selector);
  const input = $('#find-airport'), list = $('#find-list');
  const map = createMap($('.map-host'), { settings, astro, airports: world.airports, home, onSelect: (a) => choose(a) });

  // ---- Map key ----
  function drawKey() {
    const reached = others.filter(inReach);
    const name = world.aircraft.length > 1
      ? `<label>Aircraft <select class="key-aircraft">${world.aircraft.map((a) => `<option value="${esc(a.id)}"${a === aircraft ? ' selected' : ''}>${esc(a.short)}</option>`).join('')}</select></label>`
      : `<b>${esc(aircraft.short)}</b>`;
    $('.map-key').innerHTML = `<p>${name} reach: ${fmt.km(aircraft.rangeKm)}${estimated('rangeKm')}</p>
      <p>${fmt.whole(reached.length)} of ${countLabel(others.length, 'other airport', 'other airports')} in reach, ${fmt.whole(usable().length)} with a long enough runway</p>`;
  }

  // ---- Airport panel ----
  function drawSpot() {
    const a = chosen, { km, runway } = facts.get(a.iata), isHome = a === home;
    const row = (name, value) => `<div><dt>${name}</dt><dd>${value}</dd></div>`;
    const title = placeName(a);
    const lines = [row('Local time', '<span class="spot-time"></span>')];
    if (!isHome) {
      lines.push(row(`From ${esc(placeName(home))}`, fmt.km(km)));
      lines.push(row('Flight time', inReach(a) ? `${hoursTo(a)}<small>Estimate</small>` : 'Too far for a nonstop flight'));
    }
    lines.push(row('Longest runway', runway === null ? unknown : fmt.m(runway)));
    lines.push(row('Height above sea', a.elevationM === null || a.elevationM === undefined ? unknown : fmt.m(a.elevationM)));
    const reach = isHome ? '' : `<li class="${inReach(a) ? 'good' : 'bad'}">${inReach(a) ? `In reach, with ${fmt.km(aircraft.rangeKm - km)} to spare` : `Out of reach by ${fmt.km(km - aircraft.rangeKm)}`}</li>`;
    const land = { true: 'Runway is long enough', false: `Runway is ${fmt.m(aircraft.runwayM - runway)} too short`, null: 'Runway length not recorded' }[canLand(a)];
    $('.spot-facts').innerHTML = `<p class="spot-kind">${isHome ? 'Your home airport' : esc(country(a))}</p>
      <h2>${esc(title)}</h2>
      <p class="spot-name">${title === a.name ? '' : esc(a.name)}</p>
      <p class="spot-codes">${esc(a.iata)}${a.icao ? ` / ${esc(a.icao)}` : ''}${isHome ? `, ${esc(country(a))}` : ''}</p>
      <dl>${lines.join('')}</dl>
      <div class="spot-fit"><h3>${esc(aircraft.name)}</h3><ul>${reach}<li class="${landClass(a)}">${land}</li></ul>
      <p>Needs ${fmt.m(aircraft.runwayM)} of runway${estimated('runwayM')}</p></div>`;
    tick();
  }

  function choose(a, move = false) {
    chosen = a;
    map.select(a.iata, { move });
    drawSpot();
    markRow();
  }

  // ---- Nearest airports ----
  function drawNearest() {
    const button = (a) => `<button type="button" class="pick" data-iata="${esc(a.iata)}">${esc(placeName(a))}</button>`;
    const clock = (a) => `<span data-zone="${esc(a.zone)}"></span>`;
    const runway = (a) => fmt.m(facts.get(a.iata).runway);
    const nearest = usable().sort((a, b) => facts.get(a.iata).km - facts.get(b.iata).km).slice(0, settings.ui.nearestAirports);
    const note = `<p class="note">In reach, with at least ${fmt.m(aircraft.runwayM)} of runway${estimated('runwayM')}. Airports with no recorded runway length are left out. Flight times are estimates.</p>`;
    $('.near h2').textContent = `Nearest airports the ${aircraft.short} can use`;
    if (!nearest.length) { $('.near-list').innerHTML = `<p>No airport in reach of ${esc(placeName(home))} has a long enough runway on record.</p>${note}`; return; }
    if (phone) {
      $('.near-list').innerHTML = `<ul class="near-phone">${nearest.map((a) => `<li data-iata="${esc(a.iata)}"><div>${button(a)}<b>${fmt.km(facts.get(a.iata).km)}</b></div>
        <p>${esc(a.iata)}, ${esc(country(a))}, ${clock(a)}</p><p>Flight ${hoursTo(a)}, runway ${runway(a)}</p></li>`).join('')}</ul>${note}`;
    } else {
      $('.near-list').innerHTML = `<table><thead><tr><th scope="col">Airport</th><th scope="col">Code</th><th scope="col">Country</th><th scope="col" class="num">Distance</th><th scope="col" class="num">Flight time</th><th scope="col" class="num">Local time</th><th scope="col" class="num">Longest runway</th></tr></thead>
        <tbody>${nearest.map((a) => `<tr data-iata="${esc(a.iata)}"><td>${button(a)}</td><td>${esc(a.iata)}</td><td>${esc(country(a))}</td><td class="num">${fmt.km(facts.get(a.iata).km)}</td><td class="num">${hoursTo(a)}</td><td class="num">${clock(a)}</td><td class="num">${runway(a)}</td></tr>`).join('')}</tbody></table>${note}`;
    }
    markRow();
  }
  function markRow() {
    root.querySelectorAll('.near [data-iata]:not(button)').forEach((row) => {
      const on = row.dataset.iata === chosen.iata;
      row.classList.toggle('on', on);
      row.querySelector('button').setAttribute('aria-pressed', on);
    });
  }

  // ---- Cabin designs, or a way in when there are none ----
  function design(item, link) {
    const plane = world.aircraft.find((a) => a.id === item.aircraft) ?? aircraft, plan = planCabin(item, plane, world.cabin);
    const name = link ? `<a href="${esc(link)}">${esc(item.name)}</a>` : esc(item.name);
    return `<li><div class="design-head"><h3>${name}</h3><span>${esc(plane.short)}</span></div><div class="design-plan">${ctx.cabinPlan({ ...item, aircraft: plane.id })}</div>
      <p><b>${fmt.whole(plan.seats)}</b> ${plan.seats === 1 ? 'seat' : 'seats'}<span><b>${fmt.money(plan.cost.total)}</b> to fit</span>${plan.problems.length ? '<strong class="bad">Needs fixing</strong>' : ''}</p></li>`;
  }
  function drawDesigns() {
    const costs = world.cabin.estimate.includes('prices') ? '<p class="note">Costs are estimates.</p>' : '';
    $('.dash-designs').innerHTML = save.cabins.length
      ? `<div class="dash-designs-head"><h2>Cabin designs</h2><a href="#cabins">All designs</a></div><ul>${save.cabins.map((c) => design(c, `#cabins/${encodeURIComponent(c.id)}`)).join('')}</ul>${costs}`
      : `<h2>Start here</h2><p>Design the cabin your passengers will sit in: classes, seats, legroom, food and Wi-Fi. Begin with one of these layouts and change anything.</p>
        <p><a class="design-go" href="#cabins">Design a cabin</a></p><ul>${world.cabin.starts.map((s) => design(s)).join('')}</ul>${costs}`;
  }

  // ---- Airport search ----
  const plain = (text) => String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const index = world.airports.map((a) => ({ a, codes: [plain(a.iata), plain(a.icao)], city: plain(a.city), all: plain(`${a.city} ${a.name} ${country(a)}`) }));
  function search(text) {
    const q = plain(text).trim();
    if (!q) return [];
    const rank = (x) => [x.codes.includes(q), x.city.startsWith(q), x.codes.some((c) => c.startsWith(q)), x.all.includes(q)].indexOf(true);
    return index.map((x) => ({ a: x.a, rank: rank(x) })).filter((x) => x.rank >= 0)
      .sort((x, y) => x.rank - y.rank || (facts.get(y.a.iata).runway ?? 0) - (facts.get(x.a.iata).runway ?? 0)).slice(0, settings.ui.searchResults).map((x) => x.a);
  }
  function drawMatches() {
    const open = Boolean(input.value.trim());
    list.hidden = !open;
    input.setAttribute('aria-expanded', open);
    list.innerHTML = matches.length
      ? matches.map((a, i) => `<li role="option" id="find-${i}" data-iata="${esc(a.iata)}" aria-selected="${i === active}"><b>${esc(placeName(a))}</b> <span>${esc(a.iata)}, ${esc(country(a))}</span></li>`).join('')
      : '<li class="none">No airport matches. Try a city or a code.</li>';
    if (active >= 0) { input.setAttribute('aria-activedescendant', `find-${active}`); list.children[active].scrollIntoView({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant');
  }
  const closeSearch = () => { input.value = ''; matches = []; active = -1; drawMatches(); };
  const pickMatch = (a) => { if (a) { closeSearch(); choose(a, true); } };
  input.addEventListener('input', () => { matches = search(input.value); active = matches.length ? 0 : -1; drawMatches(); });
  input.addEventListener('keydown', (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step && matches.length) { active = (active + step + matches.length) % matches.length; drawMatches(); e.preventDefault(); }
    else if (e.key === 'Enter') pickMatch(matches[active]);
    else if (e.key === 'Escape') closeSearch();
  });
  input.addEventListener('blur', () => { list.hidden = true; input.setAttribute('aria-expanded', false); });
  input.addEventListener('focus', () => { if (input.value) drawMatches(); });
  list.addEventListener('pointerdown', (e) => e.preventDefault());

  const airport = (iata) => world.airports.find((a) => a.iata === iata);
  $('.dash').addEventListener('click', (e) => {
    const row = e.target.closest('[data-iata]');
    if (row) { if (list.contains(row)) pickMatch(airport(row.dataset.iata)); else choose(airport(row.dataset.iata), true); }
  });
  $('.map-key').addEventListener('change', (e) => { aircraft = world.aircraft.find((a) => a.id === e.target.value) ?? aircraft; drawAircraft(); });

  // ---- Time ----
  const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
  function tick() {
    const now = ctx.now();
    setText($('.spot-time'), `${fmt.time(now, chosen.zone)}, ${fmt.day(now, chosen.zone)}, ${isDaylight(chosen, sun) ? 'daylight' : 'night'}`);
    root.querySelectorAll('[data-zone]').forEach((el) => setText(el, fmt.time(now, el.dataset.zone)));
  }
  function moveSun() { sun = sunAt(ctx.now(), astro); map.setSun(sun); tick(); }
  function drawAircraft() { map.setReach(aircraft.rangeKm, inReach); drawKey(); drawSpot(); drawNearest(); tick(); }

  drawAircraft();
  drawDesigns();
  moveSun();
  const timers = [setInterval(tick, settings.ui.clockRefreshMs), setInterval(moveSun, settings.ui.daylightRefreshMs)];
  return () => { timers.forEach(clearInterval); map.destroy(); };
}

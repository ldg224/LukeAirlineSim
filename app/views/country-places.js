// The states, regions and cities of a country. #countries/AU/regions, #countries/AU/cities, #countries/AU/region/02 and #countries/AU/city/<number>.
import { esc, icon, pageHead, placeName } from '../dom.js';
import { createLiveMap } from '../livemap.js';
import { citiesIn, regionName, regionsIn, serving } from '../../sim/places.js';

const none = '<span class="dim">-</span>', plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/\u0111/g, 'd').toLowerCase();
export const crumbs = (list) => `<nav class="land-crumbs" aria-label="Where this is"><a href="#countries">Countries</a>${list.map(([href, name]) => `${icon('chevron-right')}<a href="${href}">${esc(name)}</a>`).join('')}</nav>`;
export const landTabs = (land, open) => `${crumbs([])}<nav class="page-tabs" aria-label="${esc(land.name)}">${[['', 'Overview'], ['regions', 'States & Regions'], ['cities', 'Cities']].map(([key, name]) => `<a href="#countries/${land.code}${key && `/${key}`}" ${key === open ? 'aria-current="page"' : ''}>${esc(name)}</a>`).join('')}</nav>`;
const cityLink = (c) => `<a class="row-button" href="#countries/${c.country}/city/${c.id}">${esc(c.name)}</a>`;
const wide = (world) => ({ ...world, settings: { ...world.settings, liveMap: { ...world.settings.liveMap, ...world.airportPages.map } } });

const isNumber = ([, , , num]) => Boolean(num), isFixed = ([, , , , fixed]) => Boolean(fixed);
// A list that can be searched, put in order and shown a few rows at a time. columns: [key, name, show, is it a number, can't be sorted by]. side is the figure a phone shows.
function table(box, ctx, { rows, columns, words, sort, placeholder, empty, label, side }) {
  const { fmt, isPhone, world } = ctx, size = world.countryPages.rows, uid = `${label}-find`.replace(/\W+/g, '-').toLowerCase(); let find = '', most = size, order = { by: sort, down: isNumber(columns.find(([key]) => key === sort)) };
  box.innerHTML = `<div class="card-head port-tools"><div class="picker search">${icon('search')}<input type="search" id="${uid}" autocomplete="off" spellcheck="false" placeholder="${placeholder}" aria-label="${label}"></div><span class="choose port-sort"><select aria-label="Order">${columns.filter((c) => !isFixed(c)).map(([key, name]) => `<option value="${key}" ${key === sort ? 'selected' : ''}>${name}</option>`).join('')}</select>${icon('chevron-right')}</span></div><div data-rows></div>`;
  const list = box.querySelector('[data-rows]');
  function draw() {
    const way = order.down ? -1 : 1, name = columns[0][0], found = rows.filter((x) => plain(words(x)).includes(plain(find.trim()))).sort((a, b) => (typeof a[order.by] === 'number' ? a[order.by] - b[order.by] : String(a[order.by]).localeCompare(String(b[order.by]))) * way || String(a[name]).localeCompare(String(b[name]))), part = found.slice(0, most);
    list.innerHTML = !found.length ? `<p class="empty">${empty}</p>` : `${isPhone() ? `<ul class="near-phone land-rows">${part.map((x) => `<li><div>${columns[0][2](x)}<small>${side.under(x)}</small></div><div><b>${side.value(x)}</b><small>${side.name}</small></div></li>`).join('')}</ul>`
      : `<table class="ports"><thead><tr>${columns.map(([key, title, , num, fixed]) => `<th scope="col" class="${num ? 'num' : ''}" ${fixed ? '' : `aria-sort="${key === order.by ? (order.down ? 'descending' : 'ascending') : 'none'}"`}>${fixed ? title : `<button type="button" data-by="${key}">${title}${icon('chevron-right')}</button>`}</th>`).join('')}</tr></thead><tbody>${part.map((x) => `<tr>${columns.map(([, , show, num]) => `<td class="${num ? 'num' : ''}">${show(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`}${found.length > most ? `<p class="list-more"><button type="button" class="button" data-more>Show More</button><span class="dim">${fmt.whole(most)} of ${fmt.whole(found.length)}</span></p>` : ''}`;
  }
  const pick = (by) => { order = { by, down: order.by === by ? !order.down : isNumber(columns.find(([key]) => key === by)) }; draw(); };
  box.querySelector('input').addEventListener('input', (e) => { find = e.target.value; most = size; draw(); }); box.querySelector('select').addEventListener('change', (e) => { order = { by: null }; pick(e.target.value); });
  list.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.more !== undefined) { most += size; draw(); list.querySelector('[data-more]')?.focus({ preventScroll: true }); } else if (b.dataset.by) { pick(b.dataset.by); list.querySelector(`[data-by="${b.dataset.by}"]`).focus(); } });
  draw(); return draw;
}
const cityTable = (box, ctx, cities, withRegion) => {
  const { world, fmt } = ctx, rows = cities.map((c) => ({ ...c, area: regionName(world, c.region) ?? '' }));
  return table(box, ctx, { rows, sort: 'people', words: (x) => `${x.name} ${x.area}`, placeholder: withRegion ? 'City or State' : 'City', label: 'Find a City', empty: rows.length ? '<b>No City Found</b>Try another name.' : '<b>No Towns This Big</b>Only places of about 5,000 people or more are listed.', side: { value: (x) => fmt.whole(x.people), name: 'People', under: (x) => (withRegion ? esc(x.area) : esc(x.zone.split('/').at(-1).replaceAll('_', ' '))) },
    columns: [['name', 'City', cityLink], ...(withRegion ? [['area', 'State or Region', (x) => (x.area ? `<a href="#countries/${x.country}/region/${x.region.split('.')[1]}">${esc(x.area)}</a>` : none)]] : []), ['people', 'People', (x) => fmt.whole(x.people), true], ['zone', 'Local Time', (x) => fmt.time(ctx.now(), x.zone), false, true]] });
};

export function showCities(root, ctx, land) {
  const cities = citiesIn(ctx.world, { country: land.code });
  root.innerHTML = `<div class="page">${landTabs(land, 'cities')}${pageHead(`Cities in ${esc(land.name)}`, `${ctx.fmt.count(cities.length, 'town or city', 'towns and cities')}, leaving out suburbs and places under about 5,000 people.`)}<section class="card" data-cities></section>${credit}</div>`;
  ctx.relayout = cityTable(root.querySelector('[data-cities]'), ctx, cities, true);
}
export const credit = '<p class="hint">City names, positions and people from <a href="https://www.geonames.org" target="_blank" rel="noopener">GeoNames</a> (CC BY 4.0). Counts are from different years.</p>';

export function showRegions(root, ctx, land, busy) {
  const { world, fmt } = ctx, rows = regionsIn(world, land.code).map((r) => ({ ...r, ports: r.airports.length, flights: r.airports.reduce((n, a) => n + (busy.get(a.iata)?.flights ?? 0), 0) }));
  root.innerHTML = `<div class="page">${landTabs(land, 'regions')}${pageHead(`States and Regions of ${esc(land.name)}`, rows.length ? 'Choose one for its airports and cities.' : 'This one isn’t divided up.')}${rows.length ? `<section class="card" data-regions></section>${credit}` : ''}</div>`; if (!rows.length) return;
  const whole = (n) => (n ? fmt.whole(n) : none);
  ctx.relayout = table(root.querySelector('[data-regions]'), ctx, { rows, sort: 'flights', words: (x) => `${x.name} ${x.biggest?.name ?? ''}`, placeholder: 'State or Region', label: 'Find a State or Region', empty: '<b>None Found</b>Try another name.', side: { value: (x) => whole(x.flights), name: 'Flights a Week', under: (x) => fmt.count(x.ports, 'Airport', 'Airports') },
    columns: [['name', 'State or Region', (x) => `<a class="row-button" href="#countries/${land.code}/region/${x.code}">${esc(x.name)}</a>`], ['people', 'People in Its Cities', (x) => whole(x.people), true], ['cities', 'Cities', (x) => whole(x.cities), true], ['ports', 'Airports', (x) => whole(x.ports), true], ['flights', 'Flights a Week', (x) => whole(x.flights), true]] });
}

const airportRows = (fmt, list) => `<ul class="near-phone">${list.map(({ a, b, km }) => `<li><span class="chip">${a.iata}</span><div><a class="row-button" href="#airports/${a.iata}">${esc(placeName(a))}</a><small>${km === undefined ? '' : `${fmt.km(km)} away. `}${fmt.count(a.runways.length, 'Runway', 'Runways')}, longest ${fmt.whole(Math.max(...a.runways.map((r) => r.lengthM)))} m</small></div><div><b>${b ? fmt.whole(b.flights) : none}</b><small>${b ? 'Flights a Week' : 'No Flights'}</small></div></li>`).join('')}</ul>`;

export function showRegion(root, ctx, land, region, busy) {
  const { world, fmt } = ctx, cities = citiesIn(world, { region: region.key }), ports = region.airports.map((a) => ({ a, b: busy.get(a.iata) })).sort((p, q) => (q.b?.flights ?? 0) - (p.b?.flights ?? 0) || placeName(p.a).localeCompare(placeName(q.a))), fact = (name, value) => `<div><dt>${name}</dt><dd>${value}</dd></div>`; let most = world.airportPages.placesShown;
  root.innerHTML = `<div class="page">${crumbs([[`#countries/${land.code}`, land.name], [`#countries/${land.code}/regions`, 'States & Regions']])}<section class="card port-top"><header><div><div><h1>${esc(region.name)}</h1><p>${esc(land.name)}</p></div></div></header><dl class="port-facts">${fact('Airports', fmt.whole(ports.length))}${fact('Flights a Week', fmt.whole(ports.reduce((n, x) => n + (x.b?.flights ?? 0), 0)))}${fact('Cities', fmt.whole(cities.length))}${fact('People in Them', fmt.whole(region.people))}</dl></section>
    <div class="pair"><section class="card"><header class="card-head"><h2>Airports</h2></header><div data-ports></div></section><section class="card port-map"><header class="card-head"><h2>Map</h2></header><div class="live-map"></div></section></div><section class="card"><header class="card-head"><h2>Cities</h2></header><div data-cities></div></section>${credit}</div>`;
  const $ = (s) => root.querySelector(s), box = $('[data-ports]'), draw = () => { box.innerHTML = ports.length ? `${airportRows(fmt, ports.slice(0, most))}${ports.length > most ? `<p class="list-more"><button type="button" class="button" data-more>Show More</button><span class="dim">${fmt.whole(most)} of ${fmt.whole(ports.length)}</span></p>` : ''}` : '<p class="empty"><b>No Airport Here</b>People here use one in another state or region.</p>'; };
  box.addEventListener('click', (e) => { if (e.target.closest('[data-more]')) { most += world.airportPages.rows; draw(); } }); draw(); ctx.relayout = cityTable($('[data-cities]'), ctx, cities, false);
  const spots = ports.length ? ports.slice(0, world.airportPages.mapPlaces).map((x) => x.a) : cities.slice(0, 1).map((c) => ({ ...c, iata: c.name })); if (!spots.length) { $('.port-map').remove(); return; }
  const map = createLiveMap($('.live-map'), wide(world)); map.draw({ places: spots, routes: [], flying: [], label: `Map of ${region.name}` }); return () => map.destroy();
}

export function showCity(root, ctx, land, city, busy) {
  const { world, fmt } = ctx, near = serving(world, city), area = regionName(world, city.region), far = near[0].km > world.countryPages.servesKm, turn = (v, [plus, minus]) => `${fmt.one(Math.abs(v))}° ${v < 0 ? minus : plus}`, fact = (name, value, note = '') => `<div><dt>${name}</dt><dd>${value}</dd>${note ? `<p>${note}</p>` : ''}</div>`;
  root.innerHTML = `<div class="page">${crumbs([[`#countries/${land.code}`, land.name], ...(area ? [[`#countries/${land.code}/region/${city.region.split('.')[1]}`, area]] : []), [`#countries/${land.code}/cities`, 'Cities']])}<section class="card port-top"><header><div><div><h1>${esc(city.name)}</h1><p>${[area, land.name].filter(Boolean).map(esc).join(', ')}</p></div></div></header>
      <dl class="port-facts">${fact('People', fmt.whole(city.people))}${fact('Local Time', fmt.time(ctx.now(), city.zone), esc(city.zone.replaceAll('_', ' ')))}${fact('Position', turn(city.lat, ['N', 'S']), turn(city.lon, ['E', 'W']))}${fact('Closest Airport', near[0].airport.iata, `${fmt.km(near[0].km)} away`)}</dl></section>
    <div class="pair"><section class="card"><header class="card-head"><div><h2>Airports for This City</h2><p>${far ? `None within ${fmt.km(world.countryPages.servesKm)}, so this is the closest.` : `Within ${fmt.km(world.countryPages.servesKm)} in a straight line.`}</p></div></header>${airportRows(fmt, near.map(({ airport, km }) => ({ a: airport, b: busy.get(airport.iata), km })))}</section>
      <section class="card port-map"><header class="card-head"><h2>Map</h2></header><div class="live-map"></div></section></div>${credit}</div>`;
  const base = wide(world), map = createLiveMap(root.querySelector('.live-map'), { ...base, settings: { ...base.settings, liveMap: { ...base.settings.liveMap, ...world.countryPages.map } } });
  map.draw({ places: [{ ...city, iata: city.name }, ...near.map((x) => x.airport)], routes: [], flying: [], label: `Map of ${city.name} and its airports` }); return () => map.destroy();
}

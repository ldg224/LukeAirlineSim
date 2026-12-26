// One airline's page, in four parts: overview, routes, cabins and fleet. #airlines/<id>/<part> opens one, and #airlines/<id>/fleet/<aircraft> shows only that aircraft.
import { esc, icon, pill, placeName } from '../dom.js';
import { tail } from '../tail.js';
import { createLiveMap } from '../livemap.js';
import { drawPlan } from '../plan.js';
import { fleetOf, networkOf, saleOf, seatsIn, typeOf, weekNumber } from '../../sim/airlines.js';
import { allianceOf } from '../../sim/alliances.js';
import { DAY, localAt } from '../../sim/clock.js';
import { airportOf } from '../../sim/demand.js';
import { distanceKm } from '../../sim/geo.js';
import { cabinOf, planesOf } from '../../sim/rival-planes.js';
import { news } from '../../sim/story.js';
import { airlineWeek } from '../../sim/world.js';

const PARTS = [['', 'Overview'], ['routes', 'Routes'], ['cabins', 'Cabins'], ['fleet', 'Fleet']];
const plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function showAirline(root, ctx, x, part = '', only = '') {
  const { world, save, fmt, home } = ctx, rules = world.airlinePages, now = ctx.now(), day = localAt(now, home.zone).day, base = airportOf(world, x.home), week = airlineWeek(world, save, x.id, day), fleet = fleetOf(world, save, x.id, day), sale = saleOf(world, save, x.id, weekNumber(day)), city = (c) => esc(placeName(airportOf(world, c))), land = (c) => world.region.countries[airportOf(world, c).country], typeName = (t) => esc(typeOf(world, t).name);
  const mine = new Set(save.routes.map((r) => r.id)), bases = new Map(), found = networkOf(world, save, x.id, day); for (const r of found) for (const c of r.route.split('-')) bases.set(c, (bases.get(c) ?? 0) + 2 * r.flights);
  // Every route starts at whichever end the airline uses more.
  const net = found.map((r) => { const [a, b] = r.route.split('-'), [from, to] = bases.get(b) > bases.get(a) ? [b, a] : [a, b]; return { ...r, from, to, km: distanceKm(airportOf(world, a), airportOf(world, b), world.astronomy), own: mine.has(r.route) }; }), busy = [...bases].sort((a, b) => b[1] - a[1]), lands = new Set([...bases.keys()].map(land)), usual = Math.round(x.farePercent - 100);
  const view = PARTS.some(([key]) => key === part) ? part : '', fact = (name, value, note) => `<div><dt>${name}</dt><dd>${value}</dd><p>${note}</p></div>`;
  root.innerHTML = `<div class="page"><section class="card port-top"><header><div><span class="line-tail">${tail(x)}</span><div><p class="crumb"><a href="#airlines">${icon('arrow-left')}All Airlines</a></p><h1>${esc(x.name)}</h1><p>${esc(x.iata)}, ${esc(x.icao)}. ${world.airlines.kinds[x.kind].name}, from <a href="#airports/${base.iata}">${esc(placeName(base))}</a>, ${esc(land(x.home))}</p></div></div>${sale ? `<div class="port-now">${pill(`Sale, ${fmt.percent(sale / 100)} Off`, 'is-warn')}</div>` : ''}</header>
      <dl class="port-facts">${fact('Aircraft', fmt.whole(week.aircraft), fmt.count(fleet.length, 'Type', 'Types'))}${fact('Flies To', fmt.count(bases.size, 'Place', 'Places'), fmt.count(lands.size, 'Country', 'Countries'))}${fact('Flights a Week', fmt.whole(week.flights), 'Both Ways')}${fact('Passengers a Week', fmt.whole(week.passengers), `${fmt.percent(week.filled ?? 0)} of Seats Filled`)}</dl>
      <nav class="port-tabs" aria-label="About this airline">${PARTS.map(([key, name]) => `<a href="#airlines/${x.id}${key && `/${key}`}" ${key === view ? 'aria-current="page"' : ''}>${name}</a>`).join('')}</nav></section><div data-part></div></div>`;
  const box = root.querySelector('[data-part]'), $ = (s) => box.querySelector(s), nothing = (title, text) => `<p class="empty"><b>${title}</b>${text}</p>`;
  const mapIn = () => createLiveMap($('.live-map'), { ...world, settings: { ...world.settings, liveMap: { ...world.settings.liveMap, ...rules.map } } });
  function plot(map, routes, label) { const drawn = [...routes].sort((a, b) => b.flights - a.flights).slice(0, rules.mapRoutes).map((r) => [r.from, r.to].map((c) => airportOf(world, c))); map.draw({ places: [...new Set(drawn.length ? drawn.flat() : [base])], routes: drawn, flying: [], label }); }
  const choose = (id, label, options, chosen) => `<span class="choose"><select id="${id}" aria-label="${label}">${options.map(([key, name]) => `<option value="${esc(key)}" ${key === chosen ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select>${icon('chevron-right')}</span>`, search = (label) => `<div class="picker search">${icon('search')}<input type="search" id="line-find" autocomplete="off" spellcheck="false" placeholder="${label}" aria-label="${label}"></div>`;
  return { '': overview, routes, cabins, fleet: planes }[view]();

  function overview() {
    const bar = (v) => `<span class="port-share"><i style="--v:${v}"></i></span>`, ally = allianceOf(world, x.id), yours = save.alliance?.own?.members.includes(x.id), names = (ids) => { const list = ids.slice(0, rules.newsRoutes).map((id) => `<a href="#market-overview/${id}">${id.split('-').map(city).join(' to ')}</a>`); return `${list.join(', ')}${ids.length > list.length ? ` and ${fmt.whole(ids.length - list.length)} more` : ''}`; };
    const said = { opened: (n) => `Started flying ${names(n.routes)}.`, closed: (n) => `Stopped flying ${names(n.routes)}.`, sale: (n) => `Took ${fmt.percent(n.percentOff / 100)} off every fare for a week.` }, lately = news(world, save, now).flatMap((w) => w.items.filter((n) => n.airline === x.id).map((n) => ({ ...n, monday: w.monday }))).slice(0, rules.newsItems);
    box.innerHTML = `<div class="pair"><section class="card port-map"><header class="card-head"><div><h2>Where It Flies</h2>${net.length > rules.mapRoutes ? `<p>Its ${fmt.whole(rules.mapRoutes)} Busiest Routes</p>` : ''}</div></header><div class="live-map"></div></section>
        <section class="card"><header class="card-head"><h2>What It Is Like</h2></header><ul class="port-partners">${[['Liked by Passengers', x.quality / 100, `${fmt.whole(x.quality)} of 100`], ['On Time', x.onTimePercent / 100, fmt.percent(x.onTimePercent / 100)]].map(([name, v, text]) => `<li><span>${name}</span>${bar(v)}<b>${text}</b></li>`).join('')}<li class="line-fare"><span>Fares</span><b>${usual ? `${fmt.percent(Math.abs(usual) / 100)} ${usual > 0 ? 'Above' : 'Below'} Usual` : 'The Usual Fare'}</b></li><li class="line-fare"><span>Alliance</span><b>${yours ? `<a href="#alliances">${esc(save.alliance.own.name)}</a>` : ally ? `<a href="#alliances/${ally.id}">${esc(ally.name)}</a>` : 'None'}</b></li></ul>
        <header class="card-head"><h2>Busiest Airports</h2></header><ul class="port-partners">${busy.slice(0, rules.ranked / 2).map(([c, n]) => `<li><a href="#airports/${c}">${city(c)}</a>${bar(n / busy[0][1])}<b>${fmt.whole(n)}</b></li>`).join('')}</ul></section></div>
      <section class="card"><header class="card-head"><div><h2>What It Has Been Doing</h2><p>Since You Started Your Airline</p></div></header>${lately.length ? `<ul class="line-news">${lately.map((n) => `<li><small>${fmt.shortDay(n.monday * DAY, 'UTC')}</small><p>${said[n.kind](n)}</p></li>`).join('')}</ul>` : nothing('Nothing New', 'New routes, dropped routes and sales are listed here.')}</section>`;
    const map = mapIn(); plot(map, net, `Map of where ${x.name} flies`); return () => map.destroy();
  }

  function routes() {
    let find = '', at = '', sort = 'own', picked = null, most = rules.rows; const sorts = { own: (a, b) => b.own - a.own || b.flights - a.flights, flights: (a, b) => b.flights - a.flights, long: (a, b) => b.km - a.km, name: (a, b) => `${city(a.from)}${city(a.to)}`.localeCompare(`${city(b.from)}${city(b.to)}`) };
    box.innerHTML = `<div class="pair line-routes"><section class="card"><header class="card-head port-tools">${search('City or Airport Code')}${choose('line-at', 'Airport', [['', 'Every Airport'], ...busy.map(([c, n]) => [c, `${placeName(airportOf(world, c))}, ${fmt.whole(n)}`])], at)}${choose('line-sort', 'Order', [['own', 'Your Routes First'], ['flights', 'Most Flights'], ['long', 'Longest'], ['name', 'A to Z']], sort)}</header><div data-list></div></section>
      <section class="card port-map"><header class="card-head"><div data-about></div></header><div class="live-map"></div></section></div>`;
    const map = mapIn();
    function draw() {
      const list = net.filter((r) => (!at || r.from === at || r.to === at) && plain(`${placeName(airportOf(world, r.from))} ${placeName(airportOf(world, r.to))} ${r.route} ${land(r.from)} ${land(r.to)}`).includes(plain(find.trim()))).sort((a, b) => sorts[sort](a, b) || b.flights - a.flights); if (!list.includes(picked)) picked = null;
      $('[data-list]').innerHTML = list.length ? `<ul class="near-phone port-based line-list">${list.slice(0, most).map((r) => `<li class="${r.own ? 'is-own' : ''}"><div><button type="button" class="row-button" data-route="${r.route}" aria-pressed="${r === picked}">${city(r.from)} to ${city(r.to)}</button><small>${typeName(r.type)}${r.own ? ', You Fly This Too' : ''}</small></div><div><b>${fmt.whole(2 * r.flights)}</b><small>Flights a Week</small></div></li>`).join('')}</ul>${list.length > most ? `<p class="port-more"><button type="button" class="button" data-more>Show More</button><span class="dim">${fmt.whole(most)} of ${fmt.whole(list.length)}</span></p>` : ''}` : nothing('No Route Found', 'Try a city, a code or a country.');
      $('[data-about]').innerHTML = picked ? `<h2>${[picked.from, picked.to].map((c) => `<a href="#airports/${c}">${city(c)}</a>`).join(' to ')}</h2><p>${fmt.km(Math.round(picked.km))}. ${fmt.whole(picked.flights)} flights a week each way, ${fmt.whole(picked.seats)} seats on each.</p><p class="line-links"><a href="#market-overview/${picked.from}-${picked.to}">Who Else Flies It</a><button type="button" class="text-button" data-all>Show All Routes</button></p>` : `<h2>${at ? `From ${city(at)}` : 'All Its Routes'}</h2><p>${fmt.count(list.length, 'route', 'routes')}${list.length > rules.mapRoutes ? `, the ${fmt.whole(rules.mapRoutes)} busiest on the map` : ''}. Pick one to see it alone.</p>`;
      plot(map, picked ? [picked] : list, picked ? `Map of ${placeName(airportOf(world, picked.from))} to ${placeName(airportOf(world, picked.to))}` : `Map of ${fmt.count(list.length, 'route', 'routes')}`);
    }
    $('#line-find').oninput = (e) => { find = e.target.value; most = rules.rows; draw(); }; $('#line-at').onchange = (e) => { at = e.target.value; most = rules.rows; draw(); }; $('#line-sort').onchange = (e) => { sort = e.target.value; draw(); };
    box.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.route) { const id = b.dataset.route; picked = picked?.route === id ? null : net.find((r) => r.route === id); draw(); $(`[data-route="${id}"]`)?.focus(); } else if ('more' in b.dataset) { most += rules.rows; draw(); } else if ('all' in b.dataset) { picked = null; draw(); } };
    draw(); return () => map.destroy();
  }

  function cabins() {
    const cat = world.cabin, name = (id) => cat.classes.find((c) => c.id === id).name;
    function draw() {
      box.innerHTML = `<div class="line-cabins">${fleet.map(({ type, aircraft }) => {
        const c = cabinOf(world, x, type), seats = seatsIn(world, x, typeOf(world, type)), head = `<header class="card-head"><div><h2>${typeName(type)}</h2><p>${fmt.count(seats, 'Seat', 'Seats')}${c && c.plan.seats !== seats ? `, ${fmt.whole(c.plan.seats)} in This Drawing` : ''}</p></div><a href="#airlines/${x.id}/fleet/${type}">See ${fmt.whole(aircraft)} Aircraft${''}</a></header>`;
        if (!c) return `<section class="card">${head}${nothing('No Seat Plan Yet', 'There is no drawing of this aircraft\'s cabin.')}</section>`;
        return `<section class="card">${head}<div class="line-plan" data-type="${type}">${drawPlan(c.plan, c.design, c.body, cat, world.settings.drawing, { upright: ctx.isPhone(), label: `Seat plan of the ${typeOf(world, type).name}, ${c.plan.seats} seats` })}</div><ul class="line-classes">${c.design.cabins.map((one, i) => { const seat = cat.seats.find((s) => s.id === one.seat); return `<li style="--c:var(--class-${esc(one.class)})"><b>${esc(name(one.class))}</b><span>${fmt.count(c.plan.cabins[i].seats, 'Seat', 'Seats')}, ${esc(one.layout)}</span><small>${esc([seat.maker, seat.name].filter(Boolean).join(' '))}, ${fmt.whole(Math.round(one.pitchM * cat.cmPerM))} cm Between Rows</small></li>`; }).join('')}</ul></section>`;
      }).join('')}</div>`;
    }
    ctx.relayout = draw; draw(); return () => {};
  }

  function planes() {
    const list = planesOf(world, save, x.id, now), types = fleet.map((f) => f.type); let find = '', kind = types.includes(only) ? only : '', sort = 'reg', most = rules.planes; const sorts = { reg: (a, b) => a.registration.localeCompare(b.registration), old: (a, b) => a.builtAt - b.builtAt, young: (a, b) => b.builtAt - a.builtAt };
    const when = (ms, iata) => fmt.time(ms, airportOf(world, iata).zone), port = (c) => `<a href="#airports/${c}">${city(c)}</a>`, where = (p) => (p.flight ? `<b>Flying ${port(p.flight.from)} to ${port(p.flight.to)}</b><small>${esc(p.flight.number)}, Lands ${when(p.flight.landsAt, p.flight.to)}</small>` : `<b>At ${port(p.at)}</b><small>${p.next?.from === p.at ? `${esc(p.next.number)} to ${city(p.next.to)} Leaves ${when(p.next.leavesAt, p.at)}` : 'Waiting for Its Next Flight'}</small>`);
    box.innerHTML = `<section class="card"><header class="card-head port-tools">${search('Registration, City or Code')}${choose('line-kind', 'Aircraft', [['', 'Every Aircraft'], ...fleet.map((f) => [f.type, `${typeOf(world, f.type).name}, ${fmt.whole(f.aircraft)}`])], kind)}${choose('line-sort', 'Order', [['reg', 'Registration'], ['old', 'Oldest First'], ['young', 'Newest First']], sort)}</header><div data-list></div></section>`;
    function draw() {
      const shown = list.filter((p) => (!kind || p.type === kind) && plain(`${p.registration} ${typeOf(world, p.type).name} ${[p.at, p.flight?.from, p.flight?.to].filter(Boolean).map((c) => `${c} ${placeName(airportOf(world, c))}`).join(' ')}`).includes(plain(find.trim()))).sort(sorts[sort]);
      $('[data-list]').innerHTML = !shown.length ? nothing('No Aircraft Found', 'Try a registration or a city.') : `<ul class="line-planes">${shown.slice(0, most).map((p) => `<li><div><b>${esc(p.registration)}</b><small><a href="#manufacturers/${p.type}">${typeName(p.type)}</a></small></div><div class="line-where">${where(p)}</div><div class="line-age"><b>${new Date(p.builtAt).getUTCFullYear()}</b><small>Built, ${fmt.whole(p.hours)} Hours Flown</small></div></li>`).join('')}</ul>${shown.length > most ? `<p class="port-more"><button type="button" class="button" data-more>Show More</button><span class="dim">${fmt.whole(most)} of ${fmt.whole(shown.length)}</span></p>` : ''}`;
    }
    $('#line-find').oninput = (e) => { find = e.target.value; most = rules.planes; draw(); }; $('#line-kind').onchange = (e) => { kind = e.target.value; most = rules.planes; draw(); }; $('#line-sort').onchange = (e) => { sort = e.target.value; draw(); };
    box.onclick = (e) => { if (e.target.closest('[data-more]')) { most += rules.planes; draw(); } }; draw(); return () => {};
  }
}

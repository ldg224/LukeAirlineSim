// The airline's own network on a map: thicker grey lines have more flights a week, and only aircraft in the air are teal.
import { esc, icon, pageHead, placeName, spaced } from '../dom.js';
import { createMap } from '../map.js';
import { pageTabs } from '../page-tabs.js';
import { planeShape } from '../plane-shape.js';
import { airportOf } from '../../sim/demand.js';
import { homeZone, marketOf } from '../../sim/live.js';
import { networkOf } from '../../sim/network.js';
import { routeResults } from '../../sim/routes.js';
import { flyingNow } from '../../sim/summary.js';
import { shareFlown } from '../../sim/sky.js';
import { typeOf } from '../../sim/fleet.js';

export const styles = ['network.tokens', 'network', 'flight-map.tokens', 'flight-map'], needs = ['flight-map'];

export function show(root, ctx) {
  const { world, save, fmt, home } = ctx, { settings, flightMap: rules } = world, net = networkOf(save), city = (iata) => esc(placeName(airportOf(world, iata)));
  const count = [fmt.count(net.airports.length, 'airport', 'airports'), fmt.count(net.routes.length, 'route', 'routes'), fmt.count(net.flights, 'flight a week', 'flights a week')].join(', ');
  root.innerHTML = `<div class="page">${pageHead('Routes', net.routes.length ? `${count}.` : 'The routes you fly will be drawn here.')}${pageTabs(ctx)}
    <div class="net-map"><section class="card map-card"><div class="map"><div class="map-host"></div></div><p class="net-key"><span class="is-few">Few Flights</span><span class="is-many">Many Flights</span><span class="is-air">In the Air Now. Choose One to See How Far It Has Come</span></p>${save.sisters.others.some((s) => Object.keys(s.routes).length) ? '<p class="net-others"><label class="tick"><input type="checkbox" data-others><span>Show Your Other Airlines</span></label></p>' : ''}</section>
      <section class="card net-places" aria-label="Airports"></section></div></div>`;
  const $ = (s) => root.querySelector(s), side = $('.net-places');
  // The home base is always on the map, even before its first route.
  const codes = [...new Set([home.iata, ...net.airports.map((a) => a.iata)])], others = save.sisters.others.flatMap((s) => Object.entries(s.routes).map(([id, x]) => ({ ends: id.split('-'), flights: x.flights }))), every = [...new Set([...codes, ...others.flatMap((x) => x.ends)])], most = Math.max(1, ...net.routes.map((r) => r.flights));
  const map = createMap($('.map-host'), { settings, astro: world.astronomy, airports: every.map((c) => airportOf(world, c)), home, onSelect: (a) => choose(a.iata), planeSize: { ...rules, ...rules.size, ...settings.network.mapPlane }, onPlane: (id) => { followed = id === followed ? null : id; draw(); inAir(); } });
  // followed is the flight whose line is drawn: solid as far as it has come, hollow from there.
  let chosen = null, followed = null, showOthers = false;
  const shapeOf = (aircraft) => planeShape(world, typeOf(world, save.fleet.find((a) => a.id === aircraft)));
  const flyingHere = () => flyingNow(save, ctx.now()).filter((f) => codes.includes(f.from) && codes.includes(f.to));
  const places = () => { const now = showOthers ? every : codes; map.setShown((a) => now.includes(a.iata)); map.showAirports(); map.fit(now, settings.network.mapMarginPx); }; places();
  const tick = root.querySelector('[data-others]'); if (tick) tick.onchange = () => { showOthers = tick.checked; places(); draw(); };

  function draw() {
    const line = flyingHere().find((f) => f.id === followed);
    map.setRoutes(net.routes.filter(({ route }) => !line || !(route.ends.includes(line.from) && route.ends.includes(line.to))).map(({ route, flights }) => ({ from: route.ends[0], to: route.ends[1], v: flights / most, look: !chosen ? '' : route.ends.includes(chosen) ? 'chosen' : 'dim' })).concat(showOthers ? others.map(({ ends, flights }) => ({ from: ends[0], to: ends[1], v: Math.min(1, flights / most), look: 'dim' })) : []));
    if (!net.routes.length) { side.innerHTML = '<p class="empty net-first"><b>No Routes Yet</b>Open one under Routes, plan its flights, and it will be drawn here.</p>'; return; }
    const now = ctx.now(), here = net.airports.find((a) => a.iata === chosen);
    side.innerHTML = here
      ? `<header class="card-head"><div><p class="crumb"><button type="button" class="text-button" data-all>${icon('arrow-left')}All Airports</button></p><h2><a href="#airports/${here.iata}">${city(here.iata)}</a></h2><p>${here.iata === home.iata ? 'Your home base. ' : ''}${fmt.count(here.routes.length, 'route', 'routes')}, ${fmt.count(here.flights, 'flight a week', 'flights a week')}, both ways.</p></div></header>
        <ul class="net-side-list">${here.routes.map(({ route, to, flights }) => { const done = routeResults(save, route.id, now, settings.ui.lookBackDays, homeZone(world, save)); return `<li><a href="#routes/${route.ends.join('-')}"><span class="chip">${to}</span><span><b>${city(to)}</b><small>${fmt.km(marketOf(world, here.iata, to).km)}, ${done.load === null ? 'none landed yet' : `${fmt.percent(done.load)} full lately`}</small></span><span><b>${fmt.whole(flights)}</b><small>a Week</small></span></a></li>`; }).join('')}</ul>`
      : `<header class="card-head"><div><h2>Airports</h2><p>Busiest first. Choose one to see its routes.</p></div></header>
        <ul class="net-side-list">${net.airports.map((a) => `<li><button type="button" data-airport="${a.iata}"><span class="chip">${a.iata}</span><span><b>${city(a.iata)}</b><small>${fmt.count(a.routes.length, 'Route', 'Routes')}</small></span><span><b>${fmt.whole(a.flights)}</b><small>a Week</small></span></button></li>`).join('')}</ul>`;
  }
  const inAir = () => {
    const now = ctx.now(), list = flyingHere(), line = list.find((f) => f.id === followed); if (followed && !line) { followed = null; draw(); }
    map.setTrack(line ? { id: line.id, from: line.from, to: line.to, share: () => shareFlown(line, ctx.now()), ...rules.track } : null);
    map.setFlying(list.map((f) => ({ id: f.id, from: f.from, to: f.to, share: () => shareFlown(f, ctx.now()), lasts: f.landsAt - f.leavesAt, shape: shapeOf(f.aircraft), tag: spaced(`${save.airline.iata}${f.number}`) })));
  };
  function choose(iata, back) { chosen = net.airports.some((a) => a.iata === iata) ? iata : null; map.select(iata ?? home.iata, { move: Boolean(iata) }); draw(); if (back) (side.querySelector(`[data-airport="${back}"]`) ?? side.querySelector('button'))?.focus({ preventScroll: true }); }
  side.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.airport) choose(b.dataset.airport, b.dataset.airport); else choose(null, chosen); };
  draw(); inAir(); const timer = setInterval(inAir, settings.ui.dashboardRefreshMs);
  return () => { clearInterval(timer); map.destroy(); };
}

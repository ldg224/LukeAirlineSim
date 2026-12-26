// The airline's own network on a map: thicker lines have more flights a week, and orange is in the air now.
import { esc, icon, pageHead, placeName } from '../dom.js';
import { createMap } from '../map.js';
import { airportOf } from '../../sim/demand.js';
import { homeZone, marketOf } from '../../sim/live.js';
import { networkOf } from '../../sim/network.js';
import { routeResults } from '../../sim/routes.js';
import { flyingNow } from '../../sim/summary.js';

export const styles = ['network.tokens', 'network'];

export function show(root, ctx) {
  const { world, save, fmt, home } = ctx, { settings } = world, net = networkOf(save), city = (iata) => esc(placeName(airportOf(world, iata)));
  const count = [fmt.count(net.airports.length, 'airport', 'airports'), fmt.count(net.routes.length, 'route', 'routes'), fmt.count(net.flights, 'flight a week', 'flights a week')].join(', ');
  root.innerHTML = `<div class="page">${pageHead('Route Map', net.routes.length ? `${count}.` : 'The routes you fly will be drawn here.')}
    <div class="net-map"><section class="card map-card"><div class="map"><div class="map-host"></div></div><p class="net-key"><span class="is-few">Few Flights</span><span class="is-many">Many Flights</span><span class="is-air">In the Air Now</span></p></section>
      <section class="card net-places" aria-label="Airports"></section></div></div>`;
  const $ = (s) => root.querySelector(s), side = $('.net-places');
  // The home base is always on the map, even before its first route.
  const codes = [...new Set([home.iata, ...net.airports.map((a) => a.iata)])], most = Math.max(1, ...net.routes.map((r) => r.flights));
  const map = createMap($('.map-host'), { settings, outline: world.outline, astro: world.astronomy, airports: codes.map((c) => airportOf(world, c)), home, onSelect: (a) => choose(a.iata) });
  let chosen = null;
  map.showAirports(); map.fit(codes, settings.network.mapMarginPx);

  function draw() {
    map.setRoutes(net.routes.map(({ route, flights }) => ({ from: route.ends[0], to: route.ends[1], v: flights / most, cls: !chosen ? '' : route.ends.includes(chosen) ? 'is-chosen' : 'is-dim' })));
    if (!net.routes.length) { side.innerHTML = '<p class="empty net-first"><b>No Routes Yet</b>Open one under Routes, plan its flights, and it will be drawn here.</p>'; return; }
    const now = ctx.now(), here = net.airports.find((a) => a.iata === chosen);
    side.innerHTML = here
      ? `<header class="card-head"><div><p class="crumb"><button type="button" class="text-button" data-all>${icon('arrow-left')}All Airports</button></p><h2>${city(here.iata)}</h2><p>${here.iata === home.iata ? 'Your home base. ' : ''}${fmt.count(here.routes.length, 'route', 'routes')}, ${fmt.count(here.flights, 'flight a week', 'flights a week')}, both ways.</p></div></header>
        <ul class="net-side-list">${here.routes.map(({ route, to, flights }) => { const done = routeResults(save, route.id, now, settings.ui.lookBackDays, homeZone(world, save)); return `<li><a href="#routes/${route.ends.join('-')}"><span class="chip">${to}</span><span><b>${city(to)}</b><small>${fmt.km(marketOf(world, here.iata, to).km)}, ${done.load === null ? 'none landed yet' : `${fmt.percent(done.load)} full lately`}</small></span><span><b>${fmt.whole(flights)}</b><small>a Week</small></span></a></li>`; }).join('')}</ul>`
      : `<header class="card-head"><div><h2>Airports</h2><p>Busiest first. Choose one to see its routes.</p></div></header>
        <ul class="net-side-list">${net.airports.map((a) => `<li><button type="button" data-airport="${a.iata}"><span class="chip">${a.iata}</span><span><b>${city(a.iata)}</b><small>${fmt.count(a.routes.length, 'Route', 'Routes')}</small></span><span><b>${fmt.whole(a.flights)}</b><small>a Week</small></span></button></li>`).join('')}</ul>`;
  }
  const inAir = () => { const now = ctx.now(); map.setFlying(flyingNow(save, now).filter((f) => codes.includes(f.from) && codes.includes(f.to)).map((f) => ({ from: f.from, to: f.to, share: (now - f.leavesAt) / (f.landsAt - f.leavesAt) }))); };
  function choose(iata, back) { chosen = net.airports.some((a) => a.iata === iata) ? iata : null; map.select(iata ?? home.iata, { move: Boolean(iata) }); draw(); if (back) (side.querySelector(`[data-airport="${back}"]`) ?? side.querySelector('button'))?.focus({ preventScroll: true }); }
  side.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.airport) choose(b.dataset.airport, b.dataset.airport); else choose(null, chosen); };
  draw(); inAir(); const timer = setInterval(inAir, settings.ui.dashboardRefreshMs);
  return () => { clearInterval(timer); map.destroy(); };
}

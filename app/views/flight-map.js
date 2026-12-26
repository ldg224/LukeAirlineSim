// Every airline's aircraft in the air right now. Choose one to see where it is going and how far it has come.
import { esc, icon, pill, placeName, pageHead } from '../dom.js';
import { named } from '../tail.js';
import { createMap } from '../map.js';
import { airlineOf, airlinesIn, typeOf } from '../../sim/airlines.js';
import { airportOf } from '../../sim/demand.js';
import { distanceKm } from '../../sim/geo.js';
import { MINUTE } from '../../sim/clock.js';
import { planesOf } from '../../sim/rival-planes.js';
import { inTheAir, shareFlown } from '../../sim/sky.js';

export const styles = ['network.tokens', 'network', 'flight-map.tokens', 'flight-map'];
export const needs = ['flight-map'];
// Whose clocks the times are on. It lasts while the game is open.
let utc = false;
const plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function show(root, ctx) {
  const { world, save, fmt, home } = ctx, { settings, flightMap: rules } = world, city = (iata) => esc(placeName(airportOf(world, iata))), flown = (f) => (f.airline ? airlineOf(world, f.airline) : save.airline);
  let list = [], find = '', own = false, chosen = null, following = false, hide = false, most = rules.rows;
  root.innerHTML = `<div class="page">${pageHead('Flight Map', '<span data-count></span>')}
    <div class="sky"><section class="card map-card"><div class="sky-tools"><div class="picker search">${icon('search')}<input type="search" id="sky-find" autocomplete="off" spellcheck="false" placeholder="Flight, Airline, Airport or Aircraft" aria-label="Find flights in the air"></div><label class="tick"><input type="checkbox" data-own><span>Only Your Aircraft</span></label><label class="tick" data-hiding hidden><input type="checkbox" data-hide><span>Hide the Rest</span></label></div>
      <div class="map"><div class="map-host"></div></div><p class="net-key sky-key"><span class="is-air">Your Aircraft</span><span class="is-others">Other Airlines</span></p></section>
      <section class="card sky-side" aria-label="Flights"></section></div></div>`;
  const $ = (s) => root.querySelector(s), side = $('.sky-side');
  const map = createMap($('.map-host'), { settings, outline: world.outline, astro: world.astronomy, airports: world.airports, home, onSelect: (a) => { find = a.iata; $('#sky-find').value = placeName(a); choose(null); }, onPlane: (id) => choose(id), planeSize: rules.size });
  const shapeOf = (type) => { return rules.shapes[rules.fourEngines.includes(type) ? 'four' : rules.rearEngines.includes(type) ? 'rear' : typeOf(world, type).body]; };
  map.showAirports();
  // Which aircraft is flying each of the other airlines' flights. Worked out only when somebody looks, and again each time the list is.
  let regs = new Map();
  const regsOf = (id) => { if (!regs.has(id)) regs.set(id, new Map(planesOf(world, save, id, ctx.now()).filter((p) => p.flight).map((p) => [p.flight.number, p.registration]))); return regs.get(id); };
  const regOf = (f) => (f.airline ? regsOf(f.airline).get(f.number) : f.registration) ?? '';
  const words = (f) => { const x = flown(f), ends = [f.from, f.to].map((c) => airportOf(world, c)); return plain(`${f.number} ${x.name} ${x.iata} ${x.icao} ${ends.map((a) => `${a.iata} ${placeName(a)} ${a.name}`).join(' ')} ${typeOf(world, f.type).name} ${regOf(f)}`); };
  // Every word typed has to be somewhere in the flight's number, airline, airports or aircraft.
  const fits = (f) => (!own || !f.airline) && plain(find).split(/\s+/).filter(Boolean).every((w) => words(f).includes(w));
  let shown = new Set();
  const flight = () => list.find((f) => f.id === chosen);

  function look() { list = inTheAir(world, save, ctx.now()); regs = new Map(); if (chosen && !flight()) { chosen = null; following = false; } sift(); }
  function sift() { shown = new Set(list.filter(fits).map((f) => f.id)); draw(); }
  function move() {
    const now = ctx.now(), f = flight();
    map.setTrack(f ? { from: f.from, to: f.to, share: shareFlown(f, now), cls: f.airline ? 'is-other' : '', ...rules.track } : null);
    map.setFlying(list.filter((x) => x.id === chosen || ((!own || !x.airline) && (!hide || !find.trim() || shown.has(x.id)))).reverse().sort((p, q) => (p.id === chosen) - (q.id === chosen)).map((x) => ({ id: x.id, from: x.from, to: x.to, share: shareFlown(x, now), shape: shapeOf(x.type), big: !x.airline || x.id === chosen ? rules.size.standOut : 1, cls: `${x.airline ? 'is-other' : ''} ${x.id === chosen ? 'is-chosen' : shown.has(x.id) && !chosen ? '' : 'is-dim'}` })));
    if (!f) return;
    const share = shareFlown(f, now), km = distanceKm(airportOf(world, f.from), airportOf(world, f.to), world.astronomy);
    if (following) map.follow({ from: f.from, to: f.to, share });
    side.querySelector('.sky-bar i').style.setProperty('--v', share); side.querySelector('[data-flown]').textContent = `${fmt.km(km * share)} Flown`; side.querySelector('[data-left]').textContent = `${fmt.km(km * (1 - share))}, ${fmt.lasts(f.landsAt - now)} to Go`;
  }
  function draw() {
    const f = flight(), now = ctx.now(), all = list.filter((x) => shown.has(x.id));
    $('[data-count]').textContent = `${fmt.count(list.length, 'aircraft', 'aircraft')} in the air, from ${fmt.count(new Set(list.map((x) => x.airline)).size, 'airline', 'airlines')}.`;
    if (f) {
      const zone = (iata) => (utc ? 'UTC' : airportOf(world, iata).zone), time = (ms, iata) => `<b>${fmt.time(ms, zone(iata))}</b><small>${fmt.day(ms, zone(iata))}</small>`, reg = regOf(f), late = f.lateMinutes >= world.flying.lateAfterMinutes, end = (iata) => `<a href="#airports/${iata}"><b>${iata}</b><span>${city(iata)}</span></a>`;
      side.innerHTML = `<header class="card-head"><div><p class="crumb"><button type="button" class="text-button" data-all>${icon('arrow-left')}All Flights</button></p><h2>${esc(f.number)}</h2><p>${named(flown(f))}</p></div>${late ? pill(`${fmt.lasts(f.lateMinutes * MINUTE)} Late`, 'is-warn', 'clock') : pill('On Time', 'is-good', 'check')}</header>
        <div class="sky-body"><div class="sky-ends">${end(f.from)}${icon('arrow-right')}${end(f.to)}</div><div class="sky-bar"><i></i></div><p class="sky-far"><span data-flown></span><span data-left></span></p>
        <dl class="tiles"><div><dt>Left</dt><dd>${time(f.leavesAt, f.from)}</dd></div><div><dt>Lands</dt><dd>${time(f.landsAt, f.to)}</dd></div><div><dt>Aircraft</dt><dd><a href="#manufacturers/${f.type}">${esc(typeOf(world, f.type).name)}</a>${reg ? `<small><a href="${f.airline ? `#airlines/${f.airline}/fleet/${f.type}` : `#aircraft/${save.fleet.find((a) => a.registration === reg)?.id}`}">${esc(reg)}</a></small>` : ''}</dd></div><div><dt>${f.seats ? 'Seats' : 'On Board'}</dt><dd><b>${f.seats ? fmt.whole(f.seats) : f.freight ? 'Freight' : 'Nobody'}</b>${f.seats || f.freight ? '' : '<small>Flying empty to where it is needed</small>'}</dd></div></dl>
        <div class="segment sky-clock" role="group" aria-label="Times shown"><button type="button" data-utc="" aria-pressed="${!utc}">Local Times</button><button type="button" data-utc="1" aria-pressed="${utc}">UTC</button></div>
        <p class="sky-do"><button type="button" class="button" data-follow aria-pressed="${following}">${icon('locate-fixed')}${following ? 'Stop Following' : 'Follow'}</button>${f.airline ? '' : `<a class="button" href="#operating-flights/${encodeURIComponent(f.id)}">Open Flight</a>`}</p></div>`;
    } else {
      const heading = find.trim() || own ? fmt.count(all.length, 'Flight', 'Flights') : 'Next to Land';
      side.innerHTML = `<header class="card-head"><div><h2>${heading}</h2><p>${all.length ? 'Choose one here or on the map.' : ''}</p></div></header>${all.length ? `<ul class="net-side-list sky-list">${all.slice(0, most).map((x) => `<li><button type="button" data-flight="${esc(x.id)}"><span><b>${esc(x.number)}</b><small>${named(flown(x))}</small></span><span><b>${x.from} to ${x.to}</b><small>Lands in ${fmt.lasts(x.landsAt - now)}</small></span></button></li>`).join('')}</ul>${all.length > most ? '<p class="sky-more"><button type="button" class="button" data-more>Show More</button></p>' : ''}`
        : `<p class="empty">${own && !find.trim() ? '<b>None of Yours Are in the Air</b>They will show here in orange once they take off.' : '<b>No Flight Found</b>Nothing in the air matches. Try an airline, a city or a flight number.'}</p>`}`;
    }
    move();
  }
  function choose(id) { $('[data-hiding]').hidden = !find.trim(); const back = chosen; chosen = id; following = false; if (id === null) sift(); else draw(); (id === null ? side.querySelector(`[data-flight="${CSS.escape(back ?? '')}"]`) : side.querySelector('[data-all]'))?.focus({ preventScroll: true }); if (id !== null) { const f = flight(); map.follow({ from: f.from, to: f.to, share: shareFlown(f, ctx.now()) }); } }
  $('#sky-find').addEventListener('input', (e) => { find = e.target.value; chosen = null; following = false; most = rules.rows; $('[data-hiding]').hidden = !find.trim(); sift(); });
  $('[data-hide]').addEventListener('change', (e) => { hide = e.target.checked; move(); });
  $('[data-own]').addEventListener('change', (e) => { own = e.target.checked; chosen = null; following = false; sift(); });
  side.onclick = (e) => {
    const d = e.target.closest('button')?.dataset; if (!d) return;
    if (d.flight) choose(d.flight); else if (d.all !== undefined) choose(null); else if (d.more !== undefined) { most += rules.rows; draw(); }
    else if (d.utc !== undefined) { utc = Boolean(d.utc); draw(); side.querySelector(`[data-utc="${d.utc}"]`).focus(); }
    else if (d.follow !== undefined) { following = !following; draw(); side.querySelector('[data-follow]').focus(); }
  };
  look(); const timers = [setInterval(move, rules.moveMs), setInterval(look, rules.lookMs)];
  return () => { timers.forEach(clearInterval); map.destroy(); };
}

// Flight Map: the map is the page, with its tools floating on it. Every airline's aircraft in the air right now. Choose one to see where it is going and how far it has come.
import { esc, flightNumber, icon, pill, placeName } from '../dom.js';
import { named } from '../tail.js';
import { createMap, placeKeeper, readPlace } from '../map.js';
import { airlineOf, airlinesIn, typeOf } from '../../sim/airlines.js';
import { airportOf } from '../../sim/demand.js';
import { distanceKm } from '../../sim/geo.js';
import { MINUTE } from '../../sim/clock.js';
import { planesOf } from '../../sim/rival-planes.js';
import { inTheAir, shareFlown } from '../../sim/sky.js';

export const styles = ['network.tokens', 'network', 'map-page.tokens', 'map-page', 'flight-map.tokens', 'flight-map'];
export const needs = ['flight-map', 'airport-pages'];
// Whose clocks the times are on. It lasts while the game is open.
let utc = false;
const plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function show(root, ctx, focus = null, at = '') {
  const { world, save, fmt, home, isPhone } = ctx, { settings, flightMap: rules } = world, city = (iata) => esc(placeName(airportOf(world, iata))), flown = (f) => (f.airline ? airlineOf(world, f.airline) : save.airline);
  const from = readPlace(at); let list = [], find = '', own = false, chosen = focus && focus !== '-' ? decodeURIComponent(focus) : null, following = false, hide = false, most = rules.rows, waiting = 0;
  root.innerHTML = `<div class="map-page sky"><h1 class="only-read">Flight Map</h1><div class="map"><div class="map-host"></div></div>
    <div class="map-over"><div class="map-tools"><div class="map-row"><div class="picker search">${icon('search')}<input type="search" id="sky-find" autocomplete="off" spellcheck="false" placeholder="Flight, Airline, Airport or Aircraft" aria-label="Find flights in the air"></div></div>
        <div class="map-row"><span class="map-note" data-count></span><label class="map-note tick"><input type="checkbox" data-own><span>Only Your Aircraft</span></label><label class="map-note tick" data-hiding hidden><input type="checkbox" data-hide><span>Hide the Rest</span></label></div></div>
      <div class="map-foot"><details class="card map-fold sky-fold"><summary data-heading></summary><div data-list></div></details><p class="card net-key sky-key"><span class="is-air">Your Aircraft</span><span class="is-others">Other Airlines</span></p></div></div>
    <section class="card map-panel" aria-label="Flight" hidden></section></div>`;
  const $ = (s) => root.querySelector(s), panel = $('.map-panel'), fold = $('.sky-fold');
  // The list lies over the left of the map and the panel over the right. On a phone either one lies over the bottom.
  let foot = 0; const covered = () => (isPhone() ? { right: 0, bottom: panel.hidden ? (foot = $('.map-foot').offsetHeight || foot) : panel.offsetHeight } : { ...(fold.open ? { left: fold.offsetLeft + fold.offsetWidth, top: fold.offsetTop } : {}), right: panel.hidden ? 0 : panel.parentElement.clientWidth - panel.offsetLeft, bottom: 0 });
  const keep = placeKeeper('flight-map', from), keepAddress = () => keep(map, chosen);
  const map = createMap($('.map-host'), { settings, outline: world.outline, astro: world.astronomy, airports: world.airports, home, onSelect: (a) => { $('#sky-find').value = placeName(a); search(a.iata); }, onHome: () => {}, onPlane: (id) => choose(id), planeSize: rules.size, covered, over: () => root.querySelectorAll('.map-foot > *, .map-row > *, .map-panel'), whole: true, from, onView: () => { waiting ||= setTimeout(() => { waiting = 0; keepAddress(); }, world.airportPages.topWaitMs); } });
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
    panel.querySelector('.sky-bar i').style.setProperty('--v', share); panel.querySelector('[data-flown]').textContent = `${fmt.km(km * share)} Flown`; panel.querySelector('[data-left]').textContent = `${fmt.km(km * (1 - share))}, ${fmt.lasts(f.landsAt - now)} to Go`;
  }
  // Draws a box again without losing the keyboard's place in it.
  function redo(box, html) { const all = () => [...box.querySelectorAll('a, button')], was = all().indexOf(document.activeElement), id = document.activeElement?.dataset.flight; box.innerHTML = html; if (was >= 0) (box.querySelector(`[data-flight="${CSS.escape(id ?? '')}"]`) ?? all()[was])?.focus({ preventScroll: true }); }
  // Yours come first in list, so the map draws them on top. Here the soonest to land does.
  function draw() {
    const f = flight(), now = ctx.now(), all = list.filter((x) => shown.has(x.id)).sort((p, q) => p.landsAt - q.landsAt);
    $('[data-count]').textContent = `${fmt.count(list.length, 'Aircraft', 'Aircraft')}, ${fmt.count(new Set(list.map((x) => x.airline)).size, 'Airline', 'Airlines')}`;
    panel.hidden = !f;
    if (f) {
      const zone = (iata) => (utc ? 'UTC' : airportOf(world, iata).zone), time = (ms, iata) => `<b>${fmt.time(ms, zone(iata))}</b><small>${fmt.day(ms, zone(iata))}</small>`, reg = regOf(f), late = f.lateMinutes >= world.flying.lateAfterMinutes, end = (iata) => `<a href="#airports/${iata}"><b>${iata}</b><span>${city(iata)}</span></a>`;
      redo(panel, `<header class="card-head"><div><h2>${flightNumber(f.number)}</h2><p>${named(flown(f))}</p></div>${late ? pill(`${fmt.lasts(f.lateMinutes * MINUTE)} Late`, 'is-bad', 'clock') : pill('On Time', 'is-good', 'check')}<button type="button" class="shut" data-close aria-label="Close ${flightNumber(f.number)}">${icon('x')}</button></header>
        <div class="sky-body"><div class="sky-ends">${end(f.from)}${icon('arrow-right')}${end(f.to)}</div><div class="sky-bar"><i></i></div><p class="sky-far"><span data-flown></span><span data-left></span></p>
        <dl class="tiles"><div><dt>Left</dt><dd>${time(f.leavesAt, f.from)}</dd></div><div><dt>Lands</dt><dd>${time(f.landsAt, f.to)}</dd></div><div><dt>Aircraft</dt><dd><a href="#manufacturers/${f.type}">${esc(typeOf(world, f.type).name).replace(/\S+/g, '<span>$&</span>')}</a>${reg ? `<small><a href="${f.airline ? `#airlines/${f.airline}/fleet/${f.type}` : `#aircraft/${save.fleet.find((a) => a.registration === reg)?.id}`}">${esc(reg)}</a></small>` : ''}</dd></div><div><dt>${f.seats ? 'Seats' : 'On Board'}</dt><dd><b>${f.seats ? fmt.whole(f.seats) : f.freight ? 'Freight' : 'Nobody'}</b>${f.seats || f.freight ? '' : '<small>Flying empty to where it is needed</small>'}</dd></div></dl>
        <div class="segment sky-clock" role="group" aria-label="Times shown"><button type="button" data-utc="" aria-pressed="${!utc}">Local Times</button><button type="button" data-utc="1" aria-pressed="${utc}">UTC</button></div>
        <p class="sky-do"><button type="button" class="button" data-follow aria-pressed="${following}">${icon('locate-fixed')}${following ? 'Stop Following' : 'Follow'}</button>${f.airline ? '' : `<a class="button" href="#operating-flights/${encodeURIComponent(f.id)}">Open Flight</a>`}</p></div>`);
    }
    $('[data-heading]').textContent = find.trim() || own ? fmt.count(all.length, 'Flight', 'Flights') : 'Next to Land';
    redo($('[data-list]'), `${all.length ? `<ul class="net-side-list sky-list">${all.slice(0, most).map((x) => `<li><button type="button" data-flight="${esc(x.id)}" ${x.id === chosen ? 'aria-current="true"' : ''}><span><b>${flightNumber(x.number)}</b><small>${named(flown(x))}</small></span><span><b>${x.from} to ${x.to}</b><small>Lands in ${fmt.lasts(x.landsAt - now)}</small></span></button></li>`).join('')}</ul>${all.length > most ? '<p class="list-more"><button type="button" class="button" data-more>Show More</button></p>' : ''}`
        : `<p class="empty">${own && !find.trim() ? '<b>None of Yours Are in the Air</b>They will show here in teal once they take off.' : '<b>No Flight Found</b>Nothing in the air matches. Try an airline, a city or a flight number.'}</p>`}`);
    move();
  }
  // Choosing a flight opens its panel, and choosing none closes it.
  function choose(id) { chosen = id; following = false; draw(); const f = flight(); if (f) map.follow({ from: f.from, to: f.to, share: shareFlown(f, ctx.now()) }); keepAddress(); }
  const close = () => { const id = chosen; choose(null); ((fold.open && fold.querySelector(`[data-flight="${CSS.escape(id)}"]`)) || $('.map-svg')).focus({ preventScroll: true }); };
  // Looking for something opens the list of what was found, and clearing it closes the list again if that is what opened it.
  let opened = false;
  function search(text) { find = text; chosen = null; following = false; most = rules.rows; const on = Boolean(find.trim()); $('[data-hiding]').hidden = !on; if (on && !fold.open) { fold.open = true; opened = true; } else if (!on && opened) { fold.open = false; opened = false; } sift(); keepAddress(); }
  $('#sky-find').addEventListener('input', (e) => search(e.target.value));
  $('[data-hide]').addEventListener('change', (e) => { hide = e.target.checked; move(); });
  $('[data-own]').addEventListener('change', (e) => { own = e.target.checked; chosen = null; following = false; sift(); keepAddress(); });
  root.firstElementChild.addEventListener('click', (e) => {
    const d = e.target.closest('button')?.dataset; if (!d) return;
    if (d.flight) choose(d.flight); else if (d.close !== undefined) close(); else if (d.more !== undefined) { most += rules.rows; draw(); }
    else if (d.utc !== undefined) { utc = Boolean(d.utc); draw(); }
    else if (d.follow !== undefined) { following = !following; draw(); }
  });
  // Escape closes the flight first, then the list.
  root.firstElementChild.addEventListener('keydown', (e) => { if (e.key !== 'Escape' || (e.target.type === 'search' && e.target.value)) return; if (chosen) close(); else if (fold.open) { fold.open = false; fold.firstElementChild.focus(); } });
  fold.ontoggle = () => map.refresh();
  look(); const timers = [setInterval(move, rules.moveMs), setInterval(look, rules.lookMs)];
  const f = !from && flight(), wake = f ? requestAnimationFrame(() => requestAnimationFrame(() => choose(f.id))) : 0;
  return () => { timers.forEach(clearInterval); clearTimeout(waiting); cancelAnimationFrame(wake); map.destroy(); };
}

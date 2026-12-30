// Flight Map: the map is the page, with its tools floating on it. Every airline's aircraft in the air right now, moving, each in its airline's colour. Airlines can be switched off one by one. Choose an aircraft to see where it is going and how far it has come.
import { shownAs } from '../contract.js';
import { esc, flightNumber, icon, pill, placeName, spaced } from '../dom.js';
import { browser } from '../browser.js';
import { logoOf, named } from '../tail.js';
import { createMap, placeKeeper, readPlace } from '../map.js';
import { pictureOfPlane, pictureOfTheirs, pictureOfType } from '../aircraft-picture.js';
import { planeShape } from '../plane-shape.js';
import { airlineOf, typeOf } from '../../sim/airlines.js';
import { airportOf } from '../../sim/demand.js';
import { distanceKm } from '../../sim/geo.js';
import { airlinesNow } from '../../sim/living.js';
import { MINUTE } from '../../sim/clock.js';
import { planesOf } from '../../sim/rival-planes.js';
import { heightNow, inTheAir, shareFlown } from '../../sim/sky.js';

export const styles = ['network.tokens', 'network', 'plane.tokens', 'plane', 'aircraft-picture', 'map-page.tokens', 'map-page', 'flight-map.tokens', 'flight-map'];
export const needs = ['flight-map', 'airport-pages', 'planes'];
// Whose clocks the times are on, and whether the ground is a photo. They last while the game is open. Which airlines are switched off is kept in the browser.
let utc = false, satellite = false;
const YOU = 'you', plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function show(root, ctx, focus = null, at = '') {
  const { world, save, fmt, home, isPhone } = ctx, { settings, flightMap: rules } = world, city = (iata) => esc(placeName(airportOf(world, iata))), flown = (f) => (f.airline ? airlineOf(world, f.airline) : save.airline), seenAs = (f) => shownAs(world, save, f, flown(f)), lineOf = (f) => f.airline ?? YOU;
  const from = readPlace(at), every = () => [YOU, ...airlinesNow(world, save)]; let list = [], find = '', chosen = focus && focus !== '-' ? decodeURIComponent(focus) : null, following = false, hide = false, most = rules.rows, waiting = 0, lit = { all: true, except: new Set() };
  // Which airlines show: all of them except some, or none except some. An airline that joins later goes by the same rule, so only yours stays only yours.
  try { const kept = JSON.parse(browser.read(rules.keptAs)); if (kept) lit = { all: Boolean(kept.all), except: new Set(kept.except) }; } catch { /* everything starts switched on */ }
  const isLit = (id) => lit.all !== lit.except.has(id), allLit = () => every().every(isLit);
  root.innerHTML = `<div class="map-page sky"><h1 class="only-read">Flight Map</h1><div class="map"><div class="map-host"></div></div>
    <div class="map-over"><div class="map-tools"><div class="map-row"><div class="picker search">${icon('search')}<input type="search" id="sky-find" autocomplete="off" spellcheck="false" placeholder="Flight, Airline, Airport or Aircraft" aria-label="Find flights in the air"></div><button type="button" class="button" data-lines aria-expanded="false" aria-controls="sky-lines">Airlines</button></div>
        <div class="map-row"><button type="button" class="map-note sky-yours" data-yours></button><div class="segment" role="group" aria-label="Map style"><button type="button" data-view="map">Map</button><button type="button" data-view="satellite">Satellite</button></div><label class="map-note tick" data-hiding hidden><input type="checkbox" data-hide><span>Hide the Rest</span></label></div>
        <section class="card map-drop sky-lines" id="sky-lines" aria-label="Airlines" hidden><div class="segment" role="group" aria-label="Airlines shown"><button type="button" data-all>All</button><button type="button" data-none>None</button><button type="button" data-only="${YOU}">Only Yours</button></div><ul></ul></section></div>
      <div class="map-foot"><details class="card map-fold sky-fold"><summary><span data-heading></span><small data-count></small></summary><div data-list></div></details></div><p class="map-credit"></p></div>
    <section class="card map-panel" aria-label="Flight" hidden></section></div>`;
  const $ = (s) => root.querySelector(s), panel = $('.map-panel'), fold = $('.sky-fold'), lines = $('#sky-lines');
  // The lists lie over the left of the map and the panel over the right. On a phone any of them lies over the bottom.
  let foot = 0; const listed = () => (lines.hidden ? (fold.open ? fold : null) : lines);
  const covered = () => { if (isPhone()) return { right: 0, bottom: panel.hidden ? (foot = $('.map-foot').offsetHeight || foot) : panel.offsetHeight }; const over = listed(); return { ...(over ? { left: over.offsetLeft + over.offsetWidth, top: over.offsetTop } : {}), right: panel.hidden ? 0 : panel.parentElement.clientWidth - panel.offsetLeft, bottom: 0 }; };
  const keep = placeKeeper('flight-map', from), keepAddress = () => keep(map, chosen);
  const map = createMap($('.map-host'), { settings, astro: world.astronomy, airports: world.airports, home, onSelect: (a) => { $('#sky-find').value = placeName(a); search(a.iata); }, onHome: () => stay(false), onHand: () => stay(false), onPlane: (id) => choose(id), planeSize: { ...rules, ...rules.size }, covered, floats: () => root.querySelectorAll('.map-foot > *, .map-row > *, .map-drop, .map-panel'), whole: true, from, fewDots: () => true, creditAt: () => $('.map-credit'), onView: () => { clearTimeout(waiting); waiting = setTimeout(keepAddress, world.airportPages.topWaitMs); } });
  map.showAirports();
  // Which aircraft is flying each of the other airlines' flights. Worked out only when somebody looks, and again each time the list is.
  let regs = new Map();
  const regsOf = (id) => { if (!regs.has(id)) regs.set(id, new Map(planesOf(world, save, id, ctx.now()).filter((p) => p.flight).map((p) => [p.flight.number, p]))); return regs.get(id); };
  const regOf = (f) => f.registration ?? regsOf(f.airline).get(f.number)?.registration ?? '';
  // The other airline's aircraft, wearing the paint it has got to.
  const picOfTheirs = (f) => pictureOfTheirs(world, flown(f), regsOf(f.airline).get(f.number) ?? { type: f.type }, 'sky-pic', { small: false });
  const words = (f) => { const x = flown(f), { airline, number } = seenAs(f), ends = [f.from, f.to].map((c) => airportOf(world, c)); return plain(`${f.number} ${f.number.slice(2)} ${number} ${number.slice(2)} ${airline.name} ${x.name} ${x.iata} ${x.icao} ${ends.map((a) => `${a.iata} ${placeName(a)} ${a.name}`).join(' ')} ${typeOf(world, f.type).name} ${regOf(f)}`); };
  // Every word typed has to start a word of the flight's number, airline, airports or aircraft, so T7 never finds JT 719. Digits may come after letters, so 320 finds an A320.
  const starts = (text, w) => { for (let i = text.indexOf(w); i >= 0; i = text.indexOf(w, i + 1)) if (!i || /[^a-z\d]/.test(text[i - 1]) || (/\d/.test(w[0]) && /[a-z]/.test(text[i - 1]))) return true; return false; };
  const isOn = (f) => isLit(lineOf(f)), asked = () => plain(find).split(/\s+/).filter(Boolean), fits = (f) => isOn(f) && asked().every((w) => starts(words(f), w));
  let shown = new Set();
  const flight = () => list.find((f) => f.id === chosen);

  function look() { list = inTheAir(world, save, ctx.now()); regs = new Map(); const f = flight(); if (chosen && !(f && isOn(f))) { chosen = null; following = false; } sift(); }
  function sift() { shown = new Set(list.filter(fits).map((f) => f.id)); draw(); }
  // The map moves them by itself from here. The later in the list, the further on top: yours, and then the chosen one.
  function send() {
    const f = flight(), now = () => ctx.now(), rank = (x) => (x.id === chosen ? 2 : x.airline ? (shown.has(x.id) ? 0 : -1) : 1), yours = list.filter((x) => !x.airline).length <= rules.trailsUpTo;
    map.setTrack(f ? { id: f.id, from: f.from, to: f.to, share: () => shareFlown(f, now()), colour: f.airline ? flown(f).colour : null, ...rules.track } : null);
    map.setFlying(list.filter((x) => isOn(x) && (!hide || !find.trim() || shown.has(x.id))).sort((p, q) => rank(p) - rank(q)).map((x) => ({ id: x.id, from: x.from, to: x.to, share: () => shareFlown(x, now()), lasts: x.landsAt - x.leavesAt, shape: planeShape(world, x.type), colour: x.airline ? flown(x).colour : null, big: !x.airline || x.id === chosen, trail: !x.airline && yours, dim: x.id !== chosen && !shown.has(x.id), tag: spaced(seenAs(x).number), logo: logoOf(seenAs(x).airline), more: [seenAs(x).airline.name, `${x.from} to ${x.to}`, typeOf(world, x.type).name] })));
  }
  const landing = (f, now, before, after = '') => (f.landsAt - now < MINUTE ? 'Landing Now' : `${before}${fmt.lasts(f.landsAt - now)}${after}`);
  // What changes by the second in a flight's panel.
  function tell() {
    const f = flight(); if (!f) return; const now = ctx.now(), share = shareFlown(f, now), km = distanceKm(airportOf(world, f.from), airportOf(world, f.to), world.astronomy), { feet, kmh, way } = heightNow(world, f, now), say = (name, text) => { panel.querySelector(`[data-${name}]`).textContent = text; }, turn = map.headingOf(f.id);
    panel.querySelector('.sky-bar').style.setProperty('--v', share); say('flown', `${fmt.km(km * share)} Flown`); say('left', landing(f, now, `${fmt.km(km * (1 - share))}, `, ' to Go'));
    say('feet', `${fmt.whole(feet)} ft`); say('way', way > 0 ? 'Climbing' : way < 0 ? 'Coming Down' : 'Level'); say('kmh', `${fmt.whole(Math.round(kmh))} km/h`); say('heading', turn === null ? '' : `${String(Math.round(turn) % 360).padStart(2 + 1, '0')}°`);
  }
  // Draws a box again without losing the keyboard's place in it.
  function redo(box, html) { const all = () => [...box.querySelectorAll('a, button, input')], was = all().indexOf(document.activeElement), id = document.activeElement?.dataset.flight; box.innerHTML = html; if (was >= 0) (box.querySelector(`[data-flight="${CSS.escape(id ?? '')}"]`) ?? all()[was])?.focus({ preventScroll: true }); }

  // The airlines to switch on and off: yours, and then whoever has the most in the air. Each has an aircraft in the colour it is drawn in.
  function drawLines() {
    if (lines.hidden) return; const flying = new Map(); for (const f of list) flying.set(lineOf(f), (flying.get(lineOf(f)) ?? 0) + 1); const count = (id) => flying.get(id) ?? 0, of = (id) => (id === YOU ? save.airline : airlineOf(world, id)), { path, half } = planeShape(world, rules.keyType);
    const ids = every(), rows = [YOU, ...ids.slice(1).sort((a, b) => count(b) - count(a) || of(a).name.localeCompare(of(b).name))], top = lines.scrollTop;
    redo(lines.querySelector('ul'), rows.map((id) => { const x = of(id); return `<li><label class="tick"><input type="checkbox" data-line="${esc(id)}" ${isLit(id) ? 'checked' : ''}>${named(x)}</label><button type="button" class="text-button" data-only="${esc(id)}" aria-label="Show only ${esc(x.name)}">Only</button><span class="sky-many ${id === YOU ? 'is-you' : ''}" style="--c:${esc(x.colour)}">${count(id) ? fmt.whole(count(id)) : '<span class="dim">0</span>'}<svg viewBox="${[-half, -half, 2 * half, 2 * half].join(' ')}" aria-hidden="true"><path d="${path}"/></svg></span></li>`; }).join('')); lines.scrollTop = top;
    const on = ids.filter(isLit), press = (s, yes) => lines.querySelector(`.segment ${s}`).setAttribute('aria-pressed', String(yes)); press('[data-all]', on.length === ids.length); press('[data-none]', !on.length); press('[data-only]', on.length === 1 && on[0] === YOU);
  }
  function switchTo(all, except = []) { lit = { all, except: new Set(except) }; browser.write(rules.keptAs, all && !lit.except.size ? null : JSON.stringify({ all, except: [...lit.except] })); const f = flight(); if (f && !isOn(f)) { chosen = null; following = false; } sift(); keepAddress(); }
  function openLines(open) { lines.hidden = !open; $('[data-lines]').setAttribute('aria-expanded', String(open)); drawLines(); map.refresh(); }

  // The soonest to land comes first.
  function draw() {
    const f = flight(), now = ctx.now(), all = list.filter((x) => shown.has(x.id)).sort((p, q) => p.landsAt - q.landsAt), on = list.filter(isOn), mine = on.filter((x) => !x.airline).length;
    $('[data-count]').textContent = `${on.length === list.length ? fmt.whole(list.length) : `${fmt.whole(on.length)} of ${fmt.whole(list.length)}`} in the Air`; $('[data-yours]').textContent = mine ? `Find Yours: ${fmt.whole(mine)}` : 'None of Yours Flying'; $('[data-yours]').hidden = !isLit(YOU); $('[data-yours]').disabled = !mine; $('[data-lines]').classList.toggle('is-on', !allLit());
    const opened = panel.hidden && f; panel.hidden = !f;
    if (f) {
      const zone = (iata) => (utc ? 'UTC' : airportOf(world, iata).zone), time = (ms, iata) => `<b>${fmt.time(ms, zone(iata))}</b><small>${fmt.day(ms, zone(iata))}</small>`, reg = regOf(f), late = f.lateMinutes >= world.flying.lateAfterMinutes, plane = f.airline ? null : save.fleet.find((a) => a.registration === reg), guess = '<abbr title="Estimate">est.</abbr>', tile = (name, body) => `<div><dt>${name}</dt><dd>${body}</dd></div>`;
      const { path, half } = planeShape(world, f.type), end = (iata, word, ms) => `<div><a href="#airports/${iata}"><b>${iata}</b><span>${city(iata)}</span></a><p><small>${word}</small>${time(ms, iata)}</p></div>`;
      redo(panel, `<header class="card-head"><div><h2>${flightNumber(seenAs(f).number)}</h2><p>${named(seenAs(f).airline)}${seenAs(f).by ? `<small>${seenAs(f).by}</small>` : ''}</p></div>${late ? pill(`${fmt.lasts(f.lateMinutes * MINUTE)} Late`, 'is-bad', 'clock') : pill('On Time', 'is-good', 'check')}<button type="button" class="shut" data-close aria-label="Close ${flightNumber(seenAs(f).number)}">${icon('x')}</button></header>
        <div class="sky-body">${plane ? pictureOfPlane(world, save, plane, 'sky-pic', { small: false }) : f.airline ? picOfTheirs(f) : pictureOfType(world, f.type, 'sky-pic', { small: false, freighter: Boolean(f.freight) })}
        <div class="sky-ends">${end(f.from, 'Left', f.leavesAt)}${icon('arrow-right')}${end(f.to, 'Lands', f.landsAt)}</div><div class="sky-way"><div class="sky-bar ${f.airline ? 'is-theirs' : ''}" style="--c:${esc(flown(f).colour)}"><i></i><svg viewBox="${[-half, -half, 2 * half, 2 * half].join(' ')}" aria-hidden="true"><path d="${path}"/></svg></div><p class="sky-far"><span data-flown></span><span data-left></span></p></div>
        <dl class="tiles">${tile('Height', `<b><span data-feet></span>${guess}</b><small data-way></small>`)}${tile('Speed', `<b><span data-kmh></span>${guess}</b><small>Heading <span data-heading></span></small>`)}${tile('Aircraft', `<a href="#manufacturers/${f.type}">${esc(typeOf(world, f.type).name).replace(/\S+/g, '<span>$&</span>')}</a>${reg ? `<small><a href="${f.airline ? `#airlines/${f.airline}/fleet/${f.type}` : `#aircraft/${plane?.id}`}">${esc(reg)}</a></small>` : ''}`)}${tile(f.seats ? 'Seats' : 'On Board', `<b>${f.seats ? fmt.whole(f.seats) : f.freight ? 'Freight' : f.contract ? 'Passengers' : 'Nobody'}</b>${f.contract ? '' : f.seats || f.freight ? '' : '<small>Flying empty to where it is needed</small>'}`)}</dl>
        <div class="segment sky-clock" role="group" aria-label="Times shown"><button type="button" data-utc="" aria-pressed="${!utc}">Local Times</button><button type="button" data-utc="1" aria-pressed="${utc}">UTC</button></div>
        <p class="sky-do"><button type="button" class="button" data-follow aria-pressed="${following}">${icon('locate-fixed')}${following ? 'Stop Following' : 'Follow'}</button>${f.airline ? '' : `<a class="button" href="#operating-flights/${encodeURIComponent(f.id)}">Open Flight</a>`}</p></div>`); if (opened) panel.scrollTop = 0;
    }
    $('[data-heading]').textContent = find.trim() ? fmt.count(all.length, 'Flight', 'Flights') : 'Next to Land';
    redo($('[data-list]'), `${all.length ? `<ul class="net-side-list sky-list">${all.slice(0, most).map((x) => `<li><button type="button" data-flight="${esc(x.id)}" ${x.id === chosen ? 'aria-current="true"' : ''}><span><b>${flightNumber(seenAs(x).number)}</b><small>${named(seenAs(x).airline)}</small></span><span><b>${x.from} to ${x.to}</b><small>${landing(x, now, 'Lands in ')}</small></span></button></li>`).join('')}</ul>${all.length > most ? '<p class="list-more"><button type="button" class="button" data-more>Show More</button></p>' : ''}`
        : `<p class="empty">${find.trim() ? '<b>No Flight Found</b>Nothing in the air matches. Try an airline, a city or a flight number.' : !allLit() ? '<b>Nobody to Show</b>None of the airlines switched on have an aircraft in the air.' : '<b>Nobody in the Air</b>Aircraft show here once they take off.'}${!allLit() ? '<button type="button" class="button" data-all>Show All Airlines</button>' : ''}</p>`}`);
    drawLines(); send(); tell();
  }
  function stay(on) { if (following === on) return; following = on; const f = flight(), b = panel.querySelector('[data-follow]'); if (b) { b.setAttribute('aria-pressed', String(on)); b.lastChild.textContent = on ? 'Stop Following' : 'Follow'; } map.follow(on ? { id: f.id, from: f.from, to: f.to, share: () => shareFlown(f, ctx.now()) } : null, on); }
  // Choosing a flight opens its panel, and choosing none closes it. From a list, the map goes there and close enough to see it.
  function choose(id, go = false) { chosen = id; following = false; map.follow(null); draw(); const f = flight(); if (f) map.see({ from: f.from, to: f.to, share: shareFlown(f, ctx.now()) }, go ? rules.nearDeg : null); keepAddress(); }
  const close = () => { const id = chosen; choose(null); ((fold.open && fold.querySelector(`[data-flight="${CSS.escape(id)}"]`)) || map).focus({ preventScroll: true }); };
  // Looking for something opens the list of what was found, and clearing it closes the list again if that is what opened it.
  let opened = false;
  function search(text) { find = text; chosen = null; following = false; map.follow(null); most = rules.rows; const on = Boolean(find.trim()); $('[data-hiding]').hidden = !on; if (on && !lines.hidden) openLines(false); if (on && !fold.open) { fold.open = true; opened = true; } else if (!on && opened) { fold.open = false; opened = false; } sift(); keepAddress(); }
  function drawView() { map.setSatellite(satellite); root.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.view === 'satellite') === satellite))); }
  $('#sky-find').addEventListener('input', (e) => search(e.target.value));
  $('[data-hide]').addEventListener('change', (e) => { hide = e.target.checked; send(); });
  lines.addEventListener('change', (e) => { const id = e.target.dataset.line; if (!id) return; const except = new Set(lit.except); if (e.target.checked === lit.all) except.delete(id); else except.add(id); switchTo(lit.all, except); });
  root.firstElementChild.addEventListener('click', (e) => {
    const d = e.target.closest('button')?.dataset; if (!d) return;
    if (d.flight) choose(d.flight, true); else if (d.close !== undefined) close(); else if (d.more !== undefined) { most += rules.rows; draw(); }
    else if (d.utc !== undefined) { utc = Boolean(d.utc); draw(); }
    else if (d.follow !== undefined) stay(!following);
    else if (d.view) { satellite = d.view === 'satellite'; drawView(); }
    else if (d.lines !== undefined) openLines(lines.hidden);
    else if (d.all !== undefined) switchTo(true); else if (d.none !== undefined) switchTo(false); else if (d.only) switchTo(false, [d.only]);
    else if (d.yours !== undefined) { const mine = list.filter((x) => !x.airline); if (lines.contains(document.activeElement) || isPhone()) openLines(false); if (mine.length === 1) choose(mine[0].id, true); else map.seeAll(mine.map((x) => ({ from: x.from, to: x.to, share: shareFlown(x, ctx.now()) })), rules.nearDeg); }
  });
  // Escape closes the flight first, then whichever list is open.
  root.firstElementChild.addEventListener('keydown', (e) => { if (e.key !== 'Escape' || (e.target.type === 'search' && e.target.value)) return; if (chosen) close(); else if (!lines.hidden) { openLines(false); $('[data-lines]').focus(); } else if (fold.open) { fold.open = false; fold.firstElementChild.focus(); } });
  fold.ontoggle = () => map.refresh();
  look(); drawView(); const timers = [setInterval(tell, rules.tellMs), setInterval(look, rules.lookMs)];
  const f = !from && flight(), wake = f ? requestAnimationFrame(() => requestAnimationFrame(() => choose(f.id, true))) : 0;
  return () => { timers.forEach(clearInterval); clearTimeout(waiting); cancelAnimationFrame(wake); map.destroy(); };
}

// The big map: airports, routes, night, how far an aircraft reaches, and aircraft in the air, over the ground every map shares (app/map-view.js).
// It only draws. Distances and the Sun come from sim/geo.js.
import { frameOf } from './map-ground.js';
import { createLogos, createStamps, writer } from './map-marks.js';
import { roundOf } from './map-round.js';
import { createView } from './map-view.js';
import { pointAt, duskLatitude } from '../sim/geo.js';

const SIZES = ['large', 'medium', 'small'], NOW = () => performance.now();
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const longest = (airport) => airport.runways.reduce((most, r) => Math.max(most, r.lengthM ?? 0), 0);
// "Cebu City/Lapu-Lapu City" is too long for a map, so labels stop at the first bracket, slash or comma, and leave out "Airport".
export const shortName = (airport) => (airport.city || airport.name).split(/\s*(?:[(\/,]| - | airport\b)/i)[0];
// Close in, several airports can be one city's, so each goes by its own name: "MBW Melbourne Moorabbin".
export const ownName = (airport) => `${airport.iata} ${airport.name.replace(/\s+(?:(?:international|regional|domestic|municipal)\s+)*(?:airport|aerodrome|airfield|airstrip)\b.*$/i, '')}`;

// Web Mercator, matched to the edges of the picture.
export function projection(map) {
  const perDeg = map.widthPx / (map.east - map.west);
  const stretch = (lat) => Math.log(Math.tan(Math.PI / (2 * 2) + (lat * Math.PI) / 360));
  const top = stretch(map.north), bottom = stretch(map.south);
  return {
    perDeg,
    unwrap: (lon) => (lon < map.west ? lon + 360 : lon),
    x: (lon) => (lon - map.west) * perDeg,
    // Close to a pole this runs off to infinity, so it stops one picture height outside the picture.
    y: (lat) => clamp(((top - stretch(lat)) / (top - bottom)) * map.heightPx, -map.heightPx, 2 * map.heightPx),
    // And back again, from a point on the picture to a place.
    lon: (x) => { const lon = x / perDeg + map.west; return lon > 180 ? lon - 360 : lon; },
    lat: (y) => (2 * Math.atan(Math.exp(top - (y / map.heightPx) * (top - bottom))) - Math.PI / 2) * (180 / Math.PI),
  };
}

// A page that is a map keeps what is open and where the map is in its address, as in #map/SYD/-33.95,151.18,60 (latitude, longitude, degrees across), so Back and a link bring you to the same place.
export const readPlace = (text) => { const [lat, lon, span] = String(text ?? '').split(',').map(Number); return Number.isFinite(lat) && Number.isFinite(lon) && span > 0 ? { lat, lon, span } : null; };
// The closer in, the finer the place is written. Only while the page is still the one in the address, so it never gets in the way of leaving. from is where the page was told to start, if it was.
export function placeKeeper(page, from) {
  let untouched = from ? '' : null; const fine = (n, span) => n.toFixed(Math.max(2, Math.ceil(2 - Math.log10(span))));
  return (map, open) => { const { lat, lon, span } = map.place(), here = [lat, lon, span].map((n) => fine(n, span)).join(); untouched ??= here; if (location.hash.slice(1).split('/')[0] === page) history.replaceState(null, '', open || here !== untouched ? `#${page}/${encodeURIComponent(open || '-')}/${here}` : `#${page}`); };
}

// covered says how much of the map's right and bottom something lies over, and how far a list lies over its left, from top down, so what is chosen never ends up underneath. floats is what floats on the map, so no name is written half under it. whole starts with as much of the map as fits, and from starts where place() said it was: { lat, lon, span }. onHand is told when the player moves the map by hand. planeSize says how big aircraft are drawn (size in data/flight-map.json). fewDots leaves out the small airports until the map is close in.
export function createMap(host, { settings, astro, airports, home, onSelect, onHome = () => onSelect(home), onPlane, planeSize, onHover, onView, covered: measure, floats = () => [], whole = false, from = null, fewDots = () => false, onHand = () => {}, creditAt }) {
  const map = settings.map, to = projection(map), frame = frameOf(map), round = roundOf(map), { dots } = map;
  const spots = airports.map((airport) => ({ airport, x: to.x(to.unwrap(airport.lon)), y: to.y(airport.lat), name: shortName(airport), own: ownName(airport), small: airport.size === SIZES.at(-1), inReach: true, hidden: false }));
  // Labels go to the biggest airports first, and to those in reach before those that are not.
  const byImportance = (a, b) => SIZES.indexOf(a.airport.size) - SIZES.indexOf(b.airport.size) || b.inReach - a.inReach || longest(b.airport) - longest(a.airport);
  const byCode = new Map(spots.map((s) => [s.airport.iata, s])), spotOf = (iata) => byCode.get(iata), homeSpot = spotOf(home.iata), stamps = createStamps(map), logos = createLogos(map, () => view.draw());
  let selected = homeSpot, hovered = null, over = null, flying = [], xs = [], ys = [], turns = [], tags = [], track = null, swell = 0, following = null, ticking = 0, movedAt = 0, pace = 0, fitTo = null, routes = [], night = null, reach = null, placed = [], placedAt = 0, stale = true;

  const view = createView(host, { settings, covered: measure, creditAt, wholeName: 'Go to Home Airport', label: 'Map of airports. Arrow keys move it, plus and minus zoom, Home returns to your home airport. Use the airport search to choose an airport.', whole: goHome, paint, press, point, hold, onHand, keep: () => (routes.length ? nearest(spots.filter((s) => !s.hidden).map(screen).filter((p) => p.x > 0 && p.y > 0 && p.x < now.width && p.y < now.height), now.width / 2, now.height / 2, Infinity) : null) }), { screen, lay, copies, covered } = view, now = view.view, redraw = () => { stale = true; view.draw(); };
  function goHome() { onHome(); view.flyTo({ x: homeSpot.x, y: homeSpot.y, k: Math.max(now.k, now.width / (map.startSpanDeg * to.perDeg)) }); }

  const isUnder = (p, { left, top }, edge = map.labelPaddingPx) => Boolean(left) && p.x < left + edge && p.y > top - edge;
  // Where the middle has to be for one point to sit in the middle of what isn't covered.
  const inMiddle = (s, k = now.k) => { const { right, bottom } = covered(); return { x: s.x + right / k / 2, y: s.y + bottom / k / 2 }; };
  // The aircraft being followed, wherever it is by now.
  function hold({ k }) { const f = following && flying.find((x) => x.id === following); return f ? inMiddle(spotNow(f), k) : null; }
  // Glides to one point, in the middle of what isn't covered.
  function aim(s, k = now.k) {
    const { left, top } = covered(), end = { ...inMiddle(s, k), k }; view.setSlack(0);
    const at = view.held(end); if (isUnder({ x: now.width / 2 + (s.x - at.x) * k, y: now.height / 2 + (s.y - at.y) * k }, { left, top })) { view.setSlack(left); end.x -= left / k / 2; }
    view.flyTo(end);
  }

  // What floats on the map, as it was when the names were last placed.
  let boxes = []; const isCovered = (b) => boxes.some((f) => b.left < f.right && b.left + b.w > f.left && b.top < f.bottom && b.top + b.h > f.top);
  // Which names there is room for, and on which side of their dots. Worked out a few times a second while the map moves, and drawn every time.
  function layOut({ ctx, close, names, zoom }) {
    const phone = document.documentElement.dataset.layout === 'phone', at = host.getBoundingClientRect(); boxes = [view.buttons, ...floats()].map((el) => el.getBoundingClientRect()).filter((r) => r.width).map((r) => ({ left: r.left - at.left, right: r.right - at.left, top: r.top - at.top, bottom: r.bottom - at.top })); const pen = writer(ctx, map, now.colours);
    const taken = [], used = new Set(), free = (b, room = 0) => b.left >= 0 && b.left + b.w <= now.width && b.top >= 0 && b.top + b.h <= now.height && !isCovered(b) && !taken.some((t) => b.left - room < t.left + t.w && t.left - room < b.left + b.w && b.top - room < t.top + t.h && t.top - room < b.top + b.h);
    const most = phone ? map.phoneLabels : map.maxLabels, out = [], isBig = (s) => s === homeSpot || s === selected, isPinned = (s) => isBig(s) || s === hovered;
    let first = true; for (const s of new Set([homeSpot, selected, hovered, ...spots])) {
      if (first && !isPinned(s)) { first = false; taken.push(...tags); }
      if (!s || (s.hidden && !isBig(s))) continue; if (out.length >= most && !isPinned(s)) break;
      const p = screen(s); if (p.x < 0 || p.y < 0 || p.x > now.width || p.y > now.height || (!isPinned(s) && isTiny(s, close))) continue;
      const text = close ? s.own : used.has(s.name) ? `${s.name} ${s.airport.iata}` : s.name, look = isPinned(s) ? 'pinned' : 'airport', w = pen.width(text, look), h = map.labelPx, gap = map.labelPaddingPx * (isBig(s) ? 1 + 1 / 2 : 1);
      const box = [s.side ?? 1, -(s.side ?? 1)].map((side) => ({ side, left: side > 0 ? p.x + gap : p.x - gap - w, top: p.y - h / 2, w, h })).find((b) => free(b)); if (!box) continue;
      taken.push(box); used.add(s.name); out.push({ x: s.x, y: s.y, dx: box.side * gap, align: box.side > 0 ? 'left' : 'right', text, look, faint: !s.inReach });
    }
    // Then towns and suburbs, wherever that leaves room.
    const order = Object.keys(map.placePx), seen = new Set(), room = map.placeRoomPx; let left = phone ? map.placeNamesPhone : map.placeNames; for (const s of spots) if (!s.hidden && !isTiny(s, close)) { const p = screen(s); taken.push({ left: p.x - dots.pick / 2, top: p.y - dots.pick / 2, w: dots.pick, h: dots.pick }); }
    for (const n of [...names].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.rank - b.rank)) {
      if (!left) break; if (seen.has(n.name)) continue; const spot = { x: (n.x - frame.left) / frame.across, y: (n.y - frame.top) / frame.down }, p = screen(spot), w = pen.width(n.name, n.kind), h = map.placePx[n.kind], box = { left: p.x - w / 2, top: p.y - h / 2, w, h };
      if (!free(box, room)) continue; seen.add(n.name); taken.push(box); left -= 1; out.push({ ...spot, dx: 0, align: 'center', text: n.name, look: n.kind });
    }
    return out;
  }
  let few = false; const isTiny = (s, close) => few && !close && s.small;

  const bend = settings.liveMap.bow, ahead = settings.liveMap.aheadShare, bendOf = (a, b) => Math.hypot(b.x - a.x, b.y - a.y) * bend, along = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t - bendOf(a, b) * t * (1 - t) });
  // What a piece of that curve leans towards, so it can be drawn as one smooth stroke.
  const bendAt = (a, b, from, until) => { const half = (from + until) / 2; return { x: a.x + (b.x - a.x) * half, y: a.y + (b.y - a.y) * half - bendOf(a, b) * (half - from * until) }; };
  function line(ctx, points) { ctx.beginPath(); points.forEach((p, i) => { if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); }); }
  function disc(ctx, p, across, colour) { ctx.beginPath(); ctx.arc(p.x, p.y, across / 2, 0, 2 * Math.PI); ctx.fillStyle = colour; ctx.fill(); }

  // With many aircraft in view, everything but the names is on a sheet a little bigger than the map, which slides and stretches with it. The next one is drawn a little on each frame, behind the one that shows, so a full sky moves as easily as an empty one. With few, it is all drawn straight on.
  let was = { x: 0, y: 0 }, shown = null, making = null, spare = null, dirty = true, aloft = null; const { sheet } = map, change = () => { dirty = true; view.draw(); };
  // The numbers of the aircraft in view, and up to beyond pixels outside it.
  function inSight(beyond = 0) { const { x, y, k } = now, across = (now.width / 2 + beyond) / k, down = (now.height / 2 + beyond) / k, { length } = flying, found = []; for (let i = 0; i < length; i++) if (Math.abs(round.near(xs[i], x) - x) < across && Math.abs(ys[i] - y) < down) found.push(i); return found; }
  function begin(at, colours, close) {
    const { k, ratio } = now, [x, y] = [[now.x, round.near(was.x, now.x), now.width], [now.y, was.y, now.height]].map(([n, before, size]) => n + (Math.sign(n - before) * Math.min(Math.abs(n - before) * k * sheet.leadFrames, size * sheet.share * sheet.lead)) / k), width = now.width + 2 * Math.round(now.width * sheet.share), height = now.height + 2 * Math.round(now.height * sheet.share), wide = Math.round(width * ratio), tall = Math.round(height * ratio), canvas = spare ?? document.createElement('canvas'), pen = canvas.getContext('2d'); spare = null; dirty = false;
    if (canvas.width !== wide || canvas.height !== tall) Object.assign(canvas, { width: wide, height: tall }); pen.setTransform(1, 0, 0, 1, 0, 0); pen.globalAlpha = 1; pen.clearRect(0, 0, wide, tall); pen.setTransform(ratio, 0, 0, ratio, 0, 0); return { canvas, view: { x, y, k, width, height }, ratio, colours, at, work: overlay(pen, colours, close, width, height) };
  }
  // Draws on with one until that time, as if the map were where it was when it was begun. True once it is done, and then it is the one that shows.
  function drawOn(until) {
    const { x, y, k, width, height } = now; let done = false; Object.assign(now, making.view); try { while (!done && NOW() < until) ({ done } = making.work.next()); } finally { Object.assign(now, { x, y, k, width, height }); }
    if (done) { spare = shown?.canvas ?? null; shown = making; making = null; } return done;
  }
  // How the sheet that shows lies on the map now, and how much of it is left past the nearest edge.
  function lies() { const { view: v } = shown, { width, height } = now, by = now.k / v.k, w = v.width * by, h = v.height * by, x = width / 2 + (round.near(v.x, now.x) - now.x) * now.k - w / 2, y = height / 2 + (v.y - now.y) * now.k - h / 2; return { by, w, h, x, y, room: Math.min(-x / width, -y / height, (x + w) / width - 1, (y + h) / height - 1) }; }
  // Keeps a sheet ready: a little of the next one on each frame, or all of it at once if it must show now.
  function prepare(colours, close, moving, at, must) {
    const { width, height, ratio } = now; if (shown && [shown.ratio !== ratio, shown.colours !== colours, shown.forWidth !== width, shown.forHeight !== height].some(Boolean)) shown = making = null;
    const { by, room } = shown ? lies() : { by: 1, room: 0 }, begins = () => { making = Object.assign(begin(at, colours, close), { forWidth: width, forHeight: height }); }; if (!shown && !making) was = { x: now.x, y: now.y };
    if (!making && (!shown || dirty || room < sheet.share * sheet.early || at - shown.at > stepMs() || (moving ? Math.abs(Math.log(by)) > sheet.stretch : by !== 1))) begins();
    was = { x: now.x, y: now.y }; if (making) { drawOn(must && !shown ? Infinity : NOW() + sheet.sliceMs); view.draw(); }
  }
  // The same size as when it was drawn, it lies exactly on the screen's own dots, so it stays sharp.
  function laySheet(ctx) { const { ratio } = now, { by, x, y, w, h } = lies(), snap = (n) => (by === 1 ? Math.round(n * ratio) / ratio : n); ctx.drawImage(shown.canvas, snap(x), snap(y), w, h); }
  function paint(ctx, { colours, zoom, names, moving, recredited, now: at, width, height }) {
    now.colours = colours; now.moving = moving; stale ||= recredited; few = fewDots(); const close = zoom >= map.namesFrom; if (flying.length) advance(at);
    // A sheet is begun while there are still few enough to draw straight on, so it is ready by the time it is needed.
    const count = inSight().length, full = count > sheet.from; if (full || (moving && count > sheet.from / 2)) prepare(colours, close, moving, at, full); else shown = making = null;
    if (full) laySheet(ctx); else for (const _ of overlay(ctx, colours, close, width, height, true));
    if (aloft) tagPlanes(ctx, width, height); else tags = [];
    const key = () => [now.x, now.y, now.k, names.length, close, tags.length && Math.floor(at / map.moves.renameMs)].join(); if (stale || at - placedAt > map.moves.labelMs || !moving) { if (stale || placed.at !== key()) { placed = layOut({ ctx, close, names, zoom }); placed.at = key(); } placedAt = at; stale = false; }
    const pen = writer(ctx, map, colours); for (const n of placed) { const p = screen(n); pen.write(n.text, p.x + n.dx, p.y, n); }
  }
  // Everything but the names, one aircraft at a time.
  function* overlay(ctx, colours, close, width, height, straight = false) {
    const size = close ? dots.closer : 1, px = (name) => parseFloat(colours.value(name)) || 0; ctx.lineCap = ctx.lineJoin = 'round';
    if (night) { line(ctx, night.map((p) => lay(p))); ctx.closePath(); ctx.fillStyle = colours['map-night']; ctx.fill(); }
    if (reach) { ctx.strokeStyle = colours[view.hasPhoto() ? 'map-label' : 'accent-text']; ctx.lineWidth = dots.edge; ctx.setLineDash([map.reachDashPx, map.reachDashPx]); for (const by of copies(reach.low, reach.high)) { line(ctx, reach.ring.map((p) => lay(p, by))); ctx.stroke(); } ctx.setLineDash([]); }
    if (routes.length) {
      // Routes bend the same way as on the small maps.
      const thin = px('net-line'), more = px('net-line-more'), dim = Number(colours.value('net-dim')) || 1;
      for (const { a, b, v, look } of routes) for (const by of copies(Math.min(a.x, b.x), Math.max(a.x, b.x))) { const p = lay(a, by), q = lay(b, by), top = Math.min(p.y, q.y) - (bendOf(a, b) * now.k) / 2; if (top > height || Math.max(p.y, q.y) < 0) continue; ctx.globalAlpha = look === 'dim' ? dim : 1; ctx.strokeStyle = colours[look === 'chosen' ? 'map-dot' : 'route']; ctx.lineWidth = thin + v * more; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.quadraticCurveTo((p.x + q.x) / 2, (p.y + q.y) / 2 - (bendOf(a, b) * now.k) / 2, q.x, q.y); ctx.stroke(); }
      ctx.globalAlpha = 1;
    }
    const seen = []; for (const s of spots) { if (s.hidden || s === homeSpot || isTiny(s, close)) continue; for (const by of copies(s.x, s.x, dots.pick)) { const p = lay(s, by); if (p.y > -dots.pick && p.y < height + dots.pick) seen.push([s, p]); } }
    // All the edges at once, and then every kind of airport at once, the biggest on top.
    const discs = (list, more, colour) => { if (!list.length) return; ctx.beginPath(); for (const [s, p] of list) { const r = (dots[s.airport.size] * size + more) / 2; ctx.moveTo(p.x + r, p.y); ctx.arc(p.x, p.y, r, 0, 2 * Math.PI); } ctx.fillStyle = colour; ctx.fill(); };
    discs(seen, dots.edge, colours['map-halo']); for (const kind of [...SIZES].reverse()) for (const near of [false, true]) discs(seen.filter(([s]) => s.airport.size === kind && s.inReach === near), 0, colours[near ? 'map-dot' : 'map-dot-out']);
    if (selected !== homeSpot) { const p = screen(selected); disc(ctx, p, dots.pick + 2 * dots.edge, colours['map-halo']); disc(ctx, p, dots.pick, colours['accent-text']); }
    const h = screen(homeSpot); disc(ctx, h, dots.home + 2 * dots.edge, colours['map-halo']); disc(ctx, h, dots.home, colours.accent); disc(ctx, h, dots.core, colours['accent-ink']);
    drawTrack(ctx, colours, px); yield; yield* drawPlanes(ctx, colours, px, width, height, NOW(), straight);
  }
  // An airline's own colour, made lighter where the ground is dark. All of them go up by the same rule, so two that differ still do. Without one it is the player's. A browser that can't work it out keeps the plain colour.
  // Kept as a plain hex colour, which a canvas reads far quicker, and the same one seen through.
  const test = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  function shade(colour) {
    const { colours } = now, had = (colours.shades ??= new Map()), key = colour ?? ''; if (!had.has(key)) { test.fillStyle = colour ?? colours.live; if (colour) test.fillStyle = `oklch(from ${colour} calc(${colours.value('plane-light')} + (1 - ${colours.value('plane-light')}) * l) c h)`; test.fillRect(0, 0, 1, 1); const solid = `#${[...test.getImageData(0, 0, 1, 1).data].slice(0, -1).map((v) => v.toString(2 ** (2 * 2)).padStart(2, '0')).join('')}`; had.set(key, { solid, clear: `${solid}00` }); } return had.get(key);
  }
  // Where an aircraft is now. share is how far along it is, or gives it when asked.
  const shareOf = (f) => (typeof f.share === 'function' ? f.share() : f.share), spotNow = (f) => along(f.a, f.b, shareOf(f));
  // Everyone's place and heading. Asked for on every frame, and worked out again once the quickest of them has moved far enough to see.
  const stepMs = () => (pace ? clamp(map.moves.flyStepPx / (pace * now.k), 1, map.moves.flyMostMs) : Infinity);
  function advance(at) { if (at - movedAt < stepMs()) return; movedAt = at; flying.forEach((f, i) => { const share = shareOf(f), p = along(f.a, f.b, share), back = share > 1 - ahead, q = along(f.a, f.b, back ? share - ahead : share + ahead); xs[i] = p.x; ys[i] = p.y; turns[i] = back ? Math.atan2(p.y - q.y, p.x - q.x) : Math.atan2(q.y - p.y, q.x - p.x); }); }
  // The way an aircraft came, stronger the closer to it. Part of a curve is a curve too, so it is one stroke.
  function drawTrail(ctx, f, to, colour, wide) {
    const by = to.by, from = lay(f.a, by), turn = lay(bendAt(f.a, f.b, 0, shareOf(f)), by), fade = ctx.createLinearGradient(from.x, from.y, to.x, to.y); fade.addColorStop(0, colour.clear); fade.addColorStop(1, colour.solid); ctx.strokeStyle = fade; ctx.lineWidth = wide; ctx.lineCap = 'butt'; ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.quadraticCurveTo(turn.x, turn.y, to.x, to.y); ctx.stroke(); ctx.lineCap = 'round';
  }
  // How big aircraft are drawn, as a share of planeSize.px: the fewer in view, the bigger. In steps, so few looks are ever needed. Without a time it is that size at once.
  function swellTo(count, at) {
    const { least, most, crowdPx: [tight, roomy], steps } = planeSize, goal = clamp((Math.sqrt((now.width * now.height) / Math.max(1, count)) - tight) / (roomy - tight), 0, 1), past = swell && at ? Math.min(map.moves.longestStepMs, at - swell.at) : Infinity, share = swell ? swell.share + (goal - swell.share) * (1 - Math.exp(-past / map.moves.swellMs)) : goal;
    swell = { share: Math.abs(goal - share) < 1 / steps / 2 ? goal : share, at: at ?? NOW(), settled: Math.abs(goal - share) < 1 / steps / 2 }; return least * (most / least) ** (Math.round(swell.share * steps) / steps);
  }
  function* drawPlanes(ctx, colours, px, width, height, at, straight) {
    clearTimeout(ticking); if (!flying.length) { aloft = null; return; }
    const halo = px('sky-halo') || dots.edge, dim = parseFloat(colours.value('sky-dim')) / 100 || 1, edge = map.hitPx, seen = inSight(edge).flatMap((i) => copies(xs[i], xs[i], edge).map((by) => ({ ...lay({ x: xs[i], y: ys[i] }, by), by, turn: turns[i], f: flying[i], i })));
    const size = swellTo(seen.length, straight ? at : null), perM = (now.k * to.perDeg * 360) / (2 * Math.PI * astro.earthRadiusKm * 1000 * Math.cos((to.lat(now.y) * Math.PI) / 180)), { likeM, evens, standOut } = planeSize, looks = new Map();
    // Half its length on screen: its real size once that is the bigger.
    const halfOf = (f) => { const real = f.shape.half * perM, drawn = planeSize.px * size * (f.shape.longM / likeM) ** evens * (f.big ? standOut : 1); return { real: real > drawn, px: Math.max(real, drawn) }; };
    if (seen.length <= planeSize.trailsUpTo || seen.some(({ f }) => f.trail)) { for (const p of seen) if (!p.f.dim && (p.f.trail || seen.length <= planeSize.trailsUpTo) && p.f.id !== track?.id) { drawTrail(ctx, p.f, p, shade(p.f.colour), px('sky-trail') || 1); yield; } ctx.globalAlpha = 1; }
    // Every look they need first, and then all of them: going back and forth between the two is slow.
    for (const { f } of seen) if (!looks.has(f.key)) { const half = halfOf(f), look = { shape: f.shape, colour: shade(f.colour).solid, edge: colours['map-halo'], line: colours.value('plane-line'), halo, ...half }; looks.set(f.key, look); if (!half.real) look.stamp = stamps.of(now.ratio, look); yield; }
    for (const p of seen) {
      const { f, turn } = p, look = looks.get(f.key);
      const faint = f.dim ? dim : 1; if (ctx.globalAlpha !== faint) ctx.globalAlpha = faint;
      if (f.id === track?.id) { stamps.done(ctx, now.ratio); disc(ctx, p, 2 * (look.px + 2 * halo), colours.value('plane-ring')); }
      if (look.real) stamps.big(ctx, now.ratio, look, p, turn); else stamps.put(ctx, now.ratio, look.stamp, p, turn); yield;
    }
    ctx.globalAlpha = 1; stamps.done(ctx, now.ratio); aloft = { seen: [...new Set(seen.map((p) => p.i))], looks, flying };
    // Moves on again by itself, as often as there is something to see.
    if (!swell.settled) view.draw(); else if (pace) ticking = setTimeout(view.draw, stepMs());
  }
  // Those drawn, where they are on screen now.
  const planesNow = () => (aloft?.flying === flying ? aloft.seen.map((i) => ({ ...screen({ x: xs[i], y: ys[i] }), f: flying[i], id: flying[i].id })) : []);
  // Flight numbers beside them, when there is room, and always for the one pointed at. Whoever comes later is drawn on top, and so named first.
  function tagPlanes(ctx, width, height) {
    tags = []; const { looks } = aloft, all = aloft.seen.length <= planeSize.labelsUpTo; if (!all && !over && !track) return; const pen = writer(ctx, map, now.colours), h = map.labelPx, gap = map.labelPaddingPx, seen = planesNow().filter(({ f }) => all || f.id === over || f.id === track?.id).filter((p) => p.x > 0 && p.y > 0 && p.x < width && p.y < height);
    // The home's name, and any other that has to stay, comes first.
    const held = placed.filter((n) => n.look === 'pinned').map((n) => { const q = screen(n), w = pen.width(n.text, n.look); return { left: q.x + n.dx - (n.align === 'left' ? 0 : w), top: q.y - h / 2, w, h }; });
    const near = (b, o) => b.left - gap / 2 < o.left + o.w && o.left < b.left + b.w + gap / 2 && b.top < o.top + o.h && o.top < b.top + b.h;
    // On the move, new ones are measured and cut out a few in each frame, and the rest wait for the next.
    const until = NOW() + (now.moving ? map.sheet.sliceMs : Infinity); let waiting = false;
    for (const p of [...seen].reverse().sort((a, b) => (b.f.id === over) - (a.f.id === over) || (b.f.id === track?.id) - (a.f.id === track?.id))) {
      const { f } = p, must = f.id === over || f.id === track?.id; if (!f.tag || f.dim || !(all || must)) continue; if (!must && NOW() > until && !(pen.knows(f.tag, 'flight') && logos.ready(now.ratio, f.logo, h, now.colours['map-halo']))) { waiting = true; continue; } const lines = f.id === over && f.more ? [f.tag, ...f.more] : [f.tag], logo = logos.of(now.ratio, f.logo, h, now.colours['map-halo']), before = f.logo ? h + gap / 2 : 0, w = before + Math.max(...lines.map((s, i) => pen.width(s, i ? 'airport' : 'flight'))), off = looks.get(f.key).px + gap / 2;
      const box = [1, -1].map((side) => ({ left: side > 0 ? p.x + off : p.x - off - w, top: p.y - h / 2, w, h: h * lines.length })).find((b) => b.left > 0 && b.left + w < width && b.top > 0 && b.top + b.h < height && !isCovered(b) && (must || ![...tags, ...held].some((o) => near(b, o)))); if (!box) continue;
      tags.push(box); if (logo) logos.put(ctx, logo, box.left + h / 2, p.y, now.ratio); lines.forEach((s, i) => pen.write(s, box.left + before, p.y + h * i, { look: i ? 'airport' : 'flight' }));
    }
    if (waiting) view.draw();
  }
  // One flight's line: solid as far as it has come, and from there two thin edges with nothing between them.
  function drawTrack(ctx, colours, px) {
    if (track) for (const by of copies(Math.min(track.a.x, track.b.x), Math.max(track.a.x, track.b.x))) trackAt(ctx, colours, px, by);
  }
  function trackAt(ctx, colours, px, by) {
    const { a, b, halfPx, colour, everyPx } = track, share = shareOf(track), points = clamp(Math.round((Math.hypot(b.x - a.x, b.y - a.y) * now.k) / everyPx), 24, 1000), part = (from, until) => Array.from({ length: points + 1 }, (_, i) => lay(along(a, b, from + ((until - from) * i) / points), by)), rest = part(share, 1);
    const side = (way) => rest.map((p, i) => { const q = rest[Math.max(0, i - 1)], r = rest[Math.min(rest.length - 1, i + 1)], long = Math.hypot(r.x - q.x, r.y - q.y) || 1; return { x: p.x - (way * halfPx * (r.y - q.y)) / long, y: p.y + (way * halfPx * (r.x - q.x)) / long }; });
    ctx.strokeStyle = shade(colour).solid; ctx.lineWidth = px('sky-edge') || 1; line(ctx, [...side(1), ...side(-1).reverse()]); ctx.closePath(); ctx.stroke(); ctx.lineWidth = 2 * halfPx; line(ctx, part(0, share)); ctx.stroke();
  }

  const nearest = (list, px, py, reachPx) => list.reduce((best, p) => { const gap = Math.hypot(p.x - px, p.y - py); return gap < best.gap ? { p, gap } : best; }, { gap: reachPx }).p;
  const airportAt = (px, py, reachPx) => nearest(spots.filter((s) => !s.hidden).map((s) => ({ s, ...screen(s) })), px, py, reachPx)?.s;
  const planeAt = (px, py, reachPx) => { if (!onPlane || !aloft) return undefined; return nearest(planesNow(), px, py, Math.max(reachPx, ...[...aloft.looks.values()].map((look) => look.px))); };
  function press(px, py, reachPx) { const plane = planeAt(px, py, reachPx); if (plane) { onPlane(plane.id); return true; } const s = airportAt(px, py, reachPx); if (s) onSelect(s.airport); return Boolean(s); }
  function point(px, py, reachPx) { const plane = planeAt(px, py, reachPx), s = plane ? null : airportAt(px, py, reachPx) ?? null; if ((plane?.id ?? null) !== over) { over = plane?.id ?? null; view.draw(); } if (s !== hovered) { hovered = s; onHover?.(s?.airport ?? null, s && screen(s)); redraw(); } return Boolean(plane || s); }

  // Moves and zooms so these places fill the map.
  function fit(codes, marginPx = settings.liveMap.marginPx, at = false) {
    fitTo = [codes, marginPx]; if (!now.width) return; const list = codes.map(spotOf), xs = round.together(list.map((s) => s.x)), ys = list.map((s) => s.y), [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], room = 2 * marginPx;
    view.flyTo({ x: (left + right) / 2, y: (top + bottom) / 2, k: Math.min(now.width / (settings.liveMap.fitDeg * to.perDeg), (now.width - room) / Math.max(1, right - left), (now.height - room) / Math.max(1, bottom - top)), now: at });
  }
  // The whole of a map to begin with: the part of the world around the home, map.around, or for a home outside it as much of the world as that.
  function around() {
    const { west, east, south, north } = map.around, [left, right, top, bottom] = [to.x(west), to.x(east), to.y(north), to.y(south)], k = view.clampK(Math.max(now.width / (right - left), now.height / (bottom - top))), halfW = now.width / k / 2, halfH = now.height / k / 2, x = round.within(homeSpot.x), y = homeSpot.y + covered().bottom / k / 2;
    return x < left || x > right || homeSpot.y < top || homeSpot.y > bottom ? { k, x: homeSpot.x, y } : { k, x: clamp(x, left + halfW, right - halfW + covered().right / k), y: clamp(y, top + halfH, bottom - halfH + covered().bottom / k) };
  }
  view.start({
    moved: onView,
    sized(first) {
      if (!first) { stale = true; return; } now.k = whole ? around().k : now.width / (map.startSpanDeg * to.perDeg); Object.assign(now, { x: homeSpot.x, y: homeSpot.y + covered().bottom / now.k / 2 }); if (whole) Object.assign(now, around());
      if (from) Object.assign(now, { x: to.x(to.unwrap(from.lon)), y: to.y(from.lat), k: now.width / (from.span * to.perDeg) }); if (fitTo) fit(...fitTo, true);
    },
  });
  // Without canReach, only which airports are hidden has changed.
  function sortSpots(canReach) { if (canReach) for (const s of spots) s.inReach = canReach(s.airport); spots.sort(byImportance); dirty = true; redraw(); }
  // Which way a line goes: always the short way round.
  const ends = (f) => { const a = spotOf(f.from); return { ...f, a, b: round.short(a, spotOf(f.to)) }; };

  return {
    select(iata, { move = false } = {}) {
      selected = spotOf(iata) ?? homeSpot; dirty = true; if (!now.width) return; const p = screen(selected), edge = map.labelPaddingPx, lies = covered();
      if (move && (p.x < edge || p.y < edge || p.x > now.width - lies.right - edge || p.y > now.height - lies.bottom - edge || isUnder(p, lies))) aim(selected); redraw();
    },
    setSatellite: view.setPhoto,
    // Shades every place where the Sun is down.
    setSun(sun) {
      const pad = round.whole ? 360 : map.startSpanDeg, dark = sun.lat > 0 ? 2 * map.heightPx : -map.heightPx; night = [{ x: to.x(map.west - pad), y: dark }];
      for (let lon = map.west - pad; lon <= map.east + pad; lon += map.nightStepDeg) night.push({ x: to.x(lon), y: to.y(duskLatitude(lon, sun)) }); night.push({ x: to.x(map.east + pad), y: dark }); change();
    },
    // The line an aircraft can just reach from home. It may circle a pole, so it stays open and repeats all the way round.
    setReach(km, canReach) {
      const start = { lat: home.lat, lon: to.unwrap(home.lon) }, ring = [];
      for (let i = 0, last = start.lon; i <= map.ringPoints; i++) { const p = pointAt(start, (i * 360) / map.ringPoints, km, astro); if (i) p.lon += Math.round((last - p.lon) / 360) * 360; last = p.lon; ring.push(p); }
      const xs = ring.map((p) => to.x(p.lon)); reach = { ring: ring.map((p, i) => ({ x: xs[i], y: to.y(p.lat) })), low: Math.min(...xs), high: Math.max(...xs) }; sortSpots(canReach);
    },
    // Shows only the airports a test lets through. The home and the chosen one always stay.
    setShown(test) { for (const s of spots) s.hidden = !test(s.airport); sortSpots(); },
    // Where the map is: its middle, and how many degrees across it shows.
    place: () => ({ lat: to.lat(now.y), lon: to.lon(now.x), span: now.width / (now.k * to.perDeg) }),
    // The airports on screen now, leaving out hidden ones.
    inView: () => { const { right, bottom } = covered(); return spots.filter((s) => { if (s.hidden) return false; const p = screen(s); return p.x >= 0 && p.y >= 0 && p.x <= now.width - right && p.y <= now.height - bottom; }).map((s) => s.airport); },
    // Draws the airports without a line for how far an aircraft reaches.
    showAirports: () => sortSpots(() => true),
    // Lines between airports: { from, to, v, look }. v is how thick, from 0 to 1, and look is chosen, dim or nothing.
    setRoutes(list) {
      // A label goes on the side its routes don't leave from, so the lines don't run through it.
      for (const s of spots) s.side = list.reduce((sum, r) => sum + (r.from === s.airport.iata ? round.short(s, spotOf(r.to)).x - s.x : r.to === s.airport.iata ? round.short(s, spotOf(r.from)).x - s.x : 0), 0) > 0 ? -1 : 1; routes = list.map(ends); dirty = true; redraw();
    },
    // Aircraft in the air: { id, from, to, share, lasts, shape, colour }. id is what onPlane is told. share is how far along it is, or gives it when asked, and lasts is how long the flight takes, so the map knows how fast it moves. shape comes from app/plane-shape.js, and without a colour it is the player's. tag is written beside it, after the picture at logo if there is one, and more under that when it is pointed at. trail always shows the way it came, dim draws it faint, and big a little bigger than the others. The last is drawn on top.
    setFlying(list) { flying = list.map((f) => ({ ...ends(f), key: `${f.shape.id} ${f.colour} ${f.big}` })); pace = Math.max(0, ...flying.map((f) => (f.lasts ? Math.hypot(f.b.x - f.a.x, f.b.y - f.a.y) / f.lasts : 0))); [xs, ys, turns] = [0, 1, 2].map(() => new Float64Array(flying.length)); movedAt = -Infinity; change(); },
    // The line of one flight: { id, from, to, share, halfPx, everyPx, colour }, or null for none.
    setTrack(next) { track = next && ends(next); change(); },
    // Moves the map so one aircraft is in the middle of what isn't covered, and stays with it if asked to. follow(null) lets go.
    follow(f, stay = false) { following = stay ? f.id : null; if (f) aim(spotNow(ends(f))); },
    // Brings one aircraft into view: leaves the map alone if it can be seen already. nearDeg goes there anyway, and no more than that many degrees across.
    see(f, nearDeg = null) {
      const s = spotNow(ends(f)), p = screen(s), { right, bottom, ...left } = covered(), edge = map.labelPaddingPx, out = p.x < edge || p.y < edge || p.x > now.width - right - edge || p.y > now.height - bottom - edge || isUnder(p, left);
      if (nearDeg) aim(s, Math.max(now.k, now.width / (nearDeg * to.perDeg))); else if (out) aim(s);
    },
    // And several at once.
    seeAll(list, nearDeg) {
      const all = list.map((f) => spotNow(ends(f))), xs = round.together(all.map((s) => s.x)), ys = all.map((s) => s.y), [left, east, top, south] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], { right, bottom } = covered(), room = 2 * settings.liveMap.marginPx;
      aim({ x: (left + east) / 2, y: (top + south) / 2 }, view.clampK(Math.min(now.width / (nearDeg * to.perDeg), (now.width - right - room) / Math.max(1, east - left), (now.height - bottom - room) / Math.max(1, south - top))));
    },
    // Which way one is heading on the map, in degrees from north. The map keeps angles true, so this is its compass heading.
    headingOf(id) { const i = flying.findIndex((x) => x.id === id); return i < 0 || movedAt < 0 ? null : ((turns[i] * 180) / Math.PI + 360 / (2 * 2) + 360) % 360; },
    fit, focus: () => view.pad.focus({ preventScroll: true }),
    // For when something was opened or shut over the map.
    refresh: redraw, destroy() { clearTimeout(ticking); view.destroy(); },
  };
}

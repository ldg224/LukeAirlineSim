// The big map: airports, routes, night, how far an aircraft reaches, and aircraft in the air, over the ground every map shares (app/map-view.js).
// It only draws. Distances and the Sun come from sim/geo.js.
import { frameOf } from './map-ground.js';
import { createStamps, writer } from './map-marks.js';
import { createView } from './map-view.js';
import { pointAt, duskLatitude } from '../sim/geo.js';

const SIZES = ['large', 'medium', 'small'];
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

// covered says how much of the map's right and bottom something lies over, and how far a list lies over its left, from top down, so what is chosen never ends up underneath. over is what floats on the map, so no name is written half under it. whole starts with as much of the map as fits, and from starts where place() said it was: { lat, lon, span }. fewDots leaves out the small airports until the map is close in.
export function createMap(host, { settings, astro, airports, home, onSelect, onHome = () => onSelect(home), onPlane, planeSize, onHover, onView, covered = () => ({ right: 0, bottom: 0 }), over = () => [], whole = false, from = null, fewDots = () => false, creditAt }) {
  const map = settings.map, to = projection(map), frame = frameOf(map), { dots } = map;
  const spots = airports.map((airport) => ({ airport, x: to.x(to.unwrap(airport.lon)), y: to.y(airport.lat), name: shortName(airport), own: ownName(airport), inReach: true, hidden: false }));
  // Labels go to the biggest airports first, and to those in reach before those that are not.
  const byImportance = (a, b) => SIZES.indexOf(a.airport.size) - SIZES.indexOf(b.airport.size) || b.inReach - a.inReach || longest(b.airport) - longest(a.airport);
  const byCode = new Map(spots.map((s) => [s.airport.iata, s])), spotOf = (iata) => byCode.get(iata), homeSpot = spotOf(home.iata), stamps = createStamps(map);
  let selected = homeSpot, hovered = null, flying = [], planes = [], track = null, fitTo = null, routes = [], night = null, reach = null, placed = [], placedAt = 0, stale = true;

  const view = createView(host, { settings, covered, creditAt, wholeName: 'Go to Home Airport', label: 'Map of airports. Arrow keys move it, plus and minus zoom, Home returns to your home airport. Use the airport search to choose an airport.', whole: goHome, paint, press, point, keep: () => (routes.length ? nearest(spots.filter((s) => !s.hidden).map(screen).filter((p) => p.x > 0 && p.y > 0 && p.x < now.width && p.y < now.height), now.width / 2, now.height / 2, Infinity) : null) }), { screen } = view, now = view.view, redraw = () => { stale = true; view.draw(); };
  function goHome() { onHome(); view.flyTo({ x: homeSpot.x, y: homeSpot.y, k: Math.max(now.k, now.width / (map.startSpanDeg * to.perDeg)) }); }

  const isUnder = (p, { left, top }, edge = map.labelPaddingPx) => Boolean(left) && p.x < left + edge && p.y > top - edge;
  // Glides to one point, in the middle of what isn't covered.
  function aim(s, k = now.k) {
    const { left, right, bottom, top } = covered(), end = { x: s.x + right / k / 2, y: s.y + bottom / k / 2, k }; view.setSlack(0);
    const at = view.held(end); if (isUnder({ x: now.width / 2 + (s.x - at.x) * k, y: now.height / 2 + (s.y - at.y) * k }, { left, top })) { view.setSlack(left); end.x -= left / k / 2; }
    view.flyTo(end);
  }

  // Which names there is room for, and on which side of their dots. Worked out a few times a second while the map moves, and drawn every time.
  function layOut({ ctx, close, names, zoom }) {
    const phone = document.documentElement.dataset.layout === 'phone', at = host.getBoundingClientRect(), floats = [view.buttons, ...over()].map((el) => el.getBoundingClientRect()).filter((r) => r.width).map((r) => ({ left: r.left - at.left, right: r.right - at.left, top: r.top - at.top, bottom: r.bottom - at.top })), pen = writer(ctx, map, now.colours);
    const taken = [], used = new Set(), free = (b, room = 0) => b.left >= 0 && b.left + b.w <= now.width && b.top >= 0 && b.top + b.h <= now.height && !floats.some((f) => b.left < f.right && b.left + b.w > f.left && b.top < f.bottom && b.top + b.h > f.top) && !taken.some((t) => b.left - room < t.left + t.w && t.left - room < b.left + b.w && b.top - room < t.top + t.h && t.top - room < b.top + b.h);
    const most = phone ? map.phoneLabels : map.maxLabels, out = [], isBig = (s) => s === homeSpot || s === selected, isPinned = (s) => isBig(s) || s === hovered;
    for (const s of new Set([homeSpot, selected, hovered, ...spots])) {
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
  let few = false; const isTiny = (s, close) => few && !close && s.airport.size === SIZES.at(-1);

  const bend = settings.liveMap.bow, ahead = settings.liveMap.aheadShare, bendOf = (a, b) => Math.hypot(b.x - a.x, b.y - a.y) * bend, along = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t - bendOf(a, b) * t * (1 - t) });
  function line(ctx, points) { ctx.beginPath(); points.forEach((p, i) => { if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); }); }
  function disc(ctx, p, across, colour) { ctx.beginPath(); ctx.arc(p.x, p.y, across / 2, 0, 2 * Math.PI); ctx.fillStyle = colour; ctx.fill(); }

  function paint(ctx, { colours, zoom, names, moving, now: at, width, height }) {
    now.colours = colours; few = fewDots(); const close = zoom >= map.namesFrom, size = close ? dots.closer : 1, px = (name) => parseFloat(colours.value(name)) || 0; ctx.lineCap = ctx.lineJoin = 'round';
    if (night) { line(ctx, night.map(screen)); ctx.closePath(); ctx.fillStyle = colours['map-night']; ctx.fill(); }
    if (reach) { ctx.strokeStyle = colours[view.hasPhoto() ? 'map-label' : 'accent-text']; ctx.lineWidth = dots.edge; ctx.setLineDash([map.reachDashPx, map.reachDashPx]); for (const ring of reach) { line(ctx, ring.map(screen)); ctx.stroke(); } ctx.setLineDash([]); }
    if (routes.length) {
      // Routes bend the same way as on the small maps.
      const thin = px('net-line'), more = px('net-line-more'), dim = Number(colours.value('net-dim')) || 1;
      for (const { a, b, v, look } of routes) { const p = screen(a), q = screen(b), top = Math.min(p.y, q.y) - (bendOf(a, b) * now.k) / 2; if (Math.max(p.x, q.x) < 0 || Math.min(p.x, q.x) > width || top > height || Math.max(p.y, q.y) < 0) continue; ctx.globalAlpha = look === 'dim' ? dim : 1; ctx.strokeStyle = colours[look === 'chosen' ? 'map-dot' : 'route']; ctx.lineWidth = thin + v * more; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.quadraticCurveTo((p.x + q.x) / 2, (p.y + q.y) / 2 - (bendOf(a, b) * now.k) / 2, q.x, q.y); ctx.stroke(); }
      ctx.globalAlpha = 1;
    }
    const seen = []; for (const s of spots) { if (s.hidden || s === homeSpot || isTiny(s, close)) continue; const p = screen(s); if (p.x > -dots.pick && p.y > -dots.pick && p.x < width + dots.pick && p.y < height + dots.pick) seen.push([s, p]); }
    // All the edges at once, and then every kind of airport at once, the biggest on top.
    const discs = (list, more, colour) => { if (!list.length) return; ctx.beginPath(); for (const [s, p] of list) { const r = (dots[s.airport.size] * size + more) / 2; ctx.moveTo(p.x + r, p.y); ctx.arc(p.x, p.y, r, 0, 2 * Math.PI); } ctx.fillStyle = colour; ctx.fill(); };
    discs(seen, dots.edge, colours['map-halo']); for (const kind of [...SIZES].reverse()) for (const near of [false, true]) discs(seen.filter(([s]) => s.airport.size === kind && s.inReach === near), 0, colours[near ? 'map-dot' : 'map-dot-out']);
    if (selected !== homeSpot) { const p = screen(selected); disc(ctx, p, dots.pick + 2 * dots.edge, colours['map-halo']); disc(ctx, p, dots.pick, colours['accent-text']); }
    const h = screen(homeSpot); disc(ctx, h, dots.home + 2 * dots.edge, colours['map-halo']); disc(ctx, h, dots.home, colours.accent); disc(ctx, h, dots.core, colours['accent-ink']);
    drawTrack(ctx, colours, px); drawPlanes(ctx, colours, px, width, height);
    if (stale || at - placedAt > map.moves.labelMs || !moving) { if (stale || placed.at !== [now.x, now.y, now.k, names.length, close].join()) { placed = layOut({ ctx, close, names, zoom }); placed.at = [now.x, now.y, now.k, names.length, close].join(); } placedAt = at; stale = false; }
    const pen = writer(ctx, map, colours); for (const n of placed) { const p = screen(n); pen.write(n.text, p.x + n.dx, p.y, n); }
  }
  function drawPlanes(ctx, colours, px, width, height) {
    planes = []; if (!flying.length) return; const halo = px('sky-halo') || dots.edge, dim = parseFloat(colours.value('sky-dim')) / 100 || 1, edge = map.hitPx;
    // With planeSize, aircraft are smaller when more of the map shows.
    const size = planeSize ? clamp((now.k * to.perDeg) / planeSize.fullAtPx, planeSize.least, planeSize.most) || 1 : 1;
    const looks = new Map(); for (const f of flying) {
      const p = screen(f); if (p.x < -edge || p.y < -edge || p.x > width + edge || p.y > height + edge) continue;
      planes.push({ id: f.id, x: p.x, y: p.y }); const faint = f.dim ? dim : 1; if (ctx.globalAlpha !== faint) ctx.globalAlpha = faint; if (!looks.has(f.look)) looks.set(f.look, stamps.of(now.ratio, { shape: f.shape ?? settings.liveMap.craft, colour: colours[f.other ? 'map-dot' : 'live'], edge: colours['map-halo'], halo, size: size * (f.big ?? 1) })); stamps.put(ctx, now.ratio, looks.get(f.look), p, f.turn);
    }
    ctx.globalAlpha = 1; stamps.done(ctx, now.ratio);
  }
  // One flight's line: solid as far as it has come, and from there two thin edges with nothing between them.
  function drawTrack(ctx, colours, px) {
    if (!track) return; const { a, b, share, points, halfPx, other } = track, part = (from, until) => Array.from({ length: points + 1 }, (_, i) => screen(along(a, b, from + ((until - from) * i) / points))), rest = part(share, 1);
    const side = (way) => rest.map((p, i) => { const q = rest[Math.max(0, i - 1)], r = rest[Math.min(rest.length - 1, i + 1)], long = Math.hypot(r.x - q.x, r.y - q.y) || 1; return { x: p.x - (way * halfPx * (r.y - q.y)) / long, y: p.y + (way * halfPx * (r.x - q.x)) / long }; });
    ctx.strokeStyle = colours[other ? 'map-dot' : 'live']; ctx.lineWidth = px('sky-edge') || 1; line(ctx, [...side(1), ...side(-1).reverse()]); ctx.closePath(); ctx.stroke(); ctx.lineWidth = 2 * halfPx; line(ctx, part(0, share)); ctx.stroke();
  }

  const nearest = (list, px, py, reachPx) => list.reduce((best, p) => { const gap = Math.hypot(p.x - px, p.y - py); return gap < best.gap ? { p, gap } : best; }, { gap: reachPx }).p;
  const airportAt = (px, py, reachPx) => nearest(spots.filter((s) => !s.hidden).map((s) => ({ s, ...screen(s) })), px, py, reachPx)?.s;
  const planeAt = (px, py, reachPx) => (onPlane ? nearest(planes, px, py, reachPx) : undefined);
  function press(px, py, reachPx) { const plane = planeAt(px, py, reachPx); if (plane) { onPlane(plane.id); return true; } const s = airportAt(px, py, reachPx); if (s) onSelect(s.airport); return Boolean(s); }
  function point(px, py, reachPx) { const plane = planeAt(px, py, reachPx), s = plane ? null : airportAt(px, py, reachPx) ?? null; if (s !== hovered) { hovered = s; onHover?.(s?.airport ?? null, s && screen(s)); redraw(); } return Boolean(plane || s); }

  // Moves and zooms so these places fill the map.
  function fit(codes, marginPx = settings.liveMap.marginPx, at = false) {
    fitTo = [codes, marginPx]; if (!now.width) return; const list = codes.map(spotOf), xs = list.map((s) => s.x), ys = list.map((s) => s.y), [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], room = 2 * marginPx;
    view.flyTo({ x: (left + right) / 2, y: (top + bottom) / 2, k: Math.min(now.width / (settings.liveMap.fitDeg * to.perDeg), (now.width - room) / Math.max(1, right - left), (now.height - room) / Math.max(1, bottom - top)), now: at });
  }
  view.start({
    moved: onView,
    sized(first) {
      if (!first) { stale = true; return; } now.k = whole ? view.smallest() : now.width / (map.startSpanDeg * to.perDeg); Object.assign(now, { x: homeSpot.x, y: homeSpot.y + covered().bottom / now.k / 2 });
      if (from) Object.assign(now, { x: to.x(to.unwrap(from.lon)), y: to.y(from.lat), k: now.width / (from.span * to.perDeg) }); if (fitTo) fit(...fitTo, true);
    },
  });
  // Without canReach, only which airports are hidden has changed.
  function sortSpots(canReach) { if (canReach) for (const s of spots) s.inReach = canReach(s.airport); spots.sort(byImportance); redraw(); }
  const ends = (f) => ({ ...f, a: spotOf(f.from), b: spotOf(f.to) });

  return {
    select(iata, { move = false } = {}) {
      selected = spotOf(iata) ?? homeSpot; if (!now.width) return; const p = screen(selected), edge = map.labelPaddingPx, lies = covered();
      if (move && (p.x < edge || p.y < edge || p.x > now.width - lies.right - edge || p.y > now.height - lies.bottom - edge || isUnder(p, lies))) aim(selected); redraw();
    },
    setSatellite: view.setPhoto,
    // Shades every place where the Sun is down.
    setSun(sun) {
      const pad = map.startSpanDeg, dark = sun.lat > 0 ? 2 * map.heightPx : -map.heightPx; night = [{ x: to.x(map.west - pad), y: dark }];
      for (let lon = map.west - pad; lon <= map.east + pad; lon += map.nightStepDeg) night.push({ x: to.x(lon), y: to.y(duskLatitude(lon, sun)) }); night.push({ x: to.x(map.east + pad), y: dark }); view.draw();
    },
    // The line an aircraft can just reach from home. It may circle a pole, so it stays open and repeats all the way round.
    setReach(km, canReach) {
      const start = { lat: home.lat, lon: to.unwrap(home.lon) }, ring = [];
      for (let i = 0, last = start.lon; i <= map.ringPoints; i++) { const p = pointAt(start, (i * 360) / map.ringPoints, km, astro); if (i) p.lon += Math.round((last - p.lon) / 360) * 360; last = p.lon; ring.push(p); }
      reach = [-360, 0, 360].map((shift) => ring.map((p) => ({ x: to.x(p.lon + shift), y: to.y(p.lat) }))); sortSpots(canReach);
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
      for (const s of spots) s.side = list.reduce((sum, r) => sum + (r.from === s.airport.iata ? spotOf(r.to).x - s.x : r.to === s.airport.iata ? spotOf(r.from).x - s.x : 0), 0) > 0 ? -1 : 1; routes = list.map(ends); redraw();
    },
    // Aircraft in the air: { from, to, share } with how far along each one is. id is what onPlane is told, other is for another airline's, dim draws it faint, shape is a drawing with its nose to the right, and big is how much larger than the others to draw it.
    setFlying(list) { flying = list.map((f) => { const [a, b] = [spotOf(f.from), spotOf(f.to)], p = along(a, b, f.share), q = along(a, b, Math.min(1, f.share + ahead)); return { ...f, look: `${f.shape} ${f.other} ${f.big}`, x: p.x, y: p.y, turn: Math.atan2(q.y - p.y, q.x - p.x) }; }); view.draw(); },
    // The line of one flight: { from, to, share, halfPx, points, other }, or null for none.
    setTrack(next) { track = next && ends(next); view.draw(); },
    // Moves the map so one aircraft is in the middle of what isn't covered.
    follow({ from: a, to: b, share }) { aim(along(spotOf(a), spotOf(b), share)); },
    fit, focus: () => view.pad.focus({ preventScroll: true }),
    // For when something was opened or shut over the map.
    refresh: redraw, destroy: view.destroy,
  };
}

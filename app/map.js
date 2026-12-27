// The map: satellite picture, night shade, airports, and how far an aircraft reaches.
// It only draws. Distances and the Sun come from sim/geo.js.
import { esc, icon } from './dom.js';
import { pointAt, duskLatitude } from '../sim/geo.js';

const SIZES = ['large', 'medium', 'small'];
const DOT_GROUPS = SIZES.flatMap((size) => [`${size} out`, `${size} in`]).reverse();
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const longest = (airport) => airport.runways.reduce((most, r) => Math.max(most, r.lengthM ?? 0), 0);
// "Cebu City/Lapu-Lapu City" is too long for a map, so labels stop at the first bracket, slash or comma, and leave out "Airport".
export const shortName = (airport) => (airport.city || airport.name).split(/\s*(?:[(\/,]| - | airport\b)/i)[0];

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
// Only while the page is still the one in the address, so it never gets in the way of leaving. from is where the page was told to start, if it was.
export function placeKeeper(page, from) {
  let untouched = from ? '' : null;
  return (map, open) => { const { lat, lon, span } = map.place(), here = [lat, lon, span].map((n) => n.toFixed(2)).join(); untouched ??= here; if (location.hash.slice(1).split('/')[0] === page) history.replaceState(null, '', open || here !== untouched ? `#${page}/${encodeURIComponent(open || '-')}/${here}` : `#${page}`); };
}

// covered says how much of the map's right and bottom something lies over, and how far a list lies over its left, from top down, so what is chosen never ends up underneath. over is what floats on the map, so no name is written half under it. whole starts with as much of the map as fits, and from starts where place() said it was: { lat, lon, span }.
export function createMap(host, { settings, outline, astro, airports, home, onSelect, onHome = () => onSelect(home), onPlane, planeSize, onHover, onView, covered = () => ({ right: 0, bottom: 0 }), over = () => [], whole = false, from = null }) {
  const map = settings.map, to = projection(map);
  const spots = airports.map((airport) => ({ airport, x: to.x(to.unwrap(airport.lon)), y: to.y(airport.lat), name: shortName(airport), inReach: true, hidden: false }));
  // Labels go to the biggest airports first, and to those in reach before those that are not.
  const byImportance = (a, b) => SIZES.indexOf(a.airport.size) - SIZES.indexOf(b.airport.size) || b.inReach - a.inReach || longest(b.airport) - longest(a.airport);
  const byCode = new Map(spots.map((s) => [s.airport.iata, s])), spotOf = (iata) => byCode.get(iata);
  const homeSpot = spotOf(home.iata);
  const view = { x: homeSpot.x, y: homeSpot.y, k: 0 };
  let width = 0, height = 0, selected = homeSpot, hovered = null, glide = 0, frame = 0, flying = [], planes = [], track = null, fitTo = null, seen = '';

  host.innerHTML = `<svg class="map-svg" tabindex="0" role="application" aria-label="Map of airports. Arrow keys move it, plus and minus zoom, Home returns to your home airport. Use the airport search to choose an airport.">
      <g class="map-world">
        <g class="map-drawn"><path class="map-land" d="${outline.land}"/><path class="map-state" d="${outline.states}"/><path class="map-border" d="${outline.countries}"/></g>
        <image class="map-photo" width="${map.widthPx}" height="${map.heightPx}" preserveAspectRatio="none"/>
        <path class="map-night"/><path class="map-reach"/><g class="map-routes"></g>
        ${DOT_GROUPS.map((g) => `<path class="map-dot edge ${g}"/><path class="map-dot ${g}"/>`).join('')}
        <path class="map-pick edge"/><path class="map-pick"/><path class="map-home edge"/><path class="map-home"/><path class="map-home core"/>
      </g><g class="map-track"></g><g class="map-planes"></g><g class="map-labels" aria-hidden="true"></g></svg>
    <div class="map-buttons"><button type="button" data-do="in" aria-label="Zoom in" title="Zoom in">${icon('add')}</button><button type="button" data-do="out" aria-label="Zoom out" title="Zoom out">${icon('minus')}</button><button type="button" data-do="home" aria-label="Go to home airport" title="Go to home airport">${icon('locate-fixed')}</button></div>`;
  const svg = host.querySelector('svg'), world = host.querySelector('.map-world'), labels = host.querySelector('.map-labels');
  const put = (selector, d) => host.querySelectorAll(selector).forEach((path) => path.setAttribute('d', d));
  const dot = (s) => `M${s.x} ${s.y}h0`;

  const smallest = () => Math.max(width / map.widthPx, height / map.heightPx);
  const largest = () => Math.max(smallest(), width / (map.minSpanDeg * to.perDeg));
  // What is covered can move past the map's edge, so the last of the map can still be seen beside it. Past the left edge only when what was chosen would be under the list.
  let slack = 0;
  function held({ x, y }) {
    const halfW = width / view.k / 2, halfH = height / view.k / 2, { right, bottom } = covered();
    return { x: clamp(x, halfW - slack / view.k, map.widthPx - halfW + right / view.k), y: clamp(y, halfH, map.heightPx - halfH + bottom / view.k) };
  }
  const isUnder = (p, { left, top }, edge = map.labelPaddingPx) => Boolean(left) && p.x < left + edge && p.y > top - edge;
  // Glides to one point, in the middle of what isn't covered.
  function aim(s) {
    const { left, right, bottom, top } = covered(), to = { x: s.x + right / view.k / 2, y: s.y + bottom / view.k / 2 }; slack = 0;
    const at = held(to); if (isUnder({ x: width / 2 + (s.x - at.x) * view.k, y: height / 2 + (s.y - at.y) * view.k }, { left, top })) { slack = left; to.x -= left / view.k / 2; }
    glideTo(to);
  }
  function settle() {
    view.k = clamp(view.k, smallest(), largest());
    Object.assign(view, held(view)); if (!covered().left) slack = 0;
  }
  const screen = (s) => ({ x: width / 2 + (s.x - view.x) * view.k, y: height / 2 + (s.y - view.y) * view.k });

  function drawLabels() {
    const phone = document.documentElement.dataset.layout === 'phone';
    const at = host.getBoundingClientRect(), floats = [host.querySelector('.map-buttons'), ...over()].map((el) => el.getBoundingClientRect()).filter((r) => r.width).map((r) => ({ left: r.left - at.left, right: r.right - at.left, top: r.top - at.top, bottom: r.bottom - at.top }));
    const underneath = (b, w) => floats.some((f) => b.left < f.right && b.left + w > f.left && b.top < f.bottom && b.top + map.labelPx > f.top);
    const most = phone ? map.phoneLabels : map.maxLabels, taken = [], names = new Set(), out = [];
    for (const s of new Set([homeSpot, selected, hovered, ...spots])) {
      if (!s) continue;
      if (s.hidden && s !== homeSpot && s !== selected) continue;
      const pinned = s === homeSpot || s === selected || s === hovered;
      if (out.length >= most && !pinned) break;
      const p = screen(s);
      if (p.x < 0 || p.y < 0 || p.x > width || p.y > height) continue;
      const text = names.has(s.name) ? `${s.name} ${s.airport.iata}` : s.name;
      const w = text.length * map.labelCharPx, h = map.labelPx;
      // The home and chosen markers are bigger, so their labels stand further off.
      const gap = map.labelPaddingPx * (s === homeSpot || s === selected ? 1 + 1 / 2 : 1);
      const box = [s.side ?? 1, -(s.side ?? 1)].map((side) => ({ side, left: side > 0 ? p.x + gap : p.x - gap - w, top: p.y - h / 2 }))
        .find((b) => b.left >= 0 && b.left + w <= width && b.top >= 0 && !underneath(b, w) && !taken.some((t) => b.left < t.left + t.w && t.left < b.left + w && b.top < t.top + h && t.top < b.top + h));
      if (!box) continue;
      taken.push({ ...box, w });
      names.add(s.name);
      out.push(`<text x="${p.x + box.side * gap}" y="${p.y}" text-anchor="${box.side > 0 ? 'start' : 'end'}" class="${pinned ? 'pinned' : ''} ${s.inReach ? '' : 'out'}">${esc(text)}</text>`);
    }
    labels.innerHTML = out.join('');
  }

  function draw() {
    frame = 0;
    if (!width) return;
    settle();
    world.setAttribute('transform', `translate(${width / 2 - view.x * view.k} ${height / 2 - view.y * view.k}) scale(${view.k})`);
    drawLabels(); drawPlanes(); const spot = [view.x, view.y, view.k, width, height].join(); if (spot !== seen) { seen = spot; onView?.(); }
    host.querySelector('[data-do="in"]').disabled = view.k >= largest();
    host.querySelector('[data-do="out"]').disabled = view.k <= smallest();
  }
  // Routes bend the same way as on the dashboard's live map. A plane is part of the way along its bend, pointing where it is going.
  const { bow, craft, aheadShare } = settings.liveMap, bendOf = (a, b) => Math.hypot(b.x - a.x, b.y - a.y) * bow;
  const bent = (a, b) => `M${a.x} ${a.y}Q${(a.x + b.x) / 2} ${(a.y + b.y) / 2 - bendOf(a, b) / 2} ${b.x} ${b.y}`, along = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t - bendOf(a, b) * t * (1 - t) });
  function drawPlanes() {
    planes = []; drawTrack();
    // With planeSize, aircraft are smaller when more of the map shows.
    const size = planeSize ? clamp((view.k * to.perDeg) / planeSize.fullAtPx, planeSize.least, planeSize.most) || 1 : 1, scaled = (big) => (size * big === 1 ? '' : ` scale(${size * big})`);
    host.querySelector('.map-planes').innerHTML = flying.map(({ from, to: end, share, id, cls = '', shape = craft, big = 1 }) => {
      const [a, b] = [spotOf(from), spotOf(end)], p = screen(along(a, b, share)); if (p.x < -map.hitPx || p.y < -map.hitPx || p.x > width + map.hitPx || p.y > height + map.hitPx) return '';
      const q = screen(along(a, b, Math.min(1, share + aheadShare))); planes.push({ id, ...p }); return `<path class="${cls}" transform="translate(${p.x} ${p.y}) rotate(${(Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI})${scaled(big)}" d="${shape}"/>`;
    }).join('');
  }
  // One flight's line: solid as far as it has come, and from there two thin edges with nothing between them.
  function drawTrack() {
    const box = host.querySelector('.map-track'); if (!track) { box.innerHTML = ''; return; }
    const [a, b] = [spotOf(track.from), spotOf(track.to)], line = (from, until) => Array.from({ length: track.points + 1 }, (_, i) => screen(along(a, b, from + ((until - from) * i) / track.points)));
    const text = (list) => list.map((p) => `${p.x} ${p.y}`).join('L'), ahead = line(track.share, 1);
    const edge = (side) => ahead.map((p, i) => { const q = ahead[Math.max(0, i - 1)], r = ahead[Math.min(ahead.length - 1, i + 1)], long = Math.hypot(r.x - q.x, r.y - q.y) || 1; return { x: p.x - (side * track.halfPx * (r.y - q.y)) / long, y: p.y + (side * track.halfPx * (r.x - q.x)) / long }; });
    box.innerHTML = `<path class="is-ahead ${track.cls ?? ''}" d="M${text(edge(1))}L${text(edge(-1).reverse())}Z"/><path class="is-flown ${track.cls ?? ''}" style="--w:${2 * track.halfPx}" d="M${text(line(0, track.share))}"/>`;
  }
  // The aircraft closest to a point, if the page wants to know about them.
  const nearestPlane = (px, py, reachPx) => (onPlane ? planes : []).reduce((best, p) => { const gap = Math.hypot(p.x - px, p.y - py); return gap < best.gap ? { id: p.id, gap } : best; }, { gap: reachPx }).id;
  // Moves and zooms so these places fill the map.
  function fit(codes, marginPx = settings.liveMap.marginPx) {
    fitTo = [codes, marginPx]; if (!width) return;
    const list = codes.map(spotOf), xs = list.map((s) => s.x), ys = list.map((s) => s.y), [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], room = 2 * marginPx;
    Object.assign(view, { x: (left + right) / 2, y: (top + bottom) / 2, k: Math.min(largest(), (width - room) / Math.max(1, right - left), (height - room) / Math.max(1, bottom - top)) }); redraw();
  }
  const redraw = () => { frame ||= requestAnimationFrame(draw); };
  const stopGlide = () => { cancelAnimationFrame(glide); glide = 0; };

  // Zoom while keeping the point under the pointer where it is.
  function zoomAt(factor, px = width / 2, py = height / 2) {
    stopGlide();
    const before = view.k, dx = px - width / 2, dy = py - height / 2;
    view.k = clamp(before * factor, smallest(), largest());
    view.x += dx / before - dx / view.k;
    view.y += dy / before - dy / view.k;
    redraw();
  }
  function glideTo(target) {
    stopGlide();
    const lasts = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : parseFloat(getComputedStyle(host).getPropertyValue('--slow')) || 0;
    const from = { ...view }, began = performance.now();
    const step = (now) => {
      const t = lasts ? clamp((now - began) / lasts, 0, 1) : 1, ease = 1 - (1 - t) ** 2;
      view.x = from.x + (target.x - from.x) * ease;
      view.y = from.y + (target.y - from.y) * ease;
      draw();
      glide = t < 1 ? requestAnimationFrame(step) : 0;
    };
    glide = requestAnimationFrame(step);
  }

  function nearestTo(px, py, reachPx) {
    let best = null, gap = reachPx;
    for (const s of spots) { if (s.hidden) continue; const p = screen(s), d = Math.hypot(p.x - px, p.y - py); if (d < gap) { best = s; gap = d; } }
    return best;
  }
  function select(iata, { move = false } = {}) {
    selected = spotOf(iata) ?? homeSpot;
    put('.map-pick', selected === homeSpot ? '' : dot(selected));
    const p = screen(selected), edge = map.labelPaddingPx, over = covered();
    if (move && (p.x < edge || p.y < edge || p.x > width - over.right - edge || p.y > height - over.bottom - edge || isUnder(p, over))) aim(selected); else redraw();
  }

  // Mouse, pen and touch: one pointer drags, two pinch, and a press that does not move picks an airport.
  const pointers = new Map();
  let moved = false, start = null;
  const local = (e) => { const box = svg.getBoundingClientRect(); return { x: e.clientX - box.left, y: e.clientY - box.top }; };
  const spread = () => { const [a, b] = [...pointers.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, gap: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; };
  const hitSize = (e) => (e.pointerType === 'touch' ? map.touchHitPx : map.hitPx);
  const hover = (s) => { if (s !== hovered) { hovered = s; svg.classList.toggle('over', Boolean(s)); onHover?.(s?.airport ?? null, s && screen(s)); redraw(); } };
  function down(e) {
    if (e.button) return;
    stopGlide();
    svg.classList.add('by-pointer'); // hides the keyboard outline until a key is used
    svg.setPointerCapture(e.pointerId);
    if (!pointers.size) { moved = false; start = local(e); }
    pointers.set(e.pointerId, local(e));
    if (pointers.size > 1) moved = true;
  }
  function move(e) {
    const now = local(e);
    if (!pointers.has(e.pointerId)) { if (e.pointerType !== 'touch') { const plane = nearestPlane(now.x, now.y, hitSize(e)); hover(plane === undefined ? nearestTo(now.x, now.y, hitSize(e)) : null); if (plane !== undefined) svg.classList.add('over'); else if (!hovered) svg.classList.remove('over'); } return; }
    if (!moved && Math.hypot(now.x - start.x, now.y - start.y) < map.dragThresholdPx) return;
    if (pointers.size > 2) return;
    moved = true;
    hover(null);
    svg.classList.add('dragging');
    const before = pointers.get(e.pointerId), pinch = pointers.size === 2 ? spread() : null;
    pointers.set(e.pointerId, now);
    const after = pinch ? spread() : now, from = pinch ?? before;
    view.x -= (after.x - from.x) / view.k;
    view.y -= (after.y - from.y) / view.k;
    if (pinch) zoomAt(after.gap / pinch.gap, after.x, after.y);
    redraw();
  }
  function up(e) {
    if (!pointers.delete(e.pointerId) || pointers.size) return;
    svg.classList.remove('dragging');
    if (moved || e.type === 'pointercancel') return;
    const at = local(e), plane = nearestPlane(at.x, at.y, hitSize(e)); if (plane !== undefined) { onPlane(plane); return; }
    const hit = nearestTo(at.x, at.y, hitSize(e));
    if (hit) onSelect(hit.airport);
  }
  function wheel(e) {
    const factor = map.wheelStep ** clamp(e.deltaMode ? -Math.sign(e.deltaY) : -e.deltaY / 100, -1, 1);
    // Fully zoomed out, the wheel scrolls the page again, so the map never traps it.
    if (!e.deltaY || (factor < 1 ? view.k <= smallest() : view.k >= largest())) return;
    e.preventDefault();
    const at = local(e);
    zoomAt(factor, at.x, at.y);
  }
  const goHome = () => { onHome(); glideTo(homeSpot); };
  function key(e) {
    svg.classList.remove('by-pointer');
    const pan = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (pan) { stopGlide(); view.x += (pan[0] * width * map.panShare) / view.k; view.y += (pan[1] * height * map.panShare) / view.k; redraw(); }
    else if (e.key === '+' || e.key === '=') zoomAt(map.zoomStep);
    else if (e.key === '-') zoomAt(1 / map.zoomStep);
    else if (e.key === 'Home') goHome();
    else return;
    e.preventDefault();
  }
  svg.addEventListener('pointerdown', down);
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerup', up);
  svg.addEventListener('pointercancel', up);
  svg.addEventListener('pointerleave', () => hover(null));
  svg.addEventListener('wheel', wheel, { passive: false });
  svg.addEventListener('keydown', key);
  svg.addEventListener('blur', () => svg.classList.remove('by-pointer'));
  host.querySelector('.map-buttons').addEventListener('click', (e) => {
    const what = e.target.closest('button')?.dataset.do;
    if (what === 'home') goHome(); else if (what) zoomAt(what === 'in' ? map.zoomStep : 1 / map.zoomStep);
  });
  const watcher = new ResizeObserver(() => {
    const first = !width;
    width = host.clientWidth; height = host.clientHeight;
    if (!width) return;
    if (first) { view.k = whole ? smallest() : width / (map.startSpanDeg * to.perDeg); view.y += covered().bottom / view.k / 2; if (from) Object.assign(view, { x: to.x(to.unwrap(from.lon)), y: to.y(from.lat), k: width / (from.span * to.perDeg) }); }
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    if (first && fitTo) fit(...fitTo);
    draw();
  });
  // Without canReach, only which airports are hidden has changed.
  function drawDots(canReach) {
    if (canReach) for (const s of spots) s.inReach = canReach(s.airport);
    spots.sort(byImportance);
    for (const group of DOT_GROUPS) {
      const [size, where] = group.split(' ');
      put(`.map-dot.${size}.${where}`, spots.filter((s) => s !== homeSpot && !s.hidden && s.airport.size === size && s.inReach === (where === 'in')).map(dot).join(''));
    }
    redraw();
  }
  labels.style.fontSize = `${map.labelPx}px`;
  put('.map-home', dot(homeSpot));
  watcher.observe(host);

  return {
    select,
    setSatellite(on) {
      const picture = host.querySelector('.map-photo');
      if (on && !picture.hasAttribute('href')) picture.setAttribute('href', map.image);
      host.classList.toggle('is-satellite', on);
    },
    // Shades every place where the Sun is down.
    setSun(sun) {
      const pad = map.startSpanDeg, points = [], dark = sun.lat > 0 ? 2 * map.heightPx : -map.heightPx;
      for (let lon = map.west - pad; lon <= map.east + pad; lon += map.nightStepDeg) points.push(`${to.x(lon)} ${to.y(duskLatitude(lon, sun))}`);
      put('.map-night', `M${to.x(map.west - pad)} ${dark}L${points.join('L')}L${to.x(map.east + pad)} ${dark}Z`);
    },
    // The line an aircraft can just reach from home. It may circle a pole, so it stays open and repeats all the way round.
    setReach(km, canReach) {
      const from = { lat: home.lat, lon: to.unwrap(home.lon) }, line = [];
      for (let i = 0, last = from.lon; i <= map.ringPoints; i++) {
        const p = pointAt(from, (i * 360) / map.ringPoints, km, astro);
        if (i) p.lon += Math.round((last - p.lon) / 360) * 360;
        last = p.lon;
        line.push(p);
      }
      const d = [-360, 0, 360].map((shift) => `M${line.map((p) => `${to.x(p.lon + shift)} ${to.y(p.lat)}`).join('L')}`).join('');
      put('.map-reach', d);
      drawDots(canReach);
    },
    // Shows only the airports a test lets through. The home and the chosen one always stay.
    setShown(test) { for (const s of spots) s.hidden = !test(s.airport); drawDots(); },
    // Where the map is: its middle, and how many degrees across it shows.
    place: () => ({ lat: to.lat(view.y), lon: to.lon(view.x), span: width / (view.k * to.perDeg) }),
    // The airports on screen now, leaving out hidden ones.
    inView: () => { const { right, bottom } = covered(); return spots.filter((s) => { if (s.hidden) return false; const p = screen(s); return p.x >= 0 && p.y >= 0 && p.x <= width - right && p.y <= height - bottom; }).map((s) => s.airport); },
    // Draws the airports without a line for how far an aircraft reaches.
    showAirports: () => drawDots(() => true),
    // Lines between airports: { from, to, v, cls }. v is how thick, from 0 to 1.
    setRoutes(list) {
      // A label goes on the side its routes don't leave from, so the lines don't run through it.
      for (const s of spots) s.side = list.reduce((sum, r) => sum + (r.from === s.airport.iata ? spotOf(r.to).x - s.x : r.to === s.airport.iata ? spotOf(r.from).x - s.x : 0), 0) > 0 ? -1 : 1;
      redraw(); host.querySelector('.map-routes').innerHTML = list.map(({ from, to: end, v, cls = '' }) => `<path class="map-route ${cls}" style="--v:${v}" d="${bent(spotOf(from), spotOf(end))}"/>`).join('');
    },
    // Aircraft in the air: { from, to, share } with how far along each one is. id is what onPlane is told, cls is a class to draw it with, shape is a drawing with its nose to the right, and big is how much larger than the others to draw it.
    setFlying(list) { flying = list; drawPlanes(); },
    // The line of one flight: { from, to, share, halfPx, points, cls }, or null for none. It is drawn with the aircraft, so call setFlying after it.
    setTrack(next) { track = next; },
    // Moves the map so one aircraft is in the middle of what isn't covered.
    follow({ from, to: end, share }) { aim(along(spotOf(from), spotOf(end), share)); },
    fit,
    // For when something was opened or shut over the map.
    refresh: redraw,
    destroy() { watcher.disconnect(); stopGlide(); cancelAnimationFrame(frame); },
  };
}

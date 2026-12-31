// The small map inside a page: some airports, the lines between them and what is in the air. It starts with everything in view, and can be moved and zoomed like the big ones (app/map-view.js).
import { placeName } from './dom.js';
import { projection } from './map.js';
import { createStamps, writer } from './map-marks.js';
import { roundOf } from './map-round.js';
import { frameOf } from './map-ground.js';
import { createView } from './map-view.js';

// open is a page a press on nothing in particular leads to. It is told where the map is, if it has been moved.
export function createLiveMap(host, { settings }, { open } = {}) {
  const rules = settings.liveMap, map = settings.map, to = projection(map), frame = frameOf(map), round = roundOf(map), stamps = createStamps(map); let last = null, middle = null, own = false, showing = '', planes = [], pointed = null;
  const view = createView(host, { settings, small: true, wholeName: 'Show Everything', wholeIcon: 'maximize', label: 'Map', whole: () => { own = false; view.flyTo(fitted()); }, paint, press, point, keep }), now = view.view, { screen, lay, copies } = view;
  const flat = (a) => ({ x: to.x(to.unwrap(a.lon)), y: to.y(a.lat) }), along = (a, b, t) => { const p = flat(a), q = round.short(p, flat(b)); return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t - Math.hypot(q.x - p.x, q.y - p.y) * rules.bow * t * (1 - t) }; };

  // Close enough to fill the space, but never so close that one airport fills the map.
  function fitted() {
    const spots = last.places.map(flat), xs = round.together(spots.map((p) => p.x)), ys = spots.map((p) => p.y), [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return { x: (left + right) / 2, y: (top + bottom) / 2, k: Math.min((now.width - 2 * rules.marginPx) / Math.max(1, right - left), (now.height - 2 * rules.marginPx) / Math.max(1, bottom - top), now.width / (rules.minSpanDeg * to.perDeg)) };
  }
  function place() { if (!last || !now.width) return; middle = fitted(); view.setLimits({ smallest: Math.min(middle.k, Math.max(now.width / map.widthPx, now.height / map.heightPx)) }); middle.k = view.clampK(middle.k); Object.assign(middle, view.held(middle)); if (!own) view.flyTo({ ...middle, now: true }); }

  function paint(ctx, { colours, names, moving, zoom, width, height }) {
    planes = []; if (!last) return; const { places, routes, flying } = last, dotted = rules.dotted && colours.value('route-dots').split(' ').map(Number), px = (name) => parseFloat(colours.value(name)) || 1; ctx.lineCap = ctx.lineJoin = 'round';
    const line = (a, b, share) => { const from = along(a, b, 0).x, until = along(a, b, share).x; for (const by of copies(Math.min(from, until), Math.max(from, until))) { ctx.beginPath(); for (let i = 0; i <= rules.curvePoints; i++) { const p = lay(along(a, b, (share * i) / rules.curvePoints), by); if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); } ctx.stroke(); } };
    ctx.strokeStyle = colours[dotted ? 'accent' : 'route']; ctx.lineWidth = dotted ? px('route-line') : 1; if (dotted) ctx.setLineDash(dotted); for (const [a, b] of routes) line(a, b, 1); ctx.setLineDash([]);
    ctx.strokeStyle = colours.live; ctx.lineWidth = map.dots.small; for (const f of flying) line(f.from, f.to, f.share);
    const dots = places.map((a) => screen(flat(a))), near = rules.dotPx; for (const p of dots) { ctx.beginPath(); ctx.arc(p.x, p.y, near, 0, 2 * Math.PI); ctx.fillStyle = colours.accent; ctx.fill(); ctx.lineWidth = map.dots.edge; ctx.strokeStyle = colours.land; ctx.stroke(); }
    for (const f of flying) { const is = along(f.from, f.to, f.share), by = round.near(is.x, now.x) - is.x, p = lay(is, by), q = lay(along(f.from, f.to, Math.min(1, f.share + rules.aheadShare)), by); planes.push({ ...p, f }); stamps.put(ctx, now.ratio, stamps.of(now.ratio, { shape: rules.craft, colour: colours[pointed === f.name && f.href ? 'map-label' : 'live'], edge: colours.land, halo: map.dots.small / 2, px: rules.craft.half }), p, Math.atan2(q.y - p.y, q.x - p.x)); } stamps.done(ctx, now.ratio);
    const pen = writer(ctx, map, colours), taken = [], h = rules.codeHeightPx, gap = rules.codeGapPx, clear = (o) => o.x > 0 && o.x + o.w < width && !taken.some((t) => o.x < t.x + t.w + near && t.x < o.x + o.w + near && Math.abs(t.y - o.y) < h) && !dots.some((d) => d.x > o.x - near && d.x < o.x + o.w + near && Math.abs(d.y - o.y) < h / 2);
    places.forEach((a, i) => {
      const p = dots[i], w = pen.width(a.iata, 'code'); if (p.x < 0 || p.y < 0 || p.x > width || p.y > height) return;
      // Where codes would run into each other, the later one is left out. Pointing at its dot still says which airport it is.
      const spot = [{ x: p.x + gap, y: p.y }, { x: p.x - gap - w, y: p.y }, { x: p.x - w / 2, y: p.y + h }, { x: p.x - w / 2, y: p.y - h }].map((o) => ({ ...o, w })).find(clear); if (spot) { taken.push(spot); pen.write(a.iata, spot.x, spot.y, { look: 'code' }); }
    });
    const order = Object.keys(map.placePx), said = new Set(places.map((a) => a.iata)); let left = map.placeNamesPhone;
    for (const n of [...names].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.rank - b.rank)) { if (!left) break; if (said.has(n.name)) continue; const p = screen({ x: (n.x - frame.left) / frame.across, y: (n.y - frame.top) / frame.down }), w = pen.width(n.name, n.kind), o = { x: p.x - w / 2, y: p.y, w }; if (p.y < h || p.y > height - h || !clear(o)) continue; said.add(n.name); taken.push(o); left -= 1; pen.write(n.name, p.x, p.y, { look: n.kind, align: 'center' }); }
  }
  const closest = (list, px, py, reach) => list.reduce((best, p) => { const gap = Math.hypot(p.x - px, p.y - py); return gap < best.gap ? { p, gap } : best; }, { gap: reach }).p, planeAt = (px, py, reach) => closest(planes.filter((p) => p.f.href), px, py, Math.max(reach, rules.pressPx))?.f;
  // The keyboard has the same flights in the lists.
  function press(px, py, reach) {
    const f = planeAt(px, py, reach); if (f) { location.hash = f.href; return true; } if (!open) return false;
    location.hash = own ? `${open}/-/${[to.lat(now.y), to.lon(now.x), now.width / (now.k * to.perDeg)].map((n) => n.toFixed(2)).join()}` : open; return true;
  }
  // Plus goes in on the airport closest to the middle.
  function keep() { if (!last) return null; const mid = { x: now.width / 2, y: now.height / 2 }, on = last.places.map((a) => screen(flat(a))).filter((p) => p.x > 0 && p.y > 0 && p.x < now.width && p.y < now.height); return closest(on, mid.x, mid.y, Infinity) ?? null; }
  function point(px, py, reach) { const f = planeAt(px, py, reach), a = !f && last ? last.places.find((x) => { const p = screen(flat(x)); return Math.hypot(p.x - px, p.y - py) < reach; }) : null; if (pointed !== (f?.name ?? null)) { pointed = f?.name ?? null; view.draw(); } view.pad.title = f ? f.name : a ? (a.name && a.iata !== a.name ? `${placeName(a)}, ${a.iata}` : a.iata) : ''; return Boolean(f || (open && px >= 0)); }

  // Going back to everything is only offered once the map has been moved.
  const back = view.buttons.querySelector('[data-do="whole"]'), isMoved = () => Boolean(middle) && (Math.hypot(now.x - round.near(middle.x, now.x), now.y - middle.y) * now.k > 1 || Math.abs(now.k / middle.k - 1) > map.moves.nearEnough); back.hidden = true;
  view.start({ sized: place, moved() { own = isMoved(); if (back.hidden !== own) return; if (!own && back === document.activeElement) view.pad.focus({ preventScroll: true }); back.hidden = !own; } });
  return {
    // places: airports to show, the home first. routes: pairs of airports. flying: { from, to, share } with how far along each flight is, and { href, name } when pressing it opens something. The map stays where the player put it until other places are shown.
    draw(next) { last = next; const which = next.places.map((a) => a.iata).join(); if (which !== showing) { showing = which; own = false; place(); } else if (!own) place(); view.pad.setAttribute('aria-label', `${next.label}. Arrow keys move it, plus and minus zoom, Home shows everything.`); view.draw(); },
    destroy: view.destroy,
  };
}

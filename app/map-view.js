// What every map does: moves, zooms to where you point, glides, and says what was pressed. What is drawn on top is up to the map itself (app/map.js and app/livemap.js), and what lies under it is app/map-ground.js.
import { esc, icon } from './dom.js';
import { roundOf } from './map-round.js';
import { sharedGround } from './map-ground.js';

const clamp = (n, min, max) => Math.min(max, Math.max(min, n)), lessMotion = () => (calm ??= matchMedia('(prefers-reduced-motion: reduce)')).matches; let calm = null;

// The road from one view to another: out far enough to see where it is going, across, and back in. Views are { x, y, w }, and w is how much of the map is seen across. After van Wijk and Nuij, "Smooth and efficient zooming and panning". Gives { long, at(t) }.
export function flight(from, to) {
  const dx = to.x - from.x, dy = to.y - from.y, far = Math.hypot(dx, dy), bend = Math.SQRT2;
  if (far < from.w / 1000) { const long = Math.log(to.w / from.w) / bend; return { long: Math.max(Math.abs(long), far && 1), at: (t) => ({ x: from.x + dx * t, y: from.y + dy * t, w: from.w * (to.w / from.w) ** t }) }; }
  const lean = (w, sign) => { const b = (to.w ** 2 - from.w ** 2 + sign * (2 * far) ** 2) / (2 * w * 2 * far); return Math.log(Math.sqrt(b * b + 1) - b); }, r0 = lean(from.w, 1), r1 = lean(to.w, -1), long = (r1 - r0) / bend;
  return { long, at(t) { const s = r0 + bend * t * long, u = (from.w / (2 * far)) * (Math.cosh(r0) * Math.tanh(s) - Math.sinh(r0)); return { x: from.x + u * dx, y: from.y + u * dy, w: (from.w * Math.cosh(r0)) / Math.cosh(s) }; } };
}

// covered: how much of the right and bottom something lies over. paint(ctx, view) draws on top of the ground. press(x, y, reach) is told of a press that didn't move, and gives true if something was there. point(x, y, reach) is told where a mouse is, and gives true if it can be pressed. keep() may give a point on screen for the plus button to zoom towards, so it doesn't end in empty sea. hold() may give a point that stays in the middle, and onHand() is told when a hand moves the map. small is for a map inside a page: the page still scrolls past it until it has been used.
export function createView(host, { settings, label, small = false, whole, wholeName, wholeIcon = 'locate-fixed', covered: measure = () => ({ right: 0, bottom: 0 }), paint, press = () => false, point = () => false, key = () => false, keep = () => null, hold = () => null, onHand = () => {}, creditAt }) {
  const map = settings.map, rules = map.moves, ground = sharedGround(settings), view = { x: map.widthPx / 2, y: map.heightPx / 2, k: 0, width: 0, height: 0, ratio: 1 };
  host.insertAdjacentHTML('beforeend', `<canvas class="map-pad ${small ? 'is-small' : ''}" tabindex="0" role="application" aria-label="${esc(label)}"></canvas>
    <div class="map-buttons ${small ? 'is-small' : ''}"><button type="button" data-do="in" aria-label="Zoom In" title="Zoom In">${icon('add')}</button><button type="button" data-do="out" aria-label="Zoom Out" title="Zoom Out">${icon('minus')}</button><button type="button" data-do="whole" aria-label="${wholeName}" title="${wholeName}">${icon(wholeIcon)}</button></div>${creditAt ? '' : '<p class="map-credit"></p>'}`);
  const pad = host.querySelector('.map-pad'), ctx = pad.getContext('2d', { alpha: false }), buttons = host.querySelector('.map-buttons'), button = (name) => buttons.querySelector(`[data-do="${name}"]`);
  let frame = 0, quiet = 0, goal = null, trip = null, drift = null, last = 0, slack = 0, photo = false, asPhoto = false, used = !small, woken = !small, colours = {}, credit = null, recredited = false, limits = null, unsure = true, was = '';
  // The page's own colours and letters, read again when the look changes between light and dark.
  function look() { const css = getComputedStyle(host), said = {}, root = getComputedStyle(document.documentElement), read = (from, names) => Object.fromEntries(names.map((name) => [name, from.getPropertyValue(`--${name}`).trim()])); colours = { ...read(css, map.colours), font: css.fontFamily, value: (name) => (said[name] ??= css.getPropertyValue(`--${name}`).trim()) }; ground.colour(read(root, map.ground.colours)); unsure = true; draw(); }

  const world = roundOf(map), smallest = () => limits?.smallest ?? Math.max(view.width / map.widthPx, view.height / map.heightPx), round = world.turn, zoomOf = (k) => Math.log2((k * round) / map.ground.tilePx), largest = () => (map.ground.tilePx * 2 ** map.ground.closest) / round;
  // Reading the page is slow, so while the map moves what lies over it is read a few times a second.
  let lies = null, readAt = 0; const covered = () => { const at = performance.now(); if (!lies || !(goal || trip || drift || dragged) || at - readAt > rules.labelMs) { lies = measure(); readAt = at; } return lies; };
  // What is covered can move past the map's edge, so the last of the map can still be seen beside it. slack is the same on the left, for when a list lies there.
  function held({ x, y, k = view.k }) {
    const halfW = view.width / k / 2, halfH = view.height / k / 2, { right, bottom } = covered(), within = (n, low, high) => (low > high ? (low + high) / 2 : clamp(n, low, high));
    return { x: world.whole ? x : within(x, halfW - slack / k, map.widthPx - halfW + right / k), y: within(y, halfH, map.heightPx - halfH + bottom / k) };
  }
  const settle = () => { view.k = clamp(view.k, smallest(), largest()); Object.assign(view, held(view)); view.x = world.within(view.x); if (!covered().left) slack = 0; };
  // Where a point is on screen, moved round by so much. screen is for one place by itself, which shows where it is closest to the middle.
  const lay = (p, by = 0) => ({ x: view.width / 2 + (p.x + by - view.x) * view.k, y: view.height / 2 + (p.y - view.y) * view.k }), screen = (p) => lay(p, world.near(p.x, view.x) - p.x);
  // How far to move something between these two for each time it is in view, with so many pixels beyond the edges.
  const copies = (low, high, beyond = 0) => { const half = (view.width / 2 + beyond) / view.k; return world.copies(low, high, view.x - half, view.x + half); };
  const under = (px, py) => ({ x: view.x + (px - view.width / 2) / view.k, y: view.y + (py - view.height / 2) / view.k });

  // Nothing is asked for while the map is on the move, only once it has been still for a moment.
  const rest = () => { clearTimeout(quiet); quiet = setTimeout(() => ground.ask(), rules.askMs); };
  const me = { again(ask) { unsure ||= Boolean(ask); draw(); }, needs: () => (view.width && me.seen ? me.seen.needs() : []), seen: null };
  function show(now) {
    frame = 0; if (!view.width) return; const past = Math.min(rules.longestStepMs, last ? now - last : 0); last = now;
    if (goal) {
      const left = Math.log(goal.k / view.k), step = lessMotion() ? 1 : 1 - Math.exp(-past / rules.zoomMs); view.k = Math.abs(left) < rules.nearEnough ? goal.k : view.k * Math.exp(left * step);
      view.x = goal.at.x - (goal.px - view.width / 2) / view.k; view.y = goal.at.y - (goal.py - view.height / 2) / view.k; if (view.k === goal.k) goal = null;
    } else if (trip) {
      const t = trip.lasts ? clamp((now - trip.began) / trip.lasts, 0, 1) : 1, at = trip.path.at(1 - (1 - t) ** 2 * (1 + 2 * t)); view.k = view.width / at.w; view.x = at.x; view.y = at.y; if (t === 1) { Object.assign(view, trip.to); trip = null; }
    } else if (drift) {
      const slow = Math.exp(-past / rules.driftMs); view.x -= (drift.x * past) / view.k; view.y -= (drift.y * past) / view.k; drift.x *= slow; drift.y *= slow; if (Math.hypot(drift.x, drift.y) < rules.driftLeast) drift = null;
    }
    // Something being followed stays in the middle, unless a hand is on the map.
    const middle = trip || touches.size ? null : hold(view); if (middle) Object.assign(view, middle);
    settle(); choosePhoto(); const { width, height, ratio } = view; me.seen = ground.draw(ctx, view, { photo: asPhoto, close: woken }); ctx.setTransform(ratio, 0, 0, ratio, 0, 0); paint(ctx, { ...view, colours, zoom: zoomOf(view.k), names: me.seen.names, moving: Boolean(goal || trip || drift || touches.size), recredited, now, width, height }); recredited = false;
    button('in').disabled = view.k >= largest(); button('out').disabled = view.k <= smallest(); sayCredit();
    const at = [view.x, view.y, view.k].join(), changed = at !== was; was = at; if (changed || unsure) { unsure = false; rest(); } if (goal || trip || drift) draw(); else last = 0; if (changed) moved?.();
  }
  // Satellite pictures that can't be had: far out the one that comes with the game shows, and closer in, where that is only a blur, the drawn map does.
  function choosePhoto() { const next = photo && !(ground.noPhotos() && zoomOf(view.k) > map.pictureUntil); if (next === asPhoto) return; asPhoto = next; host.classList.toggle('is-satellite', next); look(); }
  let moved = null;
  const draw = () => { frame ||= requestAnimationFrame(show); }, stop = () => { goal = trip = drift = null; };
  // Whoever made what is on screen now is named on it.
  function sayCredit() {
    const now = me.seen.photo ? 'photo' : me.seen.detailed ? 'detail' : asPhoto ? 'picture' : 'coast', paused = photo && ground.noPhotos(); if (credit === `${now} ${paused}`) return; credit = `${now} ${paused}`; const { satellite } = settings, link = ({ who, url }) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(who)}</a>`;
    const at = creditAt?.() ?? host.querySelector('.map-credit'); at.innerHTML = (now === 'photo' ? `<a class="map-logo" href="${esc(satellite.home)}" target="_blank" rel="noopener"><img src="${esc(satellite.logo)}" alt="${esc(satellite.name)}"></a>` : paused ? `<span>${esc(map.paused)}</span> ` : '') + map.credits[now].map(link).join(' '); at.hidden = !at.innerHTML;
    // What stands on it moves up or down with it.
    recredited = true; draw();
  }

  function zoomBy(times, px = (view.width - (covered().right ?? 0)) / 2, py = (view.height - (covered().bottom ?? 0)) / 2) {
    const k = clamp((goal?.k ?? view.k) * times, smallest(), largest()); trip = drift = null; use(); goal = { k, px, py, at: under(px, py) }; draw();
  }
  const closer = () => { const p = goal ? { x: goal.px, y: goal.py } : keep(); zoomBy(map.zoomStep, p?.x, p?.y); };
  function flyTo(to) {
    goal = drift = null; const k = clamp(to.k ?? view.k, smallest(), largest()), end = { k, ...held({ x: world.near(to.x, view.x), y: to.y, k }) }, path = flight({ x: view.x, y: view.y, w: view.width / view.k }, { ...end, w: view.width / k });
    trip = { to: end, path, began: performance.now(), lasts: lessMotion() || to.now ? 0 : clamp(path.long * rules.glideMs, rules.glideLeastMs, rules.glideMostMs) }; draw();
  }
  // The first press, zoom or drag on a small map makes it answer to the wheel and one finger, until something else on the page is used.
  function use(on = true) { if (!small || used === on) return; used = on; unsure ||= on && !woken; woken ||= on; pad.classList.toggle('is-used', on); draw(); }

  const touches = new Map(); let dragged = false, began = null, trail = [], tapped = null;
  const local = (e) => { const box = pad.getBoundingClientRect(); return { x: e.clientX - box.left, y: e.clientY - box.top }; }, reach = (e) => (e.pointerType === 'touch' ? map.touchHitPx : map.hitPx);
  const spread = () => { const [a, b] = [...touches.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, gap: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; };
  pad.addEventListener('pointerdown', (e) => {
    if (e.button) return; stop(); pad.classList.add('by-pointer'); if (!touches.size) { dragged = false; began = local(e); trail = []; } touches.set(e.pointerId, local(e)); if (touches.size > 1) dragged = true;
    if (!small || used || e.pointerType !== 'touch' || touches.size > 1) for (const id of touches.keys()) pad.setPointerCapture(id);
  });
  pad.addEventListener('pointermove', (e) => {
    const now = local(e); if (!touches.has(e.pointerId)) { if (e.pointerType !== 'touch') pad.classList.toggle('over', point(now.x, now.y, reach(e))); return; }
    if ((!dragged && Math.hypot(now.x - began.x, now.y - began.y) < map.dragThresholdPx) || touches.size > 2) return;
    // One finger still scrolls the page past a small map nobody has pressed.
    if (small && !used && e.pointerType === 'touch' && touches.size < 2) return;
    if (!dragged) { dragged = true; point(-1, -1, 0); onHand(); } pad.classList.add('dragging'); use();
    const pinch = touches.size === 2 ? spread() : null, before = pinch ?? touches.get(e.pointerId); touches.set(e.pointerId, now); const after = pinch ? spread() : now, held = under(before.x, before.y);
    if (pinch) view.k = clamp((view.k * after.gap) / pinch.gap, smallest(), largest()); view.x = held.x - (after.x - view.width / 2) / view.k; view.y = held.y - (after.y - view.height / 2) / view.k;
    trail.push({ x: after.x, y: after.y, at: e.timeStamp, many: touches.size }); while (trail.length > 2 && e.timeStamp - trail[0].at > rules.trailMs) trail.shift(); draw();
  });
  function up(e) {
    if (!touches.delete(e.pointerId)) return; if (touches.size) { trail = []; return; } pad.classList.remove('dragging'); const at = local(e); if (e.type === 'pointercancel') { draw(); return; }
    if (dragged) {
      // Let go while moving, and the map runs on a little.
      const [first] = trail, end = trail.at(-1), ms = end && end.at - first.at; if (ms > 0 && e.timeStamp - end.at < rules.trailMs && !lessMotion()) { const x = (end.x - first.x) / ms, y = (end.y - first.y) / ms; if (Math.hypot(x, y) > rules.driftFrom) drift = { x, y }; } draw(); return;
    }
    // Two quick presses on nothing go closer in there.
    const twice = tapped && e.timeStamp - tapped.at < rules.twiceMs && Math.hypot(at.x - tapped.x, at.y - tapped.y) < map.touchHitPx; tapped = null; const first = !used;
    if (twice) { zoomBy(map.zoomStep, at.x, at.y); return; } if (press(at.x, at.y, reach(e), first)) return; use(); tapped = { ...at, at: e.timeStamp };
  }
  pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up); pad.addEventListener('pointerleave', () => { if (!touches.size) { point(-1, -1, 0); pad.classList.remove('over'); } });
  // Two fingers move the map, and never the page under it.
  for (const name of ['touchstart', 'touchmove']) pad.addEventListener(name, (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  // Fully zoomed out, the wheel scrolls the page again, so the map never traps it. A pinch on a touchpad arrives as a small turn of the wheel with Ctrl.
  pad.addEventListener('wheel', (e) => {
    const lines = e.deltaMode ? Math.sign(e.deltaY) * map.wheelPx : e.deltaY * (e.ctrlKey ? rules.touchpad : 1), times = map.wheelStep ** clamp(-lines / map.wheelPx, -2, 2);
    if (!e.deltaY || (!used && !e.ctrlKey) || (!goal && (times < 1 ? view.k <= smallest() : view.k >= largest()))) return; e.preventDefault(); const at = local(e); zoomBy(times, at.x, at.y);
  }, { passive: false });
  pad.addEventListener('keydown', (e) => {
    pad.classList.remove('by-pointer'); if (e.ctrlKey || e.metaKey || e.altKey) return; const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (by) { const from = trip?.to ?? view; use(); onHand(); flyTo({ x: from.x + (by[0] * view.width * map.panShare) / view.k, y: from.y + (by[1] * view.height * map.panShare) / view.k }); }
    else if (e.key === '+' || e.key === '=') closer(); else if (e.key === '-') zoomBy(1 / map.zoomStep); else if (e.key === 'Home') whole(); else if (!key(e)) return; e.preventDefault();
  });
  pad.addEventListener('blur', () => pad.classList.remove('by-pointer'));
  const away = (e) => { if (!host.contains(e.target)) use(false); }; if (small) document.addEventListener('pointerdown', away);
  buttons.addEventListener('click', (e) => { const what = e.target.closest('button')?.dataset.do; if (what === 'whole') whole(); else if (what === 'in') closer(); else if (what) zoomBy(1 / map.zoomStep); });
  const watcher = new ResizeObserver(() => {
    const first = !view.width, width = host.clientWidth, height = host.clientHeight; if (!width || !height) return; const ratio = Math.min(map.ground.sharpest, Math.max(1, devicePixelRatio)); Object.assign(view, { width, height, ratio });
    pad.width = Math.round(width * ratio); pad.height = Math.round(height * ratio); unsure = true; if (first) { look(); sized(true); } else sized(false); cancelAnimationFrame(frame); show(performance.now());
  }), looks = new MutationObserver(look); let sized = () => {};
  looks.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); document.fonts?.ready.then(() => draw()); ground.join(me);
  return {
    view, screen, lay, copies, under, draw, covered, zoomBy, flyTo, stop, held, clampK: (k) => clamp(k, smallest(), largest()), smallest, buttons, pad,
    // Starts watching the size. sized(first) is told each time it changes, and moved() each time the map has.
    start(on) { sized = on.sized ?? sized; moved = on.moved ?? null; watcher.observe(host); },
    setSlack(px) { slack = px; }, setPhoto(on) { photo = on; unsure = true; draw(); }, hasPhoto: () => asPhoto, setLimits(next) { limits = next; },
    destroy() { watcher.disconnect(); looks.disconnect(); stop(); cancelAnimationFrame(frame); clearTimeout(quiet); document.removeEventListener('pointerdown', away); ground.leave(me); },
  };
}

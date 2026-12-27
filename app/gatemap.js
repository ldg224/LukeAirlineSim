// An airport seen from above: its terminals and gates in their real places, on a satellite picture where there is one, and on a plain drawing otherwise.
// Places are in metres east and south of the airport's own point. Drag to move, and use the wheel once the map has been pressed.
import { esc } from './dom.js';

const radians = Math.PI / 180;
// Where a point is on the flat world map tiles are cut from, from 0 to 1.
export const flatX = (lon) => (lon + 180) / 360, flatY = (lat) => (1 - Math.log(Math.tan(lat * radians) + 1 / Math.cos(lat * radians)) / Math.PI) / 2;

// onPick(id) is a gate being pressed. Gives { node, update(marks) }: node can be put back after a page is drawn again, and keeps its pictures. marks: [{ id, name, say, at, look, dim, chosen }].
export function createGateMap({ plan, place, satellite, rules, onPick }) {
  const node = document.createElement('div'), world = rules.earthM * Math.cos(place.lat * radians), from = [flatX(place.lon), flatY(place.lat)], pictures = new Map(), touches = new Map(); let marks = [], view = null, moved = 0, dead = !satellite.key;
  node.className = 'gate-map'; node.tabIndex = 0; node.setAttribute('role', 'group'); node.setAttribute('aria-label', 'Airport from above. Arrow keys move it, plus and minus zoom.');
  node.innerHTML = `<div class="gate-photos" aria-hidden="true"></div><svg aria-hidden="true">${plan.terminals.map(([name, ring]) => `<polygon class="is-t${[...new Set(plan.terminals.map(([x]) => x))].sort().indexOf(name) % rules.terminalColours}" points="${ring.map((p) => p.join()).join(' ')}"/>`).join('')}</svg><div class="gate-names" aria-hidden="true"></div><div class="gate-marks"></div>
    <div class="gate-zoom"><button type="button" data-zoom="1" aria-label="Closer"><span aria-hidden="true">+</span></button><button type="button" data-zoom="-1" aria-label="Further Away"><span aria-hidden="true">−</span></button><button type="button" data-zoom="0">Whole Airport</button></div>
    ${dead ? '' : `<a class="gate-logo" href="${esc(satellite.home)}" target="_blank" rel="noopener"><img src="${esc(satellite.logo)}" alt="${esc(satellite.name)}"></a>`}`;
  const [photos, drawing, names, dots] = ['.gate-photos', 'svg', '.gate-names', '.gate-marks'].map((s) => node.querySelector(s));
  // One name for each terminal, inside its biggest piece and as far from the gates as it can be.
  const spots = Object.values(plan.gates), biggest = new Map(), steps = rules.nameSteps;
  const inside = ([x, y], ring) => ring.reduce((yes, [x1, y1], i) => { const [x2, y2] = ring[(i + 1) % ring.length]; return (y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1 ? !yes : yes; }, false);
  const toWall = ([x, y], [x1, y1], [x2, y2]) => { const dx = x2 - x1, dy = y2 - y1, along = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - x1 - along * dx, y - y1 - along * dy); };
  // An airport with one terminal doesn't need it named.
  if (new Set(plan.terminals.map(([name]) => name)).size > 1) for (const [name, ring] of plan.terminals) {
    const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]), [x0, y0] = [Math.min(...xs), Math.min(...ys)], w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, size = w * h; if (!name || size <= (biggest.get(name)?.size ?? 0)) continue;
    let at = [x0 + w / 2, y0 + h / 2], best = -1; for (let i = 1; i < steps; i++) for (let j = 1; j < steps; j++) { const p = [x0 + (w * i) / steps, y0 + (h * j) / steps]; if (!inside(p, ring)) continue; const far = Math.min(...spots.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1])), ...ring.map((q, n) => toWall(p, q, ring[(n + 1) % ring.length]))); if (far > best) { best = far; at = p; } }
    biggest.set(name, { size, at });
  }
  names.innerHTML = [...biggest.keys()].map((name) => `<b>${esc(name)}</b>`).join('');

  const all = spots.length ? spots : plan.terminals.flatMap(([, ring]) => ring);
  // Where each gate's number goes: on a side of its dot where it covers no other dot or number, or nowhere until there is room. The chosen gate always has one.
  function putNumbers(at) {
    const { dotPx, letterPx, linePx, besidePx } = rules, half = dotPx / 2, taken = at.map(([x, y]) => [x - half, y - half, x + half, y + half]), clear = ([x0, y0, x1, y1], i) => taken.every(([a, b, c, d], n) => n === i || x1 <= a || x0 >= c || y1 <= b || y0 >= d);
    const order = marks.map((m, i) => i).sort((a, b) => Number(marks[b].chosen) - Number(marks[a].chosen));
    for (const i of order) {
      const m = marks[i], [x, y] = at[i], w = m.name.length * letterPx, out = half + besidePx, up = linePx / 2, sides = { right: [x + out, y - up, x + out + w, y + up], left: [x - out - w, y - up, x - out, y + up], top: [x - w / 2, y - out - linePx, x + w / 2, y - out], bottom: [x - w / 2, y + out, x + w / 2, y + out + linePx] };
      const side = m.dim && !m.chosen ? null : Object.keys(sides).find((k) => clear(sides[k], i)) ?? (m.chosen ? 'right' : null); if (side) taken.push(sides[side]); dots.children[i].dataset.side = side ?? '';
    }
  }
  function whole() {
    const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], w = node.clientWidth, h = node.clientHeight - 2 * (node.querySelector('.gate-zoom').offsetHeight + rules.edgePx);
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, px: Math.min(rules.mostPxPerM, w / (x1 - x0 + 2 * rules.edgeM), h / (y1 - y0 + 2 * rules.edgeM)) };
  }
  const toPx = ([x, y]) => [(x - view.x) * view.px + node.clientWidth / 2, (y - view.y) * view.px + node.clientHeight / 2];
  function drawPhotos() {
    if (dead) return; const { tilePx } = satellite, z = Math.min(satellite.closest, Math.max(0, Math.ceil(Math.log2((world * view.px) / tilePx) - 1 / 2))), many = 2 ** z, metres = world / many, side = metres * view.px, left = view.x - node.clientWidth / 2 / view.px, top = view.y - node.clientHeight / 2 / view.px, need = new Set();
    const first = (at, start) => Math.floor((start + at / world) * many);
    for (let i = first(left, from[0]); i <= first(left + node.clientWidth / view.px, from[0]); i++) for (let j = first(top, from[1]); j <= first(top + node.clientHeight / view.px, from[1]); j++) {
      const key = `${z}/${i}/${j}`; need.add(key); if (pictures.has(key)) continue;
      const img = new Image(); img.alt = ''; img.draggable = false; img.onload = () => { img.dataset.ready = ''; node.classList.add('has-photo'); tidy(); };
      // No internet, or the free amount is used up: the drawing shows instead.
      img.onerror = () => { pictures.delete(key); img.remove(); if (![...pictures.values()].some((p) => 'ready' in p.img.dataset)) { dead = true; node.classList.remove('has-photo'); for (const p of pictures.values()) p.img.remove(); pictures.clear(); } };
      pictures.set(key, { img, z, i, j }); img.src = satellite.pictures.replace('{z}', z).replace('{x}', ((i % many) + many) % many).replace('{y}', j).replace('{key}', satellite.key); photos.append(img);
    }
    drawPhotos.need = need;
    for (const { img, z: own, i, j } of pictures.values()) { const n = 2 ** own, s = (world / n) * view.px, [x, y] = toPx([(i / n - from[0]) * world, (j / n - from[1]) * world]); img.style.cssText = `width:${s + 1}px;height:${s + 1}px;transform:translate(${x}px,${y}px);z-index:${own === z ? 1 : 0}`; }
    tidy();
  }
  // Older pictures stay underneath until the new ones have come.
  function tidy() { const { need } = drawPhotos; if (!need || [...need].some((key) => pictures.has(key) && !('ready' in pictures.get(key).img.dataset))) return; for (const [key, p] of pictures) if (!need.has(key)) { p.img.remove(); pictures.delete(key); } }
  function draw() {
    if (!node.clientWidth) return; view ??= whole(); const w = node.clientWidth / view.px, h = node.clientHeight / view.px;
    drawing.setAttribute('viewBox', `${view.x - w / 2} ${view.y - h / 2} ${w} ${h}`);
    [...biggest.values()].forEach((a, i) => { const [x, y] = toPx(a.at); names.children[i].style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`; });
    const at = marks.map((m) => toPx(m.at)); at.forEach(([x, y], i) => { dots.children[i].style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`; }); putNumbers(at); drawPhotos();
  }
  // Zooms on a point of the map, in pixels from its corner, which stays where it is.
  function zoom(times, [px, py] = [node.clientWidth / 2, node.clientHeight / 2]) {
    const next = Math.max(rules.leastPxPerM, Math.min(rules.mostPxPerM, view.px * times)), dx = px - node.clientWidth / 2, dy = py - node.clientHeight / 2; view.x += dx / view.px - dx / next; view.y += dy / view.px - dy / next; view.px = next; hold(); draw();
  }
  function hold() { const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]), a = rules.aroundM; view.x = Math.max(Math.min(...xs) - a, Math.min(Math.max(...xs) + a, view.x)); view.y = Math.max(Math.min(...ys) - a, Math.min(Math.max(...ys) + a, view.y)); }
  const pan = (dx, dy) => { view.x -= dx / view.px; view.y -= dy / view.px; hold(); draw(); }, spread = () => { const [a, b] = [...touches.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };

  node.addEventListener('pointerdown', (e) => { if (e.button || e.target.closest('.gate-zoom, a')) return; if (!touches.size) moved = 0; touches.set(e.pointerId, [e.clientX, e.clientY]); });
  node.addEventListener('pointermove', (e) => {
    const was = touches.get(e.pointerId); if (!was) return; const before = touches.size === 2 ? spread() : 0; touches.set(e.pointerId, [e.clientX, e.clientY]); const dx = e.clientX - was[0], dy = e.clientY - was[1]; moved += Math.hypot(dx, dy); if (moved < rules.dragPx) return;
    if (!node.hasPointerCapture(e.pointerId)) node.setPointerCapture(e.pointerId);
    if (touches.size === 2) { const box = node.getBoundingClientRect(), [a, b] = [...touches.values()]; zoom(spread() / Math.max(1, before), [(a[0] + b[0]) / 2 - box.left, (a[1] + b[1]) / 2 - box.top]); } pan(dx / touches.size, dy / touches.size);
  });
  for (const name of ['pointerup', 'pointercancel']) node.addEventListener(name, (e) => touches.delete(e.pointerId));
  // The page still scrolls past a map nobody has pressed.
  node.addEventListener('wheel', (e) => { if (!node.contains(document.activeElement)) return; e.preventDefault(); const box = node.getBoundingClientRect(); zoom(rules.wheelTimes ** -e.deltaY, [e.clientX - box.left, e.clientY - box.top]); }, { passive: false });
  node.addEventListener('keydown', (e) => { const by = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (by) pan(by[0] * rules.panPx, by[1] * rules.panPx); else if (e.key === '+' || e.key === '=') zoom(rules.zoomTimes); else if (e.key === '-') zoom(1 / rules.zoomTimes); else return; e.preventDefault(); });
  node.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; e.stopPropagation(); if (b.dataset.zoom === '0') { view = whole(); draw(); } else if (b.dataset.zoom) zoom(rules.zoomTimes ** Number(b.dataset.zoom)); else if (moved < rules.dragPx || !e.detail) onPick(b.dataset.gate); });
  let wide = 0; new ResizeObserver(() => { if (node.clientWidth && node.clientWidth !== wide) { wide = node.clientWidth; view = null; } draw(); }).observe(node);
  return { node, update(next) { marks = next; const focus = dots.contains(document.activeElement) && document.activeElement.dataset.gate; dots.innerHTML = marks.map((m) => `<button type="button" class="gate-mark ${m.dim ? 'is-dim' : ''}" data-gate="${esc(m.id)}" aria-pressed="${m.chosen}" aria-label="${esc(m.say)}" title="${esc(m.say)}"><i class="gate-key ${m.look}"></i><span>${esc(m.name)}</span></button>`).join(''); if (focus) dots.querySelector(`[data-gate="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true }); if (view) draw(); } };
}

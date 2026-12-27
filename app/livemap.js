// The small map on the dashboard: where the airline flies, and what is in the air now. It only looks; the Map page is for exploring.
import { esc } from './dom.js';
import { projection } from './map.js';

export function createLiveMap(host, { settings, outline }) {
  const rules = settings.liveMap, to = projection(settings.map);
  host.innerHTML = `<svg role="img" aria-label="Map"><g data-world><path class="land" d="${outline.land}"/><path class="edges" d="${outline.countries}"/><path class="edges" d="${outline.states}"/></g><g data-over></g></svg>`;
  const svg = host.querySelector('svg'), world = host.querySelector('[data-world]'), over = host.querySelector('[data-over]');
  let last = null;

  // places: airports to show, the home first. routes: pairs of airports. flying: { from, to, share } with how far along each flight is, and { href, name } when pressing it opens something.
  function draw(next = last) {
    last = next;
    const width = host.clientWidth, height = host.clientHeight;
    if (!last || !width) return;
    const { places, routes, flying, label } = last;
    const flat = (a) => ({ x: to.x(to.unwrap(a.lon)), y: to.y(a.lat) }), spots = places.map(flat);
    const xs = spots.map((p) => p.x), ys = spots.map((p) => p.y), [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    // Close enough to fill the space, but never so close that one airport fills the map.
    const k = Math.min((width - 2 * rules.marginPx) / Math.max(1, right - left), (height - 2 * rules.marginPx) / Math.max(1, bottom - top), width / (rules.minSpanDeg * to.perDeg));
    const at = (a) => { const p = flat(a); return { x: (p.x - (left + right) / 2) * k + width / 2, y: (p.y - (top + bottom) / 2) * k + height / 2 }; };
    const along = (a, b, t) => { const p = at(a), q = at(b); return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t - Math.hypot(q.x - p.x, q.y - p.y) * rules.bow * t * (1 - t) }; };
    const line = (a, b, share) => `M${Array.from({ length: rules.curvePoints + 1 }, (_, i) => { const p = along(a, b, (share * i) / rules.curvePoints); return `${p.x} ${p.y}`; }).join('L')}`;
    const taken = [], dots = places.map(at), near = rules.dotPx, dotted = places.map((a, i) => `<circle cx="${dots[i].x}" cy="${dots[i].y}" r="${rules.dotPx}"><title>${esc(a.iata)}</title></circle>`), codes = places.map((a) => {
      const p = at(a), w = rules.codeWidthPx, h = rules.codeHeightPx, gap = rules.codeGapPx;
      const options = [{ x: p.x + gap, y: p.y }, { x: p.x - gap - w, y: p.y }, { x: p.x - w / 2, y: p.y + h }, { x: p.x - w / 2, y: p.y - h }];
      const spot = options.find((o) => o.x > 0 && o.x + w < width && !taken.some((t) => Math.abs(t.x - o.x) < w + near && Math.abs(t.y - o.y) < h) && !dots.some((d) => d.x > o.x - near && d.x < o.x + w + near && Math.abs(d.y - o.y) < h / 2));
      // Where codes would run into each other, the later one is left out. Its dot still says which airport it is.
      if (spot) taken.push(spot);
      return spot ? `<text x="${spot.x}" y="${spot.y}">${esc(a.iata)}</text>` : '';
    });
    const craft = flying.map(({ from, to: end, share, href, name }) => {
      const p = along(from, end, share), q = along(from, end, Math.min(1, share + rules.aheadShare));
      const plane = `<path class="craft" transform="translate(${p.x} ${p.y}) rotate(${(Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI})" d="${rules.craft}"/>`;
      // A press near enough counts. The keyboard has the same flights in the lists.
      return href ? `<a href="${esc(href)}" tabindex="-1"><title>${esc(name)}</title><circle class="craft-press" cx="${p.x}" cy="${p.y}" r="${rules.pressPx}"/>${plane}</a>` : plane;
    });
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`); svg.setAttribute('aria-label', label);
    world.setAttribute('transform', `translate(${width / 2 - ((left + right) / 2) * k} ${height / 2 - ((top + bottom) / 2) * k}) scale(${k})`);
    over.innerHTML = routes.map(([a, b]) => `<path class="route" d="${line(a, b, 1)}"/>`).join('') + flying.map((f) => `<path class="flown" d="${line(f.from, f.to, f.share)}"/>`).join('') + dotted.join('') + craft.join('') + codes.join('');
  }
  const watcher = new ResizeObserver(() => draw());
  watcher.observe(host);
  return { draw, destroy: () => watcher.disconnect() };
}

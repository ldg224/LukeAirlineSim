// What lies under every map: squares of land, streets and water, or satellite pictures. All the maps share one store of them, so a place seen before is there at once.
// The squares are drawn in the background by app/map-worker.js.
import { flatX, flatY } from './gatemap.js';
import { roundOf } from './map-round.js';

let one = null;
export const sharedGround = (settings) => (one ??= createGround(settings));

// How a point on the game's own flat map (projection in app/map.js) is a point on the usual world map, from 0 to 1 across: left + x * across.
export const frameOf = (map) => ({ left: flatX(map.west), wide: flatX(map.east) - flatX(map.west), across: (flatX(map.east) - flatX(map.west)) / map.widthPx, top: flatY(map.north), down: (flatY(map.south) - flatY(map.north)) / map.heightPx });

function createGround(settings) {
  const rules = settings.map.ground, { satellite } = settings, frame = frameOf(settings.map), round = roundOf(settings.map), dots = Math.min(rules.sharpest, Math.max(1, Math.ceil(devicePixelRatio))), squares = new Map(), photos = new Map(), maps = new Map(), base = new Image();
  let send = null, colours = {}, painted = '', paint = 0, turn = 0, asked = '', spentUntil = 0, wrong = 0;
  const again = () => { for (const map of maps.values()) map.again(); };

  function take(made) {
    const had = squares.get(made.key); if (made.paint !== paint || (had?.real && !made.real && had.paint === paint)) { made.picture.close?.(); return; }
    had?.picture.close?.(); squares.set(made.key, { ...made, at: performance.now(), turn }); again();
  }
  // The helper runs in the background. A browser that can't do that runs it here instead.
  function begin() {
    const about = { start: { style: new URL(globalThis.fileNow?.(rules.drawing) ?? rules.drawing, document.baseURI).href, outline: new URL(settings.map.outline, document.baseURI).href, frame, dots, rules } }, early = [about], here = () => import('./map-helper.js').then(({ createHelper }) => { const hear = createHelper(take); send = hear; for (const m of [...early]) hear(m); });
    send = (m) => early.push(m); if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') { here(); return; }
    const worker = new Worker(import.meta.resolve?.('./map-worker.js') ?? new URL('./map-worker.js', import.meta.url), { type: 'module' }); let heard = false;
    worker.onmessage = ({ data }) => { heard = true; take(data); }; worker.onerror = () => { if (!heard) { worker.terminate(); here(); } }; worker.postMessage(about); send = (m) => { if (!heard) early.push(m); worker.postMessage(m); };
  }
  function photo(z, i, j, key) {
    const many = 2 ** z, img = new Image(), kept = { key, z, i, j, picture: img, real: false, turn }; photos.set(key, kept);
    img.onload = () => { wrong = 0; kept.real = true; again(); };
    // The month's free amount is used up, or there is no internet: the one picture that comes with the game shows instead.
    img.onerror = () => { photos.delete(key); wrong += 1; if (wrong >= rules.wrongPhotos) { wrong = 0; spentUntil = performance.now() + rules.photoRetryMs; for (const map of maps.values()) map.again(true); } };
    img.src = satellite.pictures.replace('{z}', z).replace('{x}', ((i % many) + many) % many).replace('{y}', j).replace('{key}', satellite.key);
  }
  const tidy = (store, most) => { if (store.size <= most) return; for (const s of [...store.values()].filter((x) => x.turn < turn).sort((a, b) => a.turn - b.turn).slice(0, store.size - most)) { s.picture.close?.(); store.delete(s.key); } };

  // view: { x, y, k, width, height, ratio } in the flat map's own points. photo is for satellite, and close says if this map may ask for the detailed pieces.
  function draw(ctx, view, { photo: wantsPhoto, close }) {
    turn += 1; const world = view.k / frame.across, zoom = Math.log2(world / rules.tilePx), closest = wantsPhoto ? satellite.closest : rules.closest, z = Math.max(rules.furthest, Math.min(closest, Math.round(zoom))), store = wantsPhoto ? photos : squares, { ratio } = view;
    const left = (frame.left + view.x * frame.across) * world - view.width / 2, top = (frame.top + view.y * frame.down) * world - view.height / 2, side = (n) => world / 2 ** n, edge = (n) => Math.round(n * ratio);
    // A square is drawn wherever it is in view: round the world, that can be at both sides.
    const across = (s) => { const { i0, i1 } = range(s.z), many = 2 ** s.z, out = []; if (!round.whole) return s.i >= i0 && s.i <= i1 ? [s.i] : []; for (let i = i0 + ((((s.i - i0) % many) + many) % many); i <= i1; i += many) out.push(i); return out; };
    const lay = (one) => { const s = side(one.z), y = edge(one.j * s - top); for (const i of across(one)) { const x = edge(i * s - left); ctx.drawImage(one.picture, x, y, edge((i + 1) * s - left) - x, edge((one.j + 1) * s - top) - y); } };
    const range = (n) => ({ i0: Math.floor(left / side(n)), i1: Math.floor((left + view.width) / side(n)), j0: Math.max(0, Math.floor(top / side(n))), j1: Math.min(2 ** n - 1, Math.floor((top + view.height) / side(n))) });
    const inside = (s) => { const r = range(s.z); return s.j >= r.j0 && s.j <= r.j1 && across(s).length > 0; }, good = (s) => s && (s.real || !wantsPhoto);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = colours.sea ?? ''; ctx.fillRect(0, 0, view.width * ratio, view.height * ratio);
    if (wantsPhoto) { if (!base.src) { base.onload = again; base.src = settings.map.image; } if (base.complete && base.naturalWidth) { const { widthPx, heightPx } = settings.map, half = view.width / 2 / view.k, y = edge(view.height / 2 - view.y * view.k); for (const by of round.copies(0, widthPx, view.x - half, view.x + half)) { const x = edge(view.width / 2 + (by - view.x) * view.k); ctx.drawImage(base, x, y, edge(view.width / 2 + (by + widthPx - view.x) * view.k) - x, edge(heightPx * view.k)); } } }
    const r = range(z), shown = [], missing = [], size = wantsPhoto ? 0 : Math.round(side(z) * dots);
    const many = 2 ** z, last = round.whole ? Math.min(r.i1, r.i0 + many - 1) : r.i1;
    for (let j = r.j0; j <= r.j1; j++) for (let at = r.i0; at <= last; at++) { const i = round.whole ? ((at % many) + many) % many : at, key = `${z}/${i}/${j}`, had = store.get(key); if (good(had)) shown.push(had); else missing.push({ key, z, i, j, bare: true }); if (had) had.turn = turn; }
    // Until a square has come, what is there of it from further out is shown bigger, with anything from closer in on top.
    if (missing.length) {
      const others = [...store.values()].filter((s) => s.z !== z && good(s) && inside(s)).sort((a, b) => a.z - b.z); for (const s of others) { s.turn = turn; if (s.real && s.z < z) for (const m of missing) if (m.i >> (z - s.z) === s.i && m.j >> (z - s.z) === s.j) m.bare = false; }
      for (const s of others) if (s.z < z) lay(s); for (const s of shown) lay(s);
      for (const s of others) if (s.z > z && missing.some((m) => s.i >> (s.z - z) === m.i && s.j >> (s.z - z) === m.j)) lay(s);
    } else for (const s of shown) lay(s);
    const names = []; for (const s of shown) if (s.names) names.push(...s.names);
    const middle = [(left + view.width / 2) / side(z) - 1 / 2, (top + view.height / 2) / side(z) - 1 / 2], far = (s) => { const aside = s.i - middle[0]; return Math.hypot(round.whole ? aside - Math.round(aside / many) * many : aside, s.j - middle[1]); };
    tidy(store, Math.max(rules.kept, 2 * (shown.length + missing.length)));
    return { z, names, detailed: shown.some((s) => s.real && s.names), photo: shown.length > 0 && wantsPhoto,
      // Every square this map shows, the middle first. Worked out only when it is asked for.
      needs: () => [...missing, ...shown].sort((a, b) => far(a) - far(b)).map(({ key, i, j, bare = false }) => ({ key, z, i, j, px: size, plain: !close, bare, photo: Boolean(wantsPhoto) })) };
  }
  // Is a square there, in the right colours and near enough the right size, with its detail if it should have any?
  function isDone({ key, px, plain, z }) {
    const had = squares.get(key), old = performance.now() - (had?.at ?? 0) > rules.askAgainMs;
    return had && !had.waits && had.paint === paint && Math.abs(had.px / px - 1) < rules.stretch && (had.real || plain || z < rules.from || !(had.plain || old));
  }
  addEventListener('online', () => { for (const map of maps.values()) map.again(true); });
  const noPhotos = () => !satellite.key || performance.now() < spentUntil;
  return { draw, noPhotos,
    // Tells the helper what every map on the page needs, and which colours to use.
    ask() {
      // Two maps can show one square at two sizes, so it is made for the bigger.
      const need = new Map();
      for (const map of maps.values()) for (const n of map.needs()) { const had = need.get(n.key + n.photo); need.set(n.key + n.photo, had ? { ...had, px: Math.max(had.px, n.px), plain: had.plain && n.plain, bare: had.bare && n.bare } : n); }
      const all = [...need.values()]; if (!noPhotos()) for (const p of all) if (p.photo && !photos.has(p.key)) photo(p.z, p.i, p.j, p.key);
      const drawn = all.filter((n) => !n.photo && !isDone(n)), text = JSON.stringify([paint, drawn]); if (text === asked) return; asked = text; if (!send) { if (!drawn.length) return; begin(); send({ colours, paint }); } send({ want: drawn });
    },
    colour(next) { const text = JSON.stringify(next); if (text === painted) return; painted = text; colours = next; paint += 1; send?.({ colours, paint }); },
    join(map) { maps.set(map, map); }, leave(map) { maps.delete(map); },
  };
}

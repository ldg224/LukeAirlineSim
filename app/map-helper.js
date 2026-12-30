// Gets the pieces of the detailed map and draws them, in the background (app/map-worker.js) so a map never stops moving while it waits. Without the pieces it draws the coastline that comes with the game.
import { createPainter } from './map-paint.js?v=406c3582';

// send(message, handOver) tells the page about a square that is ready.
export function createHelper(send) {
  let painter = null, style = null, colours = null, paint = 0, dots = 1, rules = null, want = [], address = null, waiting = false, fails = 0, badUntil = 0;
  const pieces = new Map(), coming = new Map(), given = new Set(), json = async (url) => { const answer = await fetch(url); if (!answer.ok) throw new Error(answer.status); return answer.json(); };
  const canvas = (px) => (typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: px, height: px }) : new OffscreenCanvas(px, px));

  async function start(about) {
    ({ dots, rules } = about); const [drawing, outline] = await Promise.all([json(about.style), json(about.outline)]);
    style = drawing; painter = createPainter({ style: { ...style, deepest: rules.deepest }, outline, frame: about.frame }); work();
  }
  // Closer in than the pieces go, several squares share one.
  const pieceOf = ({ z, i, j }) => { const up = Math.max(0, z - rules.deepest), many = 2 ** (z - up); return { z: z - up, x: (((i >> up) % many) + many) % many, y: j >> up }; }, keyOf = (p) => `${p.z}/${p.x}/${p.y}`;
  const timed = async (url, stop) => { const late = setTimeout(() => stop.abort(), rules.waitMs); try { return await fetch(url, { signal: stop.signal }); } finally { clearTimeout(late); } };
  async function get(piece, key) {
    const stop = new AbortController(); coming.set(key, stop);
    try {
      // Where this week's pieces are. Asked for once.
      address ??= timed(rules.source, new AbortController()).then((a) => a.json()).then((a) => a.tiles[0]); const url = await address, answer = await timed(url.replace('{z}', piece.z).replace('{x}', piece.x).replace('{y}', piece.y), stop);
      if (!answer.ok) throw new Error(answer.status); const bytes = new Uint8Array(await answer.arrayBuffer());
      pieces.set(key, bytes.length ? painter.sort(bytes) : null); fails = 0; while (pieces.size > rules.pieces) pieces.delete(pieces.keys().next().value);
    } catch { if (!stop.gone) { address = null; fails += 1; if (fails >= rules.tries) { fails = 0; badUntil = Date.now() + rules.retryMs; } } } finally { if (!stop.gone) coming.delete(key); work(); }
  }
  // waits says the real one is still on its way.
  function put(one, piece, waits = false) {
    const zoom = one.z + Math.log2(one.px / (rules.tilePx * dots)), square = canvas(one.px), ctx = square.getContext('2d', { alpha: false }); if (piece) painter.detail(ctx, one, dots, colours, piece, zoom); else painter.ground(ctx, one, dots, colours);
    const picture = square.transferToImageBitmap?.() ?? square, parts = 2 ** Math.max(0, one.z - rules.deepest), names = [];
    for (const n of piece?.names ?? []) { const x = n.at[0] * parts - (one.i % parts), y = n.at[1] * parts - (one.j % parts); if (x >= 0 && x < 1 && y >= 0 && y < 1) names.push({ name: n.name, kind: n.kind, rank: n.rank, x: (one.i + x) / 2 ** one.z, y: (one.j + y) / 2 ** one.z }); }
    send({ key: one.key, z: one.z, i: one.i, j: one.j, px: one.px, paint, picture, names, real: Boolean(piece), plain: Boolean(one.plain), waits }, square.transferToImageBitmap ? [picture] : []);
  }
  // One square at a time, so what the page asks for next is heard in between.
  function work() {
    if (!painter || !colours || waiting) return; let done = false;
    for (const one of [...want]) {
      const plain = one.plain || one.z < rules.from || !rules.source || Date.now() < badUntil, piece = plain ? null : pieceOf(one), key = piece && keyOf(piece), had = key && pieces.get(key);
      if (plain || had !== undefined) { want.splice(want.indexOf(one), 1); if (had) { pieces.delete(key); pieces.set(key, had); } put(one, had); done = true; break; }
      if (!coming.has(key) && coming.size < rules.atOnce) get(piece, key);
      // The coastline stands in while the piece is on its way.
      if (one.bare && !given.has(one.key)) { given.add(one.key); put(one, null, true); done = true; break; }
    }
    if (done) { waiting = true; setTimeout(() => { waiting = false; work(); }); }
  }
  return function hear(message) {
    if (message.start) start(message.start);
    if (message.colours) ({ colours, paint } = message);
    if (message.want) {
      ({ want } = message); given.clear(); const needed = new Set(style ? want.filter((one) => !one.plain && one.z >= rules.from).map((one) => keyOf(pieceOf(one))) : []);
      for (const [key, stop] of coming) if (!needed.has(key)) { stop.gone = true; stop.abort(); coming.delete(key); }
    }
    work();
  };
}

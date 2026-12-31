// Draws one square of the map: from the detailed pieces, or from the coastline that comes with the game. What is drawn and how wide is in data/map-ground.json, and it runs in the background (app/map-helper.js).
import { AREA, LINE, POINT, readTile } from './map-tile.js?v=aa8a7eda';

const KINDS = { area: AREA, line: LINE };
// Between two of the zooms given, a line grows by the same times for every step in.
export function widthAt(stops, zoom) {
  const i = stops.findIndex(([z]) => z >= zoom); if (i <= 0) return stops[i < 0 ? stops.length - 1 : 0][1];
  const [[z0, a], [z1, b]] = [stops[i - 1], stops[i]]; return a * (b / a) ** ((zoom - z0) / (z1 - z0));
}
// The rule a shape is drawn by, or -1 for none.
export function ruleFor(rules, { layer, kind, say }) {
  return rules.findIndex((r) => r.in === layer && KINDS[r.kind] === kind && (!r.is || r.is.includes(say(r.key ?? 'class'))) && !(r.not?.includes(say(r.key ?? 'class'))) && !(r.unless && say(r.unless)));
}

// Sorts a piece into one path for each rule, and the names of the places in it, from 0 to 1 across the piece.
export function sortPiece(bytes, style, newPath) {
  const wanted = new Set([...style.rules.map((r) => r.in), 'place']), paths = new Map(), names = []; let across = 0;
  readTile(bytes, wanted, (shape) => {
    across = shape.across;
    if (shape.layer === 'place') {
      const kind = shape.say('class'); if (shape.kind !== POINT || !style.names.place.includes(kind)) return; let at = null; shape.walk({ moveTo: (x, y) => { at ??= [x / across, y / across]; } });
      // Neighbouring pieces repeat each other's names, so each only gives its own.
      if (at.every((n) => n >= 0 && n < 1)) names.push({ name: style.names.say.map(shape.say).find(Boolean), kind, rank: shape.say('rank') ?? style.rules.length, at }); return;
    }
    const rule = ruleFor(style.rules, shape); if (rule < 0) return; if (!paths.has(rule)) paths.set(rule, newPath()); shape.walk(paths.get(rule));
  });
  return { across, paths, names: names.filter((n) => n.name) };
}

export function createPainter({ style, outline, frame, newPath = () => new Path2D() }) {
  const coast = Object.fromEntries(Object.entries(outline).map(([name, d]) => [name, new Path2D(d)]));
  // A square is { z, i, j } of the usual world map: 2 ** z squares across. px is how many dots it is drawn with, and dots how many of those make one pixel on screen.
  function ground(ctx, { z, i, j, px }, dots, colours) {
    const many = px * 2 ** z, k = frame.across * many, { fill, states, countries, wide } = style.coast; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = colours.sea; ctx.fillRect(0, 0, px, px);
    // The coastline goes once round the world from the map's own left edge, so a square past its end takes it from one turn before.
    for (const turns of [0, -1]) {
      const from = (frame.left + turns) * many - i * px; if (from > px || from + frame.wide * many < 0) continue;
      ctx.setTransform(k, 0, 0, frame.down * many, from, frame.top * many - j * px); ctx.fillStyle = colours[fill]; ctx.fill(coast.land); ctx.lineWidth = (wide * dots) / k;
      for (const [name, colour] of [['states', states], ['countries', countries]]) { ctx.strokeStyle = colours[colour]; ctx.stroke(coast[name]); }
    }
  }
  function detail(ctx, { z, i, j, px }, dots, colours, piece, zoom) {
    // Closer in than the pieces go, a square is part of a piece.
    const parts = 2 ** Math.max(0, z - style.deepest), k = (px * parts) / piece.across; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = colours[style.coast.fill]; ctx.fillRect(0, 0, px, px);
    ctx.setTransform(k, 0, 0, k, -(i % parts) * px, -(j % parts) * px); ctx.lineCap = ctx.lineJoin = 'round';
    style.rules.forEach((rule, n) => {
      const path = piece.paths.get(n); if (!path || zoom < (rule.from ?? 0)) return;
      if (rule.fill) { ctx.fillStyle = colours[rule.fill]; ctx.fill(path); } else { ctx.strokeStyle = colours[rule.line]; ctx.lineWidth = (widthAt(rule.wide, zoom) * dots) / k; ctx.stroke(path); }
    });
  }
  return { ground, detail, sort: (bytes) => sortPiece(bytes, style, newPath) };
}

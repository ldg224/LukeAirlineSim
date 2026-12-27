// What the maps draw on top of the ground with: aircraft and names.

// Aircraft are drawn once for each shape, colour and size, and then stamped, so more than a thousand can move at once.
export function createStamps(map) {
  const kept = new Map(), paths = new Map();
  return {
    // The stamp for one look. Asked for once a frame for each look, not for each aircraft.
    of(ratio, { shape, colour, edge, halo, size }) {
      const near = Math.round(size * map.planePx) / map.planePx, key = [shape, colour, edge, halo, near, ratio].join(); let stamp = kept.get(key); if (stamp) return stamp;
      const half = Math.ceil(map.planePx * near + halo) * ratio, pen = (stamp = Object.assign(document.createElement('canvas'), { width: 2 * half, height: 2 * half })).getContext('2d'); if (!paths.has(shape)) paths.set(shape, new Path2D(shape)); const path = paths.get(shape);
      pen.setTransform(ratio * near, 0, 0, ratio * near, half, half); pen.lineJoin = 'round'; pen.lineWidth = halo / near; pen.strokeStyle = edge; pen.stroke(path); pen.fillStyle = colour; pen.fill(path); kept.set(key, stamp); return stamp;
    },
    // The pen is left turned: done() puts it straight again after the last one.
    put(ctx, ratio, stamp, at, turn) { const half = stamp.width / 2, c = Math.cos(turn), s = Math.sin(turn); ctx.setTransform(c, s, -s, c, at.x * ratio, at.y * ratio); ctx.drawImage(stamp, -half, -half); },
    done: (ctx, ratio) => ctx.setTransform(ratio, 0, 0, ratio, 0, 0),
  };
}

// Writes names with an edge round the letters, so they can be read over anything.
const widths = new Map();
export function writer(ctx, map, colours) {
  const size = (look) => map.placePx[look] ?? map.labelPx, font = (look) => `${colours.value({ pinned: 'heavy', airport: 'medium', code: 'bold' }[look] ?? 'regular')} ${size(look)}px ${colours.font}`;
  return {
    width(text, look) { const key = `${look}${text}`; if (!widths.has(key)) { ctx.font = font(look); widths.set(key, ctx.measureText(text).width); } return widths.get(key); },
    write(text, x, y, { look, align = 'left', faint = false }) { ctx.font = font(look); ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.lineWidth = map.haloPx; ctx.strokeStyle = colours['map-halo']; ctx.strokeText(text, x, y); ctx.fillStyle = colours[faint ? 'map-label-out' : look in map.placePx ? 'map-place' : 'map-label']; ctx.fillText(text, x, y); },
  };
}

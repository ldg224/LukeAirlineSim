// What the maps draw on top of the ground with: aircraft and names.

// Aircraft are drawn once for each look, on one shared sheet, and then stamped from it, so more than a thousand can move at once.
// A look is { shape: { path, lines, half }, colour, edge, line, halo, px }. half is how far the shape reaches in its own measure, and px how far it should on screen. lines are drawn on top, thinly.
export function createStamps(map) {
  const { sheetPx, sheets: most, linePx } = map.stamps, paths = new Map(), kept = new Map(); let sheets = [];
  const pathOf = (d) => { if (!paths.has(d)) paths.set(d, new Path2D(d)); return paths.get(d); };
  // Draws one with its middle where the pen is.
  function draw(pen, { shape, colour, edge, line, halo, px }) {
    const k = px / shape.half, path = pathOf(shape.path); pen.scale(k, k); pen.lineJoin = 'round'; pen.lineWidth = (2 * halo) / k; pen.strokeStyle = edge; pen.stroke(path); pen.fillStyle = colour; pen.fill(path); pen.lineWidth = linePx / k; pen.strokeStyle = colour; pen.stroke(path);
    if (line && shape.lines) { pen.strokeStyle = line; pen.stroke(pathOf(shape.lines)); }
  }
  // Room for one more on the last sheet. When every sheet is full they are all started again.
  function room(across, tall = across) {
    let at = sheets.at(-1); if (at && at.x + across > sheetPx) { at.x = 0; at.y += at.row; at.row = 0; }
    if (!at || at.y + tall > sheetPx) { if (sheets.length >= most) { sheets = []; kept.clear(); } const sheet = Object.assign(document.createElement('canvas'), { width: sheetPx, height: sheetPx }); at = { sheet, pen: sheet.getContext('2d'), x: 0, y: 0, row: 0 }; sheets.push(at); }
    const spot = { sheet: at.sheet, pen: at.pen, x: at.x, y: at.y, w: across }; at.x += across; at.row = Math.max(at.row, tall); return spot;
  }
  return {
    // The stamp for one look. Asked for once a frame for each look, not for each aircraft.
    of(ratio, look) {
      const { shape, colour, edge, line = '', halo, px } = look, key = [shape.path, colour, edge, line, halo, px, ratio].join(); let stamp = kept.get(key); if (stamp) return stamp;
      const half = Math.ceil((px + halo + 1) * ratio); stamp = room(2 * half); const { pen } = stamp; pen.setTransform(ratio, 0, 0, ratio, stamp.x + half, stamp.y + half); draw(pen, look); kept.set(key, stamp); return stamp;
    },
    // The pen is left turned: done() puts it straight again after the last one.
    put(ctx, ratio, { sheet, x, y, w }, at, turn) { const c = Math.cos(turn), s = Math.sin(turn); ctx.setTransform(c, s, -s, c, at.x * ratio, at.y * ratio); ctx.drawImage(sheet, x, y, w, w, -w / 2, -w / 2, w, w); },
    // One drawn afresh, for when it is big.
    big(ctx, ratio, look, at, turn) { const c = Math.cos(turn) * ratio, s = Math.sin(turn) * ratio; ctx.setTransform(c, s, -s, c, at.x * ratio, at.y * ratio); draw(ctx, look); },
    done: (ctx, ratio) => ctx.setTransform(ratio, 0, 0, ratio, 0, 0),
  };
}

// Airlines' logos, with round corners and the same edge as the letters beside them. Each is fetched once and drawn once for each size, and again() is told when one has come.
export function createLogos(map, again) {
  const { corner } = map.logo, pictures = new Map(), kept = new Map();
  const picture = (url) => { if (!pictures.has(url)) { const img = new Image(); pictures.set(url, img); img.onload = again; img.src = url; } return pictures.get(url); };
  const keyOf = (...parts) => parts.join();
  return {
    // Whether it is drawn already at that size, or there is nothing to draw yet.
    ready: (ratio, url, px, edge) => !url || kept.has(keyOf(url, ratio, px, edge)) || !picture(url).complete,
    // The logo at that size, or nothing until it is here.
    of(ratio, url, px, edge) {
      if (!url) return null; const img = picture(url), key = keyOf(url, ratio, px, edge); if (!img.complete || !img.naturalWidth) return null; if (kept.has(key)) return kept.get(key);
      const halo = map.haloPx / 2, side = Math.ceil((px + 2 * halo) * ratio), canvas = Object.assign(document.createElement('canvas'), { width: side, height: side }), pen = canvas.getContext('2d'), k = Math.min(px / img.naturalWidth, px / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k; pen.setTransform(ratio, 0, 0, ratio, side / 2, side / 2); pen.imageSmoothingQuality = 'high';
      pen.beginPath(); pen.roundRect(-w / 2, -h / 2, w, h, px * corner); pen.lineWidth = map.haloPx; pen.strokeStyle = edge; pen.stroke(); pen.clip(); pen.drawImage(img, -w / 2, -h / 2, w, h); kept.set(key, canvas); return canvas;
    },
    put(ctx, logo, x, y, ratio) { const side = logo.width / ratio, snap = (n) => Math.round((n - side / 2) * ratio) / ratio; ctx.drawImage(logo, snap(x), snap(y), side, side); },
  };
}

// Writes names with an edge round the letters, so they can be read over anything.
const widths = new Map();
export function writer(ctx, map, colours) {
  const size = (look) => map.placePx[look] ?? map.labelPx, font = (look) => `${colours.value({ pinned: 'heavy', airport: 'medium', code: 'bold', flight: 'bold' }[look] ?? 'regular')} ${size(look)}px ${colours.font}`; let set = '';
  const use = (look) => { if (set !== look) { ctx.font = font(look); set = look; } };
  return {
    knows: (text, look) => widths.has(`${look}${text}`),
    width(text, look) { const key = `${look}${text}`; if (!widths.has(key)) { use(look); widths.set(key, ctx.measureText(text).width); } return widths.get(key); },
    write(text, x, y, { look, align = 'left', faint = false }) { use(look); ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.lineWidth = map.haloPx; ctx.strokeStyle = colours['map-halo']; ctx.strokeText(text, x, y); ctx.fillStyle = colours[faint ? 'map-label-out' : look in map.placePx ? 'map-place' : 'map-label']; ctx.fillText(text, x, y); },
  };
}

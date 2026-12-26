// A seat from the front. The pictures are generated and share one scale, so a bigger seat looks bigger. No alt text when its name is beside it.
export const seatPicture = (seat, alt = '') => `<span class="seat-pic"><img src="${esc(seat.picture)}" alt="${esc(alt)}" loading="lazy"></span>`;
// Draws one seat from above, to scale: its cushion, arms and headrest, the floor it takes up, and its bed if it has one. It faces left, as seats do on the cabin plan.
import { esc } from './dom.js';

// sizes writes the row spacing and cushion width beside the drawing: { width, spacing }, already in words.
export function drawSeat(seat, catalog, drawing, { sizes = null, label = '' } = {}) {
  const U = drawing.unitsPerM, n = (v) => (v * U).toFixed(1), rules = catalog.seatDrawing;
  const { installedWidthM: wide, cushionWidthM: soft, depthM: deep, standardPitchM: row } = seat, bed = seat.bedLengthM ?? 0, long = Math.max(row, bed), arm = (wide - soft) / 2, back = deep * drawing.headrestShare;
  const rect = (kind, x, y, w, h, round = drawing.seatRoundM) => `<rect class="${kind}" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(round)}"/>`;
  const out = [rect('s-floor', long - row, 0, row, wide, rules.floorRoundM)];
  if (bed) out.push(rect('s-bed', long - bed, arm, bed, soft));
  if (seat.door) out.push(`<path class="s-wall" d="M${n(long)} 0H${n(long - row)}V${n(wide)}H${n(long)}"/>`);
  out.push(rect('s-arm', long - deep, 0, deep - back, arm), rect('s-arm', long - deep, wide - arm, deep - back, arm), rect('s-soft', long - deep, arm, deep, soft), rect('s-back', long - back, arm, back, soft));
  const text = (x, y, words, turn = '') => `<text x="${n(x)}" y="${n(y)}" font-size="${n(rules.textM)}" ${turn}>${esc(words)}</text>`, line = (x1, y1, x2, y2) => `<path class="s-size" d="M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}"/>`;
  const room = sizes ? rules.sizeRoomM : 0, under = wide + rules.sizeGapM, side = long + rules.sizeGapM, sideText = side + rules.textM + rules.sizeGapM / 2;
  if (sizes) out.push(line(long - row, under, long, under), text(long - row / 2, under + rules.textM + rules.sizeGapM / 2, sizes.spacing), line(side, arm, side, arm + soft), text(sideText, wide / 2, sizes.width, `transform="rotate(${-rules.turn} ${n(sideText)} ${n(wide / 2)})"`));
  const width = long + room, height = wide + room;
  return `<svg class="seat-plan" style="--w:${width.toFixed(2)};--h:${height.toFixed(2)}" viewBox="0 0 ${n(width)} ${n(height)}" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'}>${out.join('')}</svg>`;
}

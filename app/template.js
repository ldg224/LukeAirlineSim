// Painting an aircraft in another program: the white plane to download, and reading the painted picture back in.
import { lightOf, planeOf, regHeight } from './plane.js';

const HEX = 2 ** (2 + 2), sheet = (width, height) => { const canvas = Object.assign(document.createElement('canvas'), { width, height }); return [canvas, canvas.getContext('2d', { willReadFrequently: true })]; };
const whitePlane = async (plane) => { const img = new Image(); img.src = `assets/planes/${plane.id}.webp`; await img.decode(); return img; };
export const templateSize = (world, type) => { const { scale } = world.liveries.template; return [1000 * scale, Math.round(planeOf(world, type).h * scale)]; };
// The artist's own picture of the plane, with nothing around it.
export async function makeTemplate(world, type) {
  const [width, height] = templateSize(world, type), [canvas, c] = sheet(width, height); c.imageSmoothingQuality = 'high'; c.drawImage(await whitePlane(planeOf(world, type)), 0, 0, width, height); return new Promise((done) => { canvas.toBlob(done, 'image/png'); });
}
// Each dot of a picture as red, green, blue and how solid it is. The white plane is laid on white, as a paint app would show it.
function dotsOf(img, width, height, back) { const [, c] = sheet(width, height); c.imageSmoothingQuality = 'high'; if (back) { c.fillStyle = back; c.fillRect(0, 0, width, height); } c.drawImage(img, 0, 0, width, height); return c.getImageData(0, 0, width, height).data; }
const COLOUR = [0, 1, 2], DOT = 2 + 2, SOLID = 2 + 1, FULL = 2 ** (2 * DOT) - 1, light = (d, i) => lightOf([d[i], d[i + 1], d[i + 2]]);
const painted = (mine, white, i, same) => COLOUR.some((k) => Math.abs(mine[i + k] - white[i + k]) > same);
// Whether the windows, doors and shading still show through the paint. If they do, the game must not lay them over the top a second time.
function showsThrough(img, base, plane, { white: back, template: { same, edges: { widthPx: width, apart, least, kept, share, enough } } }) {
  const height = Math.round(width * plane.h / 1000), mine = dotsOf(img, width, height, back), white = dotsOf(base, width, height, back), solid = dotsOf(base, width, height), around = [-apart, apart, -apart * width, apart * width].map((n) => n * DOT); let edges = 0, still = 0;
  const contrast = (d, i) => { const near = around.reduce((n, by) => n + light(d, i + by), 0) / around.length; return (light(d, i) - near) / Math.max(near, 1); };
  for (let y = apart; y < height - apart; y++) for (let x = apart; x < width - apart; x++) {
    const i = (y * width + x) * DOT; if (solid[i + SOLID] < FULL || around.some((by) => solid[i + by + SOLID] < FULL) || !painted(mine, white, i, same)) continue;
    const was = contrast(white, i); if (Math.abs(was) < least) continue; edges++; if (contrast(mine, i) / was > kept) still++;
  }
  return edges >= enough && still / edges > share;
}
// Cuts a painted picture to the aircraft's shape, clears what was left white, and keeps it as small as it has to be. dark says if a registration on it should be white, or is null where nothing is painted. tones are its colours along the tail and the body. whole is showsThrough.
export async function readPainted(world, type, file) {
  const { liveries: rules } = world, plane = planeOf(world, type), t = rules.template, url = URL.createObjectURL(file), img = new Image(); img.src = url;
  try { await img.decode(); } catch { return { problem: 'read' }; } finally { URL.revokeObjectURL(url); }
  const { naturalWidth: w, naturalHeight: h } = img; if (Math.abs((w / h) / (1000 / plane.h) - 1) > t.shapeWithin) return { problem: 'shape' }; if (w < t.widthLeast) return { problem: 'small' };
  // The white plane at the size of the upload, so that both are made smaller in the same way and what was never painted still matches.
  const [base, large] = sheet(w, h); large.imageSmoothingQuality = 'high'; large.drawImage(await whitePlane(plane), 0, 0, w, h); const whole = showsThrough(img, base, plane, rules);
  for (const [width, quality] of t.tries) {
    const height = Math.round(width * plane.h / 1000), [canvas, c] = sheet(width, height), scale = width / 1000, reg = rules.registration.size * (plane.low - plane.top) / 100; c.imageSmoothingQuality = 'high'; c.drawImage(img, 0, 0, width, height); c.globalCompositeOperation = 'destination-in'; c.drawImage(base, 0, 0, width, height);
    const mine = dotsOf(img, width, height, rules.white), white = dotsOf(base, width, height, rules.white), cut = c.getImageData(0, 0, width, height); let kept = 0; for (let i = 0; i < mine.length; i += DOT) if (!painted(mine, white, i, t.same)) cut.data[i + SOLID] = 0; else if (cut.data[i + SOLID]) kept++;
    if (kept < width * height * t.paintedLeast) return { problem: 'blank' }; c.putImageData(cut, 0, 0);
    const data = canvas.toDataURL('image/webp', quality); if (data.length > rules.most.artLetters) continue;
    const colourOf = (x, y, across, down) => { const { data: dots } = c.getImageData(...[x, y, across, down].map((n) => Math.round(n * scale))), sum = [0, 0, 0, 0]; for (let i = 0; i < dots.length; i += DOT) { const seen = dots[i + SOLID]; for (const k of COLOUR) sum[k] += dots[i + k] * seen; sum[SOLID] += seen; } return { rgb: COLOUR.map((k) => sum[k] / (sum[SOLID] || 1)), seen: sum[SOLID] * DOT / dots.length }; };
    const written = colourOf(plane.reg - 2 * reg, regHeight(world, plane) - reg / 2, 2 * 2 * reg, reg), tall = plane.low - plane.top, places = [[plane.tail[0] - reg, plane.tail[1] - reg, 2 * reg, 2 * reg], ...t.tonesAt.map((x) => [x, plane.top + tall / 2, 2 * reg, tall / 2 / 2])];
    const tones = places.map((p) => colourOf(...p)).map(({ rgb, seen }) => (seen < t.seenLeast ? rules.unpainted : `#${rgb.map((n) => Math.round(n).toString(HEX).padStart(2, '0')).join('')}`)); return { data, tones, dark: written.seen < t.seenLeast ? null : lightOf(written.rgb) < rules.registration.paleBelow, whole };
  }
  return { problem: 'big' };
}

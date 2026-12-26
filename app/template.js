// Painting an aircraft in another program: the template to download, and reading the painted picture back in. The template shows only our own outlines, never the drawing itself.
import { lightOf, planeOf, regHeight } from './plane.js';

const HEX = 2 ** (2 + 2), sheet = (width, height) => { const canvas = Object.assign(document.createElement('canvas'), { width, height }); return [canvas, canvas.getContext('2d', { willReadFrequently: true })]; };
async function shapeOf(plane, width, height, colour) {
  const img = new Image(); img.src = `assets/planes/${plane.id}.webp`; await img.decode(); const [canvas, c] = sheet(width, height); c.drawImage(img, 0, 0, width, height); c.globalCompositeOperation = 'source-in'; c.fillStyle = colour; c.fillRect(0, 0, width, height); return canvas;
}
export const templateSize = (world, type) => { const { scale } = world.liveries.template; return [1000 * scale, Math.round(planeOf(world, type).h * scale)]; };
export async function makeTemplate(world, type, words) {
  const plane = planeOf(world, type), t = world.liveries.template, [width, height] = templateSize(world, type), [canvas, c] = sheet(width, height), belly = plane.top + world.liveries.bellyAt * (plane.low - plane.top);
  c.drawImage(await shapeOf(plane, width, height, t.plane), 0, 0); c.save(); c.scale(t.scale, t.scale); c.globalCompositeOperation = 'source-atop'; c.strokeStyle = t.line; c.lineWidth = 1 / t.scale;
  c.stroke(new Path2D(`M0 ${belly}H1000`)); c.stroke(new Path2D(plane.fin)); for (const key of ['engine', 'tips']) if (plane[key]) { const part = new Path2D(plane[key]); c.fillStyle = t.plane; c.fill(part); c.stroke(part); }
  c.fillStyle = t.fixed; for (const key of ['tailplane', 'wing']) if (plane[key]) { const part = new Path2D(plane[key]); c.fill(part); c.stroke(part); } c.restore();
  const edge = await shapeOf(plane, width, height, t.line); c.globalCompositeOperation = 'destination-over'; for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) c.drawImage(edge, x * t.outline, y * t.outline);
  c.globalCompositeOperation = 'source-over'; c.scale(t.scale, t.scale); c.fillStyle = t.words; c.font = `600 ${t.textSize}px Onest`; words.forEach((line, i) => c.fillText(line, t.textAt[0], t.textAt[1] + i * t.lineStep));
  return new Promise((done) => { canvas.toBlob(done, 'image/png'); });
}
// Cuts a painted picture to the aircraft's shape and keeps it as small as it has to be. dark says if a registration on it should be white, or is null where nothing is painted. tones are its colours along the tail and the body, for choosing what to show it on.
export async function readPainted(world, type, file) {
  const plane = planeOf(world, type), t = world.liveries.template, url = URL.createObjectURL(file), img = new Image(); img.src = url;
  try { await img.decode(); } catch { return { problem: 'read' }; } finally { URL.revokeObjectURL(url); }
  const { naturalWidth: w, naturalHeight: h } = img; if (Math.abs((w / h) / (1000 / plane.h) - 1) > t.shapeWithin) return { problem: 'shape' }; if (w < t.widthLeast) return { problem: 'small' };
  for (const [width, quality] of t.tries) {
    const height = Math.round(width * plane.h / 1000), [canvas, c] = sheet(width, height), scale = width / 1000, reg = world.liveries.registration.size * (plane.low - plane.top) / 100; c.drawImage(img, 0, 0, width, height); c.globalCompositeOperation = 'destination-in'; c.drawImage(await shapeOf(plane, width, height, t.plane), 0, 0);
    const data = canvas.toDataURL('image/webp', quality); if (data.length > world.liveries.most.artLetters) continue;
    const colourOf = (x, y, w, h) => { const { data: dots } = c.getImageData(...[x, y, w, h].map((n) => Math.round(n * scale))), sum = [0, 0, 0, 0]; for (let i = 0; i < dots.length; i++) sum[i % sum.length] += dots[i]; const [red, green, blue, seen] = sum.map((n) => n * sum.length / dots.length); return { rgb: [red, green, blue], seen }; };
    const written = colourOf(plane.reg - 2 * reg, regHeight(world, plane) - reg / 2, 2 * 2 * reg, reg), tall = plane.low - plane.top, places = [[plane.tail[0] - reg, plane.tail[1] - reg, 2 * reg, 2 * reg], ...t.tonesAt.map((x) => [x, plane.top + tall / 2, 2 * reg, tall / 2 / 2])];
    const tones = places.map((p) => colourOf(...p)).map(({ rgb, seen }) => (seen < t.seenLeast ? world.liveries.unpainted : `#${rgb.map((n) => Math.round(n).toString(HEX).padStart(2, '0')).join('')}`)); return { data, tones, dark: written.seen < t.seenLeast ? null : lightOf(written.rgb) < world.liveries.registration.paleBelow };
  }
  return { problem: 'big' };
}

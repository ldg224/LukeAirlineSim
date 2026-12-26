// Draws an aircraft from the side in a livery. The only way the game does it, on every page. A page that uses it says needs: ['planes'] and styles: ['plane.tokens', 'plane'].
// The white plane is a photo-like drawing (assets/planes). The paint goes under it, cut to its shape, and its shadows, doors and windows are laid over the top. data/planes.json says where each part is.
import { esc } from './dom.js';
import { coloursOf, liveryOf } from '../sim/systems/brand.js';
import { typeOf } from '../sim/fleet.js';

let made = 0; const widths = new Map(), pen = () => (pen.kept ??= document.createElement('canvas').getContext('2d'));
export const planeOf = (world, type) => { const found = world.planes.types.find((t) => t.id === type); return found?.like ? world.planes.types.find((t) => t.id === found.like) : found ?? null; };
// Which drawing one of the player's aircraft uses: a converted freighter has its own, without cabin windows.
const drawnAs = (world, aircraft) => { const type = typeOf(world, aircraft), freighter = `${type}-freighter`; return aircraft.freighter && planeOf(world, freighter) ? freighter : type; };
// Everything about how an airline looks that a livery is painted with.
export const lookOf = (save) => { const { lettering, mark, pictures, art } = save.brand; return { name: save.airline.name, logo: save.airline.logo, colours: coloursOf(save), lettering, mark, pictures, art }; };
export const paintOf = (look, colour) => look.colours[colour] ?? colour;
export const letteringOf = (world, look) => world.liveries.letterings.find((l) => l.id === look.lettering);
export const inLetters = ({ letters }, text) => (letters === 'upper' ? text.toUpperCase() : letters === 'lower' ? text.toLowerCase() : text);
// The first letters of an airline's name, for a logo made of them.
export const initialsOf = (world, name) => { const words = name.trim().split(/\s+/); return words.slice(0, world.liveries.letterSymbol.most).map((w) => w[0]).join('').toUpperCase(); };
// How light a colour is, counting green twice because eyes do.
export const lightOf = ([red, green, blue]) => (red + 2 * green + blue) / (2 + 2); const partsOf = (hex) => hex.match(/[0-9a-f]{2}/gi).map((x) => Number(`0x${x}`)), bright = (hex) => lightOf(partsOf(hex));
const apart = (a, b) => { const other = partsOf(b), each = partsOf(a).map((x, i) => (x - other[i]) ** 2); return Math.sqrt(each.reduce((n, x) => n + x, 0) / each.length); };
// What a plane is shown on: a colour that none of its parts disappears into. A style for the box around it. types are those whose own painted picture counts too.
export function panelOf(world, livery, look, types) {
  const { shows, list } = world.liveries.panels, own = types.map((type) => livery.painted?.[planeOf(world, type)?.id]).filter(Boolean), plain = own.length < types.length ? ['body', 'belly', 'fin', 'engine'].map((key) => livery.paint[key]).concat(livery.pieces.filter((p) => p.kind === 'pattern' && p.on === 'both').map((p) => p.colour)) : [], seen = [...plain.map((c) => paintOf(look, c)), ...own.flatMap((p) => p.tones)];
  const all = list.map((panel) => ({ ...panel, least: Math.min(...seen.map((c) => apart(c, panel.back))) })), { back, ink } = all.find((x) => x.least >= shows) ?? all.reduce((a, b) => (b.least > a.least ? b : a)); return `--plane-back:${back};--plane-ink:${ink}`;
}
export const regHeight = (world, plane) => plane.top + world.liveries.registration.y / 100 * (plane.low - plane.top);

// How wide a name is for each unit of its size, so a long one can be kept on the plane.
function wide(style, text) {
  const key = [style.id, text].join(); const font = `${style.weight} ${100}px ${style.font}`; if (!widths.has(key) || !document.fonts.check(font)) { const c = pen(); c.font = font; widths.set(key, c.measureText(text).width / 100 + style.space * text.length); } return widths.get(key);
}
// Where a piece sits on this plane: its middle, and how long one hundredth of what it goes on is.
export function placeOf(plane, { on, x, y }) {
  if (on === 'tail') { const unit = plane.top / 100; return { x: plane.tail[0] + (x - 100 / 2) * unit, y: plane.tail[1] + (y - 100 / 2) * unit, unit }; }
  const unit = (plane.low - plane.top) / 100; return { x: x * 1000 / 100, y: plane.top + y * unit, unit };
}
const letters = (style) => `font-family="${style.font}" font-weight="${style.weight}" letter-spacing="${style.space}em" text-anchor="middle" dominant-baseline="central"`;
function pieceIn(world, plane, look, piece, i) {
  const { liveries: rules } = world, { x, y, unit } = placeOf(plane, piece), colour = esc(paintOf(look, piece.colour)), put = (scale) => `transform="translate(${x} ${y}) rotate(${piece.turn}) scale(${scale})"`, size = piece.size * unit, tag = `data-pick="${i}"`;
  if (piece.kind === 'name') { const style = letteringOf(world, look), text = inLetters(style, look.name), long = wide(style, text), scale = Math.min(size, rules.nameWidest / long), from = piece.on === 'tail' ? x : Math.max(x, rules.nameFrom + scale * long / 2); return `<g ${tag} transform="translate(${from} ${y}) rotate(${piece.turn}) scale(${scale})"><text ${letters(style)} font-size="1" fill="${colour}" transform="skewX(${-style.lean})">${esc(text)}</text></g>`; }
  const shape = piece.kind === 'pattern' ? [...rules.patterns, ...rules.symbols].find((s) => s.id === piece.shape) : piece.kind === 'logo' && look.mark ? rules.symbols.find((s) => s.id === look.mark.symbol) : null;
  if (shape) return `<g ${tag} ${put(size / 100)}><path fill="${colour}" d="${shape.path}"/></g>`;
  if (piece.kind === 'logo' && look.mark) { const style = letteringOf(world, look), text = initialsOf(world, look.name); return `<g ${tag} ${put(size / Math.max(1, wide(style, text)))}><text ${letters(style)} font-size="1" fill="${colour}">${esc(text)}</text></g>`; }
  const picture = piece.kind === 'logo' ? look.logo : look.pictures[piece.picture]; return picture ? `<g ${tag} ${put(size)}><image href="${esc(picture)}" x="-.5" y="-.5" width="1" height="1"/></g>` : '';
}
// The colour of whatever is painted at one point of the body, so what is written there can be read on it.
const outlines = new Map(), outline = (path) => { if (!outlines.has(path)) outlines.set(path, new Path2D(path)); return outlines.get(path); };
function colourAt(world, plane, livery, look, x, y) {
  let colour = livery.paint.body;
  for (const p of livery.pieces) {
    const shape = p.kind === 'pattern' && p.on !== 'tail' && [...world.liveries.patterns, ...world.liveries.symbols].find((s) => s.id === p.shape); if (!shape) continue;
    const at = placeOf(plane, p), here = new DOMPoint(x, y).matrixTransform(new DOMMatrix().translate(at.x, at.y).rotate(p.turn).scale(p.size * at.unit / 100).inverse()); if (pen().isPointInPath(outline(shape.path), here.x, here.y)) colour = p.colour;
  }
  return paintOf(look, colour);
}
// The painted plane. registration is written on it, small uses the picture made for lists, label is read out, and over is drawn on top of everything.
export function drawPlane(world, type, livery, look, { registration = '', small = false, label = '', over = '', id = `pl${made++}` } = {}) {
  const plane = planeOf(world, type); if (!plane) return '';
  const { liveries: rules } = world, tall = plane.low - plane.top, file = `assets/planes/${plane.id}${small ? '-small' : ''}.webp`, part = (key) => esc(paintOf(look, livery.paint[key])), plain = (d) => (d ? `<path fill="${rules.unpainted}" d="${d}"/>` : ''), on = (place) => livery.pieces.map((p, i) => (p.on === place ? pieceIn(world, plane, look, p, i) : '')).join('');
  const reg = rules.registration, belly = plane.top + rules.bellyAt * tall, cover = `x="0" width="1000"`, round = `x="-100" y="-100" width="${1000 + 2 * 100}" height="${plane.h + 2 * 100}"`, regY = regHeight(world, plane), own = livery.painted?.[plane.id], art = own && look.art?.[own.picture], dark = registration && (art && own.dark !== null ? own.dark : bright(colourAt(world, plane, livery, look, plane.reg, regY)) < reg.paleBelow);
  return `<svg class="plane-pic" viewBox="0 0 1000 ${plane.h}" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'}><mask id="${id}" maskUnits="userSpaceOnUse" ${round} style="mask-type:alpha"><image href="${file}" width="1000" height="${plane.h}"/></mask><clipPath id="${id}t"><path d="${plane.fin}"/></clipPath><clipPath id="${id}a"><rect ${round}/></clipPath><g mask="url(#${id})" clip-path="url(#${id}a)">
    <rect data-pick="body" ${cover} height="${plane.h}" fill="${part('body')}"/><rect data-pick="belly" ${cover} y="${belly}" height="${plane.h}" fill="${part('belly')}"/>${on('body')}
    <path data-pick="fin" fill="${part('fin')}" d="${plane.fin}"/>${on('both')}<g clip-path="url(#${id}t)">${on('tail')}</g>
    ${plane.engine ? `<path data-pick="engine" fill="${part('engine')}" d="${plane.engine}"/>` : ''}${plane.tips ? `<path data-pick="tips" fill="${part('tips')}" d="${plane.tips}"/>` : ''}${art ? `<image href="${esc(art)}" width="1000" height="${plane.h}" preserveAspectRatio="none"/>` : ''}
    ${registration ? `<text x="${plane.reg}" y="${regY}" font-family="Onest" font-weight="600" text-anchor="middle" dominant-baseline="central" font-size="${reg.size / 100 * tall}" fill="${dark ? reg.pale : reg.colour}">${esc(registration)}</text>` : ''}
    ${plain(plane.tailplane)}${plain(plane.wing)}
    <image class="plane-shade" href="${file}" width="1000" height="${plane.h}"/></g>${over}</svg>`;
}
// One of the player's own aircraft as it looks today, in its box, or nothing if it has no livery yet.
export function wearsNow(world, save, aircraft, { small = true } = {}) {
  const livery = liveryOf(save, aircraft.id), type = drawnAs(world, aircraft); if (!livery || !planeOf(world, type)) return '';
  const look = lookOf(save); return `<span class="plane-box" style="${panelOf(world, livery, look, [type])}">${drawPlane(world, type, livery, look, { small, registration: aircraft.registration, label: `${aircraft.registration} in ${livery.name}` })}</span>`;
}
// The logo made in the game as a small square picture, so every list can show it the way it shows any other.
export async function pictureOf(world, look) {
  const { mark } = look, { liveries: rules, airlineRules: { logoPx: size } } = world, canvas = Object.assign(document.createElement('canvas'), { width: size, height: size }), c = canvas.getContext('2d'), back = rules.backs.find((b) => b.id === mark.back), style = letteringOf(world, look);
  c.translate(size / 2, size / 2); c.scale(size / 100, size / 100); if (back.path) { c.fillStyle = paintOf(look, mark.backColour); c.fill(new Path2D(back.path)); }
  c.translate(back.x, back.y); c.scale(back.symbolSize, back.symbolSize); c.fillStyle = paintOf(look, mark.colour);
  const symbol = rules.symbols.find((s) => s.id === mark.symbol); if (symbol) c.fill(new Path2D(symbol.path)); else { const font = `${style.weight} ${rules.letterSymbol.size}px ${style.font}`; await document.fonts.load(font); c.font = font; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(initialsOf(world, look.name), 0, 0, 100); }
  return canvas.toDataURL('image/png');
}
// A logo with the airline's initials follows its name.
export async function remakeLogo(world, save) { if (save.brand.mark?.symbol === world.liveries.letterSymbol.id) save.airline.logo = await pictureOf(world, lookOf(save)); }

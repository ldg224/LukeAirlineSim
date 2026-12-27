// Draws an aircraft from the side in a livery. The only way the game does it, on every page. A page that uses it says needs: ['planes'] and styles: ['plane.tokens', 'plane'].
// The white plane is the artist's picture (assets/planes). What the player painted is laid over it just as they painted it, cut to its shape. Designs made in the game, and the first paintings, go under its shadows, doors and windows instead (see whole in sim/systems/brand.js). data/planes.json says where each part is.
import { esc } from './dom.js';
import { freighterDrawing, liveryOf, plainLivery } from '../sim/systems/brand.js';
import { typeOf } from '../sim/fleet.js';

let made = 0; const widths = new Map(), pen = () => (pen.kept ??= document.createElement('canvas').getContext('2d'));
export const planeOf = (world, type) => { const found = world.planes.types.find((t) => t.id === type); return found?.like ? world.planes.types.find((t) => t.id === found.like) : found ?? null; };
// Which drawing one of the player's aircraft uses: a converted freighter has its own, without cabin windows.
export const drawnAs = (world, aircraft) => { const type = typeOf(world, aircraft), freighter = freighterDrawing(type); return aircraft.freighter && planeOf(world, freighter) ? freighter : type; };
// What a livery is drawn with besides the livery itself.
export const lookOf = ({ airline: { name, logo }, brand: { pictures, art } }) => ({ name, logo, pictures, art });
const letteringOf = ({ liveries: { letterings } }, livery) => letterings.find((l) => l.id === livery.lettering) ?? letterings[0];
const inLetters = ({ letters }, text) => (letters === 'upper' ? text.toUpperCase() : letters === 'lower' ? text.toLowerCase() : text);
const initialsOf = (world, name) => { const words = name.trim().split(/\s+/); return words.slice(0, world.liveries.letterSymbol.most).map((w) => w[0]).join('').toUpperCase(); };
// How light a colour is, counting green twice because eyes do.
export const lightOf = ([red, green, blue]) => (red + 2 * green + blue) / (2 + 2);
const partsOf = (hex) => hex.match(/[0-9a-f]{2}/gi).map((x) => Number(`0x${x}`)), bright = (hex) => lightOf(partsOf(hex));

export const regHeight = (world, plane) => plane.top + world.liveries.registration.y / 100 * (plane.low - plane.top);

// How wide a name is for each unit of its size, so a long one can be kept on the plane.
function wide(style, text) {
  const key = [style.id, text].join(); const font = `${style.weight} ${100}px ${style.font}`; if (!widths.has(key) || !document.fonts.check(font)) { const c = pen(); c.font = font; widths.set(key, c.measureText(text).width / 100 + style.space * text.length); } return widths.get(key);
}
// Everything from here to drawPlane is for designs made in the game before 27 December 2026, which are built from pieces. Where a piece sits on this plane: its middle, and how long one hundredth of what it goes on is.
function placeOf(plane, { on, x, y }) {
  if (on === 'tail') { const unit = plane.top / 100; return { x: plane.tail[0] + (x - 100 / 2) * unit, y: plane.tail[1] + (y - 100 / 2) * unit, unit }; }
  const unit = (plane.low - plane.top) / 100; return { x: x * 1000 / 100, y: plane.top + y * unit, unit };
}
const letters = (style) => `font-family="${style.font}" font-weight="${style.weight}" letter-spacing="${style.space}em" text-anchor="middle" dominant-baseline="central"`;
function pieceIn(world, plane, livery, look, piece) {
  const { liveries: rules } = world, { x, y, unit } = placeOf(plane, piece), colour = esc(piece.colour), put = (scale) => `transform="translate(${x} ${y}) rotate(${piece.turn}) scale(${scale})"`, size = piece.size * unit, symbol = piece.kind === 'logo' ? livery.symbol : undefined;
  if (piece.kind === 'name') { const style = letteringOf(world, livery), text = inLetters(style, look.name), long = wide(style, text), scale = Math.min(size, rules.nameWidest / long), from = piece.on === 'tail' ? x : Math.max(x, rules.nameFrom + scale * long / 2); return `<g transform="translate(${from} ${y}) rotate(${piece.turn}) scale(${scale})"><text ${letters(style)} font-size="1" fill="${colour}" transform="skewX(${-style.lean})">${esc(text)}</text></g>`; }
  const shape = piece.kind === 'pattern' ? [...rules.patterns, ...rules.symbols].find((s) => s.id === piece.shape) : symbol && rules.symbols.find((s) => s.id === symbol);
  if (shape) return `<g ${put(size / 100)}><path fill="${colour}" d="${shape.path}"/></g>`;
  if (symbol) { const style = letteringOf(world, livery), text = initialsOf(world, look.name); return `<g ${put(size / Math.max(1, wide(style, text)))}><text ${letters(style)} font-size="1" fill="${colour}">${esc(text)}</text></g>`; }
  const picture = piece.kind === 'logo' ? look.logo : look.pictures[piece.picture]; return picture ? `<g ${put(size)}><image href="${esc(picture)}" x="-.5" y="-.5" width="1" height="1"/></g>` : '';
}
// The colour of whatever is painted at one point of the body, so what is written there can be read on it.
const outlines = new Map(), outline = (path) => { if (!outlines.has(path)) outlines.set(path, new Path2D(path)); return outlines.get(path); };
function colourAt(world, plane, livery, x, y) {
  let colour = livery.paint.body;
  for (const p of livery.pieces) {
    const shape = p.kind === 'pattern' && p.on !== 'tail' && [...world.liveries.patterns, ...world.liveries.symbols].find((s) => s.id === p.shape); if (!shape) continue;
    const at = placeOf(plane, p), here = new DOMPoint(x, y).matrixTransform(new DOMMatrix().translate(at.x, at.y).rotate(p.turn).scale(p.size * at.unit / 100).inverse()); if (pen().isPointInPath(outline(shape.path), here.x, here.y)) colour = p.colour;
  }
  return colour;
}
// The painted plane. registration is written on it, small uses the picture made for lists, and label is read out.
export function drawPlane(world, type, livery, look, { registration = '', small = false, label = '', id = `pl${made++}` } = {}) {
  const plane = planeOf(world, type); if (!plane) return '';
  const { liveries: rules } = world, tall = plane.low - plane.top, file = `assets/planes/${plane.id}${small ? '-small' : ''}.webp`, part = (key) => esc(livery.paint[key]), plain = (d) => (d ? `<path fill="${rules.unpainted}" d="${d}"/>` : ''), on = (place) => livery.pieces.map((p) => (p.on === place ? pieceIn(world, plane, livery, look, p) : '')).join('');
  const reg = rules.registration, { show = true, colour = null } = livery.registration ?? {}, cover = `x="0" width="1000"`, round = `x="-100" y="-100" width="${1000 + 2 * 100}" height="${plane.h + 2 * 100}"`, regY = regHeight(world, plane), own = livery.painted[plane.id], art = own && look.art[own.picture], dark = registration && show && !colour && (art && own.dark !== null ? own.dark : bright(colourAt(world, plane, livery, plane.reg, regY)) < reg.paleBelow);
  const painting = art ? `<image href="${esc(art)}" width="1000" height="${plane.h}" preserveAspectRatio="none"/>` : '', written = registration && show ? `<text x="${plane.reg}" y="${regY}" font-family="Onest" font-weight="600" text-anchor="middle" dominant-baseline="central" font-size="${reg.size / 100 * tall}" fill="${esc(colour ?? (dark ? reg.pale : reg.colour))}">${esc(registration)}</text>` : '';
  return `<svg class="plane-pic" viewBox="0 0 1000 ${plane.h}" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'}><mask id="${id}" maskUnits="userSpaceOnUse" ${round} style="mask-type:alpha"><image href="${file}" width="1000" height="${plane.h}"/></mask><clipPath id="${id}t"><path d="${plane.fin}"/></clipPath><clipPath id="${id}a"><rect ${round}/></clipPath><g mask="url(#${id})" clip-path="url(#${id}a)">
    <rect ${cover} height="${plane.h}" fill="${part('body')}"/><rect ${cover} y="${plane.top + rules.bellyAt * tall}" height="${plane.h}" fill="${part('belly')}"/>${on('body')}
    <path fill="${part('fin')}" d="${plane.fin}"/>${on('both')}<g clip-path="url(#${id}t)">${on('tail')}</g>
    ${plane.engine ? `<path fill="${part('engine')}" d="${plane.engine}"/>` : ''}${plane.tips ? `<path fill="${part('tips')}" d="${plane.tips}"/>` : ''}${own?.whole ? '' : `${painting}${written}`}
    ${plain(plane.tailplane)}${plain(plane.wing)}
    <image class="plane-shade" href="${file}" width="1000" height="${plane.h}"/>${own?.whole ? `${painting}${written}` : ''}</g></svg>`;
}
// One of the player's own aircraft as it looks today, in its box: painted, or plain white. Nothing if its type has no drawing.
export function wearsNow(world, save, aircraft, { small = true } = {}) {
  const livery = liveryOf(save, aircraft.id), type = drawnAs(world, aircraft); if (!planeOf(world, type)) return '';
  return `<span class="plane-box">${drawPlane(world, type, livery ?? plainLivery(world), lookOf(save), { small, registration: aircraft.registration, label: livery ? `${aircraft.registration} in ${livery.name}` : `${aircraft.registration}, not painted yet` })}</span>`;
}
// Whether that is more than plain white: its livery has a painting for its type, or a design made in the game.
export const isPainted = (world, save, aircraft) => { const livery = liveryOf(save, aircraft.id); return Boolean(livery && (livery.pieces.length || livery.painted[planeOf(world, drawnAs(world, aircraft))?.id])); };

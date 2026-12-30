// Draws an aircraft from the side in a livery. The only way the game does it, on every page. A page that uses it says needs: ['planes'] and styles: ['plane.tokens', 'plane'].
// The white plane is the artist's picture (assets/planes). What the player painted is laid over it just as they painted it, cut to its shape. The first paintings go under its shadows, doors and windows instead (see whole in sim/systems/brand.js). data/planes.json says where each part is.
import { esc } from './dom.js';
import { freighterDrawing, liveryOf } from '../sim/systems/brand.js';
import { wornFor } from '../sim/regional-brands.js';
import { typeOf } from '../sim/fleet.js';

let made = 0;
export const planeOf = (world, type) => { const found = world.planes.types.find((t) => t.id === type); return found?.like ? world.planes.types.find((t) => t.id === found.like) : found ?? null; };
// Which drawing one of the player's aircraft uses: a converted freighter has its own, without cabin windows.
export const drawnAs = (world, aircraft) => { const type = typeOf(world, aircraft), freighter = freighterDrawing(type); return aircraft.freighter && planeOf(world, freighter) ? freighter : type; };
// How light a colour is, counting green twice because eyes do.
export const lightOf = ([red, green, blue]) => (red + 2 * green + blue) / (2 + 2);
export const regHeight = (world, plane) => plane.top + world.liveries.registration.y / 100 * (plane.low - plane.top);

// The registration written on a plane, and the frame round a finished drawing.
const letters = (world, plane, text, colour) => (text ? `<text x="${plane.reg}" y="${regHeight(world, plane)}" font-family="Onest" font-weight="600" text-anchor="middle" dominant-baseline="central" font-size="${world.liveries.registration.size / 100 * (plane.low - plane.top)}" fill="${esc(colour)}">${esc(text)}</text>` : '');
const framed = (plane, label, drawn) => `<svg class="plane-pic" viewBox="0 0 1000 ${plane.h}" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'}>${drawn}</svg>`;
// The plane in a livery, or plain white without one or where it has no painting for this kind. art is the airline's pictures (save.brand.art). registration is written on it, small uses the picture made for lists, and label is read out.
export function drawPlane(world, type, livery, art, { registration = '', small = false, label = '', id = `pl${made++}` } = {}) {
  const plane = planeOf(world, type); if (!plane) return '';
  const { liveries: { registration: reg, unpainted, white } } = world, { show = true, colour = null } = livery?.registration ?? {}, own = livery?.painted[plane.id], across = `width="1000" height="${plane.h}"`, round = `x="-100" y="-100" width="${1000 + 2 * 100}" height="${plane.h + 2 * 100}"`;
  const picture = (look = '') => `<image ${look} href="assets/planes/${plane.id}${small ? '-small' : ''}.webp" ${across}/>`, plain = (d) => (d ? `<path fill="${unpainted}" d="${d}"/>` : '');
  const written = letters(world, plane, show && registration, colour ?? (own?.dark ? reg.pale : reg.colour)), painting = own ? `<image href="${esc(art[own.picture])}" ${across} preserveAspectRatio="none"/>${written}` : '';
  // The plane's own shape cuts the painting, with white behind it so that the edge is all paint.
  const drawn = own ? `<mask id="${id}" maskUnits="userSpaceOnUse" ${round} style="mask-type:alpha">${picture()}</mask><clipPath id="${id}a"><rect ${round}/></clipPath><g mask="url(#${id})" clip-path="url(#${id}a)"><rect ${across} fill="${white}"/>${own.whole ? `${picture()}${painting}` : `${painting}${plain(plane.tailplane)}${plain(plane.wing)}${picture('class="plane-shade"')}`}</g>` : `${picture()}${written}`;
  return framed(plane, label, drawn);
}
// The plane in the paint of another airline, or of one that is gone (livery is its id). Plain white where there is no picture of it. painted in data/planes.json says which there are, and dark means the registration goes on in white. For the player's own paint livery is 'you', design is which of the player's liveries, and save is where they are.
export function paintedFor(world, livery, type, { registration = '', small = false, label = '', save = null, design = null } = {}) {
  if (livery === 'you') return drawPlane(world, type, save?.brand.liveries.find((l) => l.id === design) ?? null, save?.brand.art, { registration, small, label });
  const plane = planeOf(world, type), found = plane && world.planes.painted[livery]?.[plane.id], { pale, colour } = world.liveries.registration; if (!found) return drawPlane(world, type, null, null, { registration, small, label });
  return framed(plane, label, `<image href="assets/liveries/${esc(livery)}/${plane.id}${small ? '-small' : ''}.webp" width="1000" height="${plane.h}"/>${letters(world, plane, registration, found.dark ? pale : colour)}`);
}
// An aircraft of an airline that runs itself, as far as its new paint has come (see sim/living-paint.js): the full design, white with only the fin painted, or the paint it came in with the new logo and name stuck on.
export function paintedSoFar(world, airline, type, { step, was }, { registration = '', small = false, label = '' } = {}) {
  // A real player's is white with its name on, beside its logo if it has one.
  const plane = planeOf(world, type), livery = airline.square, badge = airline.player ? airline.logo : `assets/logos/${livery}-small.webp`; if (!plane || (!airline.player && (step === 'full' || was === livery))) return paintedFor(world, livery, type, { registration, small, label });
  const { registration: reg, steps: { finFrom, sticker }, white } = world.liveries, end = small ? '-small' : '', old = step === 'sticker' && was && world.planes.painted[was]?.[plane.id], image = (path) => `<image href="assets/${path}${end}.webp" width="1000" height="${plane.h}"/>`, written = letters(world, plane, registration, old?.dark ? reg.pale : reg.colour), body = plane.low - plane.top;
  if (step === 'tail') { const id = `pl${made++}`, from = plane.tail[0] - finFrom; return framed(plane, label, `${image(`planes/${plane.id}`)}${world.planes.painted[livery]?.[plane.id] ? `<clipPath id="${id}"><rect x="${from}" y="0" width="${1000 - from}" height="${plane.top}"/></clipPath><g clip-path="url(#${id})">${image(`liveries/${esc(livery)}/${plane.id}`)}</g>` : ''}${written}`); }
  const { x, pad } = sticker, size = (sticker.size / 100) * body, y = plane.top + (sticker.y / 100) * body, font = size - 2 * pad, across = (badge ? size + pad : 2 * pad) + airline.name.length * font * sticker.wide;
  return framed(plane, label, `${old ? image(`liveries/${esc(was)}/${plane.id}`) : image(`planes/${plane.id}`)}<rect x="${x}" y="${y}" width="${across}" height="${size}" rx="${pad}" fill="${white}"/>${badge ? `<image href="${esc(badge)}" x="${x}" y="${y}" width="${size}" height="${size}"/>` : ''}<text x="${x + (badge ? size + pad : pad)}" y="${y + size / 2}" font-family="Onest" font-weight="700" dominant-baseline="central" font-size="${font}" fill="${reg.colour}">${esc(airline.name)}</text>${written}`);
}
// Whether a regional brand (sim/regional-brands.js) has a painting for a kind of aircraft.
export const hasPaint = (world, brand, type) => Boolean(brand?.livery?.painted[planeOf(world, type)?.id]);
// The drawing for one of another airline's aircraft.
const theirDrawing = (world, { type, freighter }) => (freighter && planeOf(world, freighterDrawing(type)) ? freighterDrawing(type) : type);
// Another player's aircraft in that player's own paint, or in the old paint of the airline it came from. Nothing when there is no picture of it. world.paints has what came on their cards.
export function inTheirPaint(world, airline, aircraft, { small = true } = {}) {
  const { wears, registration = '' } = aircraft, type = theirDrawing(world, aircraft), all = world.paints?.get(airline.id), livery = all?.liveries[wears]; if (wears === undefined) return '';
  if (hasPaint(world, { livery }, type)) return drawPlane(world, type, livery, all.art, { registration, small, label: registration && `${registration} in the paint of ${airline.name}` });
  return typeof wears === 'string' && world.planes.painted[wears]?.[planeOf(world, type)?.id] ? paintedFor(world, wears, type, { registration, small, label: registration && `${registration}, in the paint it came in` }) : '';
}
// One of the player's own aircraft as it looks today, in its box: painted, plain white, or still in the paint it came in (wears, until it is painted). Nothing if its type has no drawing.
export function wearsNow(world, save, aircraft, { small = true } = {}) {
  const livery = liveryOf(save, aircraft.id), type = drawnAs(world, aircraft), { registration, wears, wearsDesign } = aircraft; if (!planeOf(world, type)) return '';
  // One that flies for another airline wears that one's paint, when its game has sent any.
  const sold = wornFor(world, save, aircraft); if (hasPaint(world, sold, type)) return `<span class="plane-box">${drawPlane(world, type, sold.livery, sold.art, { small, registration, label: `${registration} in the paint of ${sold.name}` })}</span>`;
  if (wears !== undefined) return `<span class="plane-box">${paintedFor(world, wears, type, { save, design: wearsDesign, small, registration, label: `${registration}, ${wears ? 'in the paint it came in' : 'not painted yet'}` })}</span>`;
  return `<span class="plane-box">${drawPlane(world, type, livery, save.brand.art, { small, registration, label: livery ? `${registration} in ${livery.name}` : `${registration}, not painted yet` })}</span>`;
}
// Whether that is the player's own paint: its livery has a painting for its type, and it isn't still in the paint it came in.
export const isPainted = (world, save, aircraft) => aircraft.wears === undefined && Boolean(liveryOf(save, aircraft.id)?.painted[planeOf(world, drawnAs(world, aircraft))?.id]);

// Pictures of aircraft: one of the player's own, with its registration and its livery if it has one, or any type in plain white. A type that has left the game may have no drawing, and is a plain panel.
// A page that uses this says needs: ['planes'] and styles: ['plane.tokens', 'plane', 'aircraft-picture']. look is the page's own class for it.
import { esc } from './dom.js';
import { drawPlane, hasPaint, inTheirPaint, isPainted, paintedFor, paintedSoFar, planeOf, wearsNow } from './plane.js';
import { typeOf } from '../sim/fleet.js';
import { usedOn } from '../sim/aircraft-market.js';

const typeName = (world, type) => world.aircraftTypes.types.find((t) => t.id === type).name;
const fit = (picture, look) => `<span class="plane-fit ${look}">${picture}</span>`;
// Lists use the small pictures and fetch each one as it comes into view. A freighter has its own drawing, without cabin windows.
export function pictureOfType(world, type, look = '', { small = true, freighter = false } = {}) {
  const drawn = (freighter && planeOf(world, `${type}-freighter`)) || planeOf(world, type);
  return fit(`<span class="plane-box">${drawn ? `<img src="assets/planes/${esc(drawn.id)}${small ? '-small' : ''}.webp" alt="" ${small ? 'loading="lazy"' : ''}>` : ''}</span>`, look);
}
export function pictureOfPlane(world, save, plane, look = '', { small = true } = {}) {
  const worn = wearsNow(world, save, plane, { small }); return worn ? fit(worn, look) : pictureOfType(world, typeOf(world, plane), look, { small, freighter: Boolean(plane.freighter) });
}
// One on the Used Market, with its registration and the paint its last airline left on it.
export function pictureOfListing(world, save, x, look = '', { small = true } = {}) { return planeOf(world, x.type) ? fit(`<span class="plane-box">${paintedFor(world, x.livery, x.type, { save, design: x.design, small, registration: x.registration, label: `${x.registration}, a ${typeName(world, x.type)}` })}</span>`, look) : pictureOfType(world, x.type, look, { small }); }
// brand is the regional brand it flies as, if any.
// One of another airline's, with its registration, or a type in that airline's full design without one. Before The Great Reset theirs are plain white.
const STEPS = { full: 'in its full design', tail: 'white with a painted tail', sticker: 'with a sticker on its old paint' };
export function pictureOfTheirs(world, airline, aircraft, look = '', { small = true } = {}) {
  const { type, registration = '', brand = null, sold = false, paint = { step: airline.player ? 'sticker' : 'full', was: null } } = aircraft, painted = hasPaint(world, brand, type), own = airline.player && !(sold && painted) ? inTheirPaint(world, airline, aircraft, { small }) : ''; if (own) return fit(`<span class="plane-box">${own}</span>`, look);
  if (painted) return fit(`<span class="plane-box">${drawPlane(world, type, brand.livery, brand.art, { registration, small, label: registration && `${registration} in the paint of ${brand.name}` })}</span>`, look);
  if (brand) airline = { ...airline, name: brand.name, logo: brand.logo };
  return (airline.square || airline.player) && planeOf(world, type) ? fit(`<span class="plane-box">${paintedSoFar(world, airline, type, paint, { registration, small, label: registration && `${registration}, ${airline.player ? 'white with its name on' : STEPS[paint.step]}` })}</span>`, look) : pictureOfType(world, type, look, { small });
}
// One picture for a whole airline: its first painted aircraft, or its first one if none is. Nothing while it has no aircraft.
export function pictureOfFleet(world, save, look = '', more = {}) { const best = save.fleet.find((plane) => isPainted(world, save, plane)) ?? save.fleet[0]; return best ? pictureOfPlane(world, save, best, look, more) : ''; }
// For a page with no aircraft yet: the one that costs least to lease today.
export function pictureToFind(world, save, at) { const [x] = [...usedOn(world, save, at)].sort((a, b) => a.weekly - b.weekly); return x ? pictureOfType(world, x.type, '', { small: false }) : ''; }

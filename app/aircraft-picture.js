// Pictures of aircraft: one of the player's own as it is painted, or its type in plain white. A type that has left the game may have no drawing, and is a plain panel.
// A page that uses this says needs: ['planes'] and styles: ['plane.tokens', 'plane', 'aircraft-picture']. look is the page's own class for it.
import { esc } from './dom.js';
import { lookOf, panelOf, planeOf, wearsNow } from './plane.js';
import { typeOf } from '../sim/fleet.js';
import { liveryOf } from '../sim/systems/brand.js';

const fit = (picture, look) => `<span class="plane-fit ${look}">${picture}</span>`;
// Lists use the small pictures and fetch each one as it comes into view. A freighter has its own drawing, without cabin windows.
export function pictureOfType(world, type, look = '', { small = true, freighter = false } = {}) {
  const drawn = (freighter && planeOf(world, `${type}-freighter`)) || planeOf(world, type);
  return fit(`<span class="plane-box is-white">${drawn ? `<img src="assets/planes/${esc(drawn.id)}${small ? '-small' : ''}.webp" alt="" ${small ? 'loading="lazy"' : ''}>` : ''}</span>`, look);
}
export function pictureOfPlane(world, save, plane, look = '', { small = true } = {}) {
  const worn = wearsNow(world, save, plane, { small }); return worn ? fit(worn, look) : pictureOfType(world, typeOf(world, plane), look, { small, freighter: Boolean(plane.freighter) });
}
// The colours a painted aircraft is shown on, for a whole banner. Nothing for one without a livery.
export function panelFor(world, save, plane) {
  const livery = liveryOf(save, plane.id), type = typeOf(world, plane), drawn = plane.freighter && planeOf(world, `${type}-freighter`) ? `${type}-freighter` : type; return livery && planeOf(world, drawn) ? panelOf(world, livery, lookOf(save), [drawn]) : '';
}

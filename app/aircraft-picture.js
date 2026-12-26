// Pictures of aircraft: one of the player's own, with its registration and its livery if it has one, or any type in plain white. A type that has left the game may have no drawing, and is a plain panel.
// A page that uses this says needs: ['planes'] and styles: ['plane.tokens', 'plane', 'aircraft-picture']. look is the page's own class for it.
import { esc } from './dom.js';
import { planeOf, wearsNow } from './plane.js';
import { typeOf } from '../sim/fleet.js';

const fit = (picture, look) => `<span class="plane-fit ${look}">${picture}</span>`;
// Lists use the small pictures and fetch each one as it comes into view. A freighter has its own drawing, without cabin windows.
export function pictureOfType(world, type, look = '', { small = true, freighter = false } = {}) {
  const drawn = (freighter && planeOf(world, `${type}-freighter`)) || planeOf(world, type);
  return fit(`<span class="plane-box">${drawn ? `<img src="assets/planes/${esc(drawn.id)}${small ? '-small' : ''}.webp" alt="" ${small ? 'loading="lazy"' : ''}>` : ''}</span>`, look);
}
export function pictureOfPlane(world, save, plane, look = '', { small = true } = {}) {
  const worn = wearsNow(world, save, plane, { small }); return worn ? fit(worn, look) : pictureOfType(world, typeOf(world, plane), look, { small, freighter: Boolean(plane.freighter) });
}

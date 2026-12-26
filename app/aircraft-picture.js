// Pictures of aircraft: one of the player's own as it is painted, or its type in plain white. Only the types with a drawing in data/aircraft.json have one.
// A page that uses this says styles: ['plane.tokens', 'plane', 'aircraft-picture'], and needs: ['planes'] too for the player's own.
import { esc } from './dom.js';
import { wearsNow } from './plane.js';
import { typeFacts, typeOf } from '../sim/fleet.js';

const fit = (picture, look) => `<span class="plane-fit ${look}">${picture}</span>`;
export function pictureOfType(world, type, look = '', { small = true } = {}) {
  const { drawing } = typeFacts(world, type); return drawing ? fit(`<span class="plane-box is-white"><img src="assets/planes/${esc(drawing)}${small ? '-small' : ''}.webp" alt=""></span>`, look) : '';
}
export function pictureOfPlane(world, save, plane, look = '', { small = true } = {}) {
  const type = typeOf(world, plane), white = pictureOfType(world, type, look, { small }), worn = white && wearsNow(world, save, plane, { small }); return worn ? fit(worn, look) : white;
}

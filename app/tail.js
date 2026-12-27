// An airline's badge: its square logo or its own drawn tail if it has one, or a plain tail in its colour. The only way the game draws one, for the player's airline (save.airline) and all the others.
import { esc } from './dom.js';

// A square logo comes in two sizes, and the browser takes the one that suits, once it is about to be seen.
const square = (id) => `<img class="tail" src="assets/logos/${esc(id)}-small.webp" srcset="assets/logos/${esc(id)}-small.webp 72w, assets/logos/${esc(id)}.webp 212w" sizes="auto" loading="lazy" alt="">`;

export const tail = (airline) => airline.square ? square(airline.square) : airline.logo ? `<img class="tail" src="${esc(airline.logo)}" alt="">` : airline.symbol ? `<img class="tail" src="assets/tails/${esc(airline.symbol)}.svg" alt="">` : `<svg class="tail" aria-hidden="true" style="--c:${esc(airline.colour)}"><use href="assets/tails.svg#fin"/></svg>`;
// Where the picture of its badge is, for drawing on a map. A plain tail has none.
export const logoOf = (airline) => airline.square ? `assets/logos/${airline.square}-small.webp` : airline.logo ?? (airline.symbol ? `assets/tails/${airline.symbol}.svg` : null);
// The badge and the name together, wherever an airline is named.
export const named = (airline) => `<span class="airline-name">${tail(airline)}<span>${esc(airline.name)}</span></span>`;

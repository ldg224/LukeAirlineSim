// An airline's badge: its own drawn tail if it has one, or a plain one in its colour. The only way the game draws one, for the player's airline (save.airline) and all the others.
import { esc } from './dom.js';

export const tail = (airline) => airline.logo ? `<img class="tail" src="${esc(airline.logo)}" alt="">` : airline.symbol ? `<img class="tail" src="assets/tails/${esc(airline.symbol)}.svg" alt="">` : `<svg class="tail" aria-hidden="true" style="--c:${esc(airline.colour)}"><use href="assets/tails.svg#fin"/></svg>`;
// The badge and the name together, wherever an airline is named.
export const named = (airline) => `<span class="airline-name">${tail(airline)}<span>${esc(airline.name)}</span></span>`;

// An airline's badge: a small tail in its colour, with its symbol if it has one. The only way the game draws one, for the player's airline (save.airline) and all the others.
import { esc } from './dom.js';

const part = (id) => `<use href="assets/tails.svg#${esc(id)}"/>`;
export const tail = (airline) => `<svg class="tail" aria-hidden="true" style="color:${esc(airline.colour)}">${part('fin')}${airline.symbol ? part(airline.symbol) : ''}</svg>`;
// The badge and the name together, wherever an airline is named.
export const named = (airline) => `<span class="airline-name">${tail(airline)}<span>${esc(airline.name)}</span></span>`;

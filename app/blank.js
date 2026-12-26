// A page that hasn't been made yet: its title and nothing else.
import { esc, pageHead } from './dom.js';
export const blank = (root, { page }) => { root.innerHTML = `<div class="page">${pageHead(esc(page.title ?? page.name))}</div>`; };

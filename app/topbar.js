// The bar along the top: one search for everything, the cash, and the time at home and in UTC. Ctrl K goes to the search from anywhere.
import { esc, icon, placeName } from './dom.js';
import { bindPicker, searchAll } from './picker.js';

let bound = false;
const isMac = /mac|iphone|ipad/i.test(navigator.platform);

// Gives back the clock's timer, so it can be stopped when another page is drawn.
export function drawBar(bar, { world, save, fmt, home, now, isPhone, page, open }) {
  // A page that shows the cash itself says so in data/menu.json, so no figure is on a page twice.
  bar.innerHTML = `<div class="picker search">${icon('search')}<input id="find" type="search" autocomplete="off" spellcheck="false" aria-label="Search the whole game" aria-keyshortcuts="Control+K Meta+K" role="combobox" aria-expanded="false" aria-controls="find-list" aria-autocomplete="list"><kbd aria-hidden="true">${isMac ? '⌘' : 'Ctrl'} K</kbd><ul id="find-list" role="listbox" aria-label="Results" hidden></ul></div>
    ${page.showsCash ? '' : '<p class="bar-cash"><span>Cash</span><b data-cash></b></p>'}<p class="clocks"><b data-clock-home></b><span data-clock-utc></span></p>`;
  const box = bar.querySelector('#find');
  bindPicker(box, bar.querySelector('#find-list'), { find: (text) => searchAll(world, save, text), nothing: 'Nothing found. Try a page, city, airport code, airline or aircraft.', onPick: (x) => { box.value = ''; box.blur(); open(x.go); } });
  shapeBar(bar, isPhone());
  if (!bound) { bound = true; addEventListener('keydown', toSearch); }
  const tick = () => { bar.querySelector('[data-clock-home]').textContent = `${fmt.time(now(), home.zone)} ${placeName(home)}`; bar.querySelector('[data-clock-utc]').textContent = `${fmt.time(now(), 'UTC')} UTC`; };
  tick(); return setInterval(tick, world.settings.ui.clockRefreshMs);
}
// What changes between a phone and a computer, without losing what has been typed.
export const shapeBar = (bar, isPhone) => { bar.querySelector('#find').placeholder = isPhone ? 'Search' : 'Search Pages, Airports, Airlines and Aircraft'; };
export function refreshBar(bar, { save, fmt }) {
  const cash = bar?.querySelector('[data-cash]'); if (!cash) return;
  cash.textContent = fmt.money(save.cash); cash.classList.toggle('bad', save.cash < 0);
}
// Nothing behind an open box can be reached, so the shortcut waits until it is shut.
function toSearch(e) {
  const box = document.getElementById('find'); if (!box || e.altKey || e.shiftKey || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'k' || document.querySelector('dialog:modal')) return;
  e.preventDefault(); box.focus(); box.select();
}

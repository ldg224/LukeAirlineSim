// The menu: pages in folders that open and close, all from data/menu.json. On a phone the folders are tabs along the bottom, and each opens a sheet.
import { esc, icon } from './dom.js';
import { pagesIn } from './pages.js';
import { readText, writeText } from './store.js';

let scrolled = 0;

export function drawMenu(nav, { menu, key, page, isPhone }) {
  // What the player opened or closed. A folder nobody has touched starts closed, and the folders inside it start open.
  const chosen = (() => { try { return JSON.parse(readText(key)) ?? {}; } catch { return {}; } })(), holds = (x) => pagesIn([x]).some((p) => p.page === page), id = (x) => `menu-${esc(x.folder)}`;
  const link = (x) => `<a href="#${esc(x.page)}" ${x.page === page ? 'aria-current="page"' : ''}>${x.icon ? icon(x.icon) : ''}<span>${esc(x.name)}</span>${x.count ? `<em class="count" data-count="${esc(x.count)}" hidden></em>` : ''}</a>`;
  const button = (x, open, mark) => `<button type="button" data-folder="${esc(x.folder)}" class="${holds(x) ? 'has-page' : ''}" aria-expanded="${open}" aria-controls="${id(x)}">${x.icon ? icon(x.icon) : ''}<span>${esc(x.name)}</span>${mark}</button>`;
  const list = (items, inside) => `<ul>${items.map((x) => `<li>${x.holds ? `${button(x, holds(x) || (chosen[x.folder] ?? Boolean(inside)), icon('chevron-right'))}<div class="folder" id="${id(x)}">${list(x.holds, true)}</div>` : link(x)}</li>`).join('')}</ul>`;
  const sheet = (x) => `${button(x, false, '')}<div class="sheet" id="${id(x)}">${list(x.holds, x.tab)}</div>`;

  if (isPhone) {
    const tabs = [...menu.filter((x) => x.tab), { folder: 'more', name: 'More', icon: 'menu', holds: menu.filter((x) => !x.tab) }];
    nav.innerHTML = `<ul class="tabs-bar">${tabs.map((x) => `<li>${x.holds ? sheet(x) : link(x)}</li>`).join('')}</ul><div class="menu-veil"></div>`;
  } else nav.innerHTML = `<div class="menu-list">${list(menu.filter((x) => !x.end), false)}</div>${list(menu.filter((x) => x.end), false)}`;

  const box = nav.querySelector('.menu-list'), sheets = [...nav.querySelectorAll('.tabs-bar > li > button')], shut = () => sheets.forEach((b) => b.setAttribute('aria-expanded', false));
  if (box) { box.scrollTop = scrolled; box.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }); scrolled = box.scrollTop; box.onscroll = () => { scrolled = box.scrollTop; }; }
  nav.onclick = (e) => {
    const b = e.target.closest('[data-folder]'); if (!b) { if (e.target.closest('a, .menu-veil')) shut(); return; }
    const open = b.getAttribute('aria-expanded') !== 'true'; if (sheets.includes(b)) { shut(); b.setAttribute('aria-expanded', open); return; }
    b.setAttribute('aria-expanded', open); chosen[b.dataset.folder] = open; writeText(key, JSON.stringify(chosen));
    // Once it has opened, bring all of it into view.
    if (open) Promise.all(b.nextElementSibling.getAnimations().map((run) => run.finished)).then(() => { b.parentElement.scrollIntoView({ block: 'nearest' }); b.scrollIntoView({ block: 'nearest' }); }, () => {});
  };
  nav.onkeydown = (e) => { const b = sheets.find((x) => x.getAttribute('aria-expanded') === 'true'); if (e.key === 'Escape' && b) { shut(); b.focus(); } };
}

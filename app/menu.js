// The menu: the pages always in view, the player's favourites, then every other page in folders that open and close, all from data/menu.json. On a phone the folders are tabs along the bottom, and each opens a sheet.
import { esc, icon } from './dom.js';
import { linesIn, isOn } from './pages.js';
import { readText, writeText } from './store.js';

let scrolled = 0, choosing = false, press = null;

// While a page is changing, the browser stands still for a moment and the menu is drawn again, so a quick second press can land on nothing.
// It is given to whatever is in the menu at that place, once the new page is there. Only the menu gets it, never a button on the new page.
const root = document.documentElement, soon = (then) => requestAnimationFrame(() => requestAnimationFrame(then));
const under = ({ x, y, mouse }) => document.elementFromPoint(x, y)?.closest(mouse ? '.menu nav :is(a, button)' : '.menu nav a'), at = (e) => ({ x: e.clientX, y: e.clientY, mouse: e.pointerType === 'mouse' });
addEventListener('pointerdown', (e) => { press = e.isPrimary && !e.button && !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) && (e.target === root || e.target.closest?.('.menu nav')) ? at(e) : null; }, true);
addEventListener('click', (e) => { if (e.target !== root) press = null; }, true);
addEventListener('pointercancel', () => { press = null; }, true);
addEventListener('pointerup', (e) => {
  const from = press, to = at(e); if (!from) return;
  // A press the browser finished itself has been a click by now. Any other must have started and ended on the same thing.
  soon(() => { if (press !== from) return; press = null; const one = under(from); if (one && one === under(to)) one.click(); });
}, true);

// kept is what was open, when the menu is drawn again without the player going anywhere.
export function drawMenu(nav, options, kept = null) {
  const { menu, key, favouritesKey, page, isPhone, drawn } = options, stored = (name, none) => { try { return JSON.parse(readText(name)) ?? none; } catch { return none; } };
  // Only pages inside folders can be favourites: the others are always in view.
  // A favourite saved as a page that is now a tab counts as its line.
  const within = linesIn(menu.filter((x) => x.holds)), liked = [...new Set(stored(favouritesKey, []).map((name) => within.find((x) => isOn(x, name))).filter(Boolean))], likes = (name) => liked.some((x) => isOn(x, name));
  // What the player opened or closed. A folder nobody has touched starts closed, and the folders inside it start open.
  const chosen = stored(key, {}), holds = (x) => linesIn([x]).some((line) => isOn(line, page)), id = (x) => `menu-${esc(x.folder)}`;
  const heart = (x) => `<button type="button" class="like" data-like="${esc(x.page)}" aria-pressed="${likes(x.page)}" aria-label="Favourite ${esc(x.title ?? x.name)}">${icon(likes(x.page) ? 'heart-full' : 'heart')}</button>`;
  // The pages every airline needs (important in data/menu.json) have a mark. A closed folder has it too when one of them is inside. A phone has room for the word.
  const needed = (x) => linesIn([x]).some((line) => line.important), must = `<em class="must" role="img" aria-label="Important" title="Important">${isPhone ? 'Important' : '!'}</em>`;
  // A favourite is marked as the page you are on in one place only: among the favourites.
  const link = (x, name = x.name, current = isOn(x, page) && !likes(page)) => `<a href="#${esc(x.page)}" ${current ? 'aria-current="page"' : ''}>${x.icon ? icon(x.icon) : ''}<span>${esc(name)}</span>${x.important ? must : ''}${x.count ? `<em class="count" data-count="${esc(x.count)}" hidden></em>` : ''}</a>`;
  const button = (x, open, arrow) => `<button type="button" data-folder="${esc(x.folder)}" class="${holds(x) ? 'has-page' : ''}" aria-expanded="${open}" aria-controls="${id(x)}">${x.icon ? icon(x.icon) : ''}<span>${esc(x.name)}</span>${arrow && needed(x) ? must : ''}${arrow}</button>`;
  const list = (items, inside) => `<ul>${items.map((x) => `<li>${x.holds ? `${button(x, kept ? kept.open.has(x.folder) : (holds(x) && !likes(page)) || (inside ? chosen[x.folder] ?? true : !within.some((line) => isOn(line, page)) && Boolean(chosen[x.folder])), icon('chevron-right'))}<div class="folder" id="${id(x)}">${list(x.holds, true)}</div>` : `${link(x)}${choosing && inside ? heart(x) : ''}`}</li>`).join('')}</ul>`;
  const mover = (x, step, word, off) => `<button type="button" class="like is-${step < 0 ? 'up' : 'down'}" data-move="${step}" data-of="${esc(x.page)}" aria-label="Move ${esc(x.title ?? x.name)} ${word}" ${off ? 'disabled' : ''}>${icon('chevron-right')}</button>`;
  const favourites = `<section class="likes" aria-label="Favourites"><header><b>Favourites</b><button type="button" data-choose aria-pressed="${choosing}">${choosing ? 'Done' : 'Choose'}</button></header>
    ${liked.length ? `<ul class="liked">${liked.map((x, i) => `<li>${link(x, x.title ?? x.name, isOn(x, page))}${choosing ? `${mover(x, -1, 'up', !i)}${mover(x, 1, 'down', i === liked.length - 1)}${heart(x)}` : ''}</li>`).join('')}</ul>` : ''}${choosing && !liked.length ? '<p>Open a folder and press the heart beside a page to keep it here.</p>' : ''}</section>`;
  // The favourites come after the single pages and before the first folder.
  const withFavourites = (items) => { const at = items.findIndex((x) => x.holds); return `${list(items.slice(0, at), false)}${favourites}${list(items.slice(at), false)}`; };
  const sheet = (x) => `${button(x, kept?.open.has(x.folder) ?? false, '')}<div class="sheet" id="${id(x)}">${x.tab ? list(x.holds, true) : withFavourites(x.holds)}</div>`;

  if (isPhone) {
    const tabs = [...menu.filter((x) => x.tab), { folder: 'more', name: 'More', icon: 'menu', holds: menu.filter((x) => !x.tab) }];
    nav.innerHTML = `<ul class="tabs-bar">${tabs.map((x) => `<li>${x.holds ? sheet(x) : link(x)}</li>`).join('')}</ul><div class="menu-veil"></div>`;
  } else nav.innerHTML = `<div class="menu-list">${withFavourites(menu.filter((x) => !x.end))}</div>${list(menu.filter((x) => x.end), false)}`;

  // On a short window, folders inside a folder start closed when they would push the last one out of view. The one with this page in it stays open.
  if (!isPhone && !kept) {
    const pane = nav.querySelector('.menu-list'), tops = [...pane.querySelectorAll(':scope > ul:not(.liked) > li')], rows = tops.at(-1).firstElementChild.getBoundingClientRect().bottom - tops[0].getBoundingClientRect().top - tops.reduce((sum, li) => sum + (li.querySelector(':scope > .folder')?.offsetHeight ?? 0), 0);
    for (const list of tops.map((li) => li.querySelector(':scope > .folder > ul')).filter(Boolean)) {
      if (rows + list.scrollHeight <= pane.clientHeight) continue;
      for (const b of list.querySelectorAll('[data-folder][aria-expanded="true"]:not(.has-page)')) { b.setAttribute('aria-expanded', false); b.nextElementSibling.getAnimations().forEach((run) => run.finish()); }
    }
  }

  const box = nav.querySelector('.menu-list'), sheets = [...nav.querySelectorAll('.tabs-bar > li > button')], shut = () => sheets.forEach((b) => b.setAttribute('aria-expanded', false));
  // Draws it again where it stands, with the button just pressed in the same place under the pointer.
  const again = (find) => {
    const was = nav.querySelector(find), y = was.getBoundingClientRect().top; drawMenu(nav, options, { open: new Set([...nav.querySelectorAll('[data-folder][aria-expanded="true"]')].map((b) => b.dataset.folder)), scroll: was.closest('.sheet, .menu-list').scrollTop });
    const all = [...nav.querySelectorAll(find)], is = all.find((x) => !x.disabled) ?? nav.querySelector('[data-choose]'), pane = is.closest('.sheet, .menu-list'); pane.scrollTop += is.getBoundingClientRect().top - y; is.focus({ preventScroll: true });
  };
  const keepLikes = (pages) => writeText(favouritesKey, JSON.stringify(pages));
  if (kept) for (const pane of nav.querySelectorAll('.menu-list, [aria-expanded="true"] + .sheet')) pane.scrollTop = kept.scroll;
  else if (box) { box.scrollTop = scrolled; box.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }); scrolled = box.scrollTop; }
  if (box) box.onscroll = () => { scrolled = box.scrollTop; };
  nav.onclick = (e) => {
    const like = e.target.closest('[data-like], [data-move], [data-choose]'), names = liked.map((x) => x.page);
    if (like) {
      const { like: name, move, of } = like.dataset;
      if (name) { keepLikes(likes(name) ? names.filter((x) => x !== name) : [...names, name]); again(like.closest('.likes') ? `[data-like="${name}"]` : `li > .folder [data-like="${name}"], .sheet > ul [data-like="${name}"]`); }
      else if (move) { const at = names.indexOf(of); names.splice(at + Number(move), 0, ...names.splice(at, 1)); keepLikes(names); again(`[data-move="${move}"][data-of="${of}"]`); }
      else { choosing = !choosing; again('[data-choose]'); }
      return;
    }
    const b = e.target.closest('[data-folder]'); if (!b) { if (e.target.closest('a, .menu-veil')) shut(); return; }
    const open = b.getAttribute('aria-expanded') !== 'true'; if (sheets.includes(b)) { shut(); b.setAttribute('aria-expanded', open); return; }
    // One folder open at a time, so the menu stays short.
    if (open) for (const other of b.closest('ul').querySelectorAll(':scope > li > [data-folder][aria-expanded="true"]')) if (!b.closest('.folder')) { other.setAttribute('aria-expanded', false); chosen[other.dataset.folder] = false; }
    b.setAttribute('aria-expanded', open); chosen[b.dataset.folder] = open; writeText(key, JSON.stringify(chosen));
    // Once it has opened, bring all of it into view.
    if (open) Promise.all(b.nextElementSibling.getAnimations().map((run) => run.finished)).then(() => { b.parentElement.scrollIntoView({ block: 'nearest' }); b.scrollIntoView({ block: 'nearest' }); }, () => {});
  };
  // On a phone, a finger dragged along the tabs or the shade would move the page behind them. Only a sheet too long for the screen moves.
  nav.ontouchmove = (e) => { const sheet = e.target.closest('.sheet'); if (e.cancelable && !e.target.closest('.menu-list') && !(sheet && sheet.scrollHeight > sheet.clientHeight)) e.preventDefault(); };
  nav.onkeydown = (e) => { const b = sheets.find((x) => x.getAttribute('aria-expanded') === 'true'); if (e.key === 'Escape' && b) { shut(); b.focus(); } };
  drawn();
}

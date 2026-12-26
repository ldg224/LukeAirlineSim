// Starts the game, draws the menu and top bar, and chooses which page to show.
import { loadWorld, readText, writeText } from './store.js';
import { pack, unpack } from './pack.js';
import { formats, esc, icon, logo, placeName } from './dom.js';
import { drawFigures } from './figures.js';
import { bindPicker, searchAll } from './picker.js';
import { pagesIn, pageReady, loadPage } from './pages.js';
import { drawMenu } from './menu.js';
import { drawPlan } from './plan.js';
import { planCabin, find } from '../sim/cabin.js';
import { isUsableSave, bringForward } from '../sim/airline.js';
import { countriesIn } from '../sim/geo.js';
import { problemsToFix, goForward } from '../sim/summary.js';
import { advance, act } from '../sim/live.js';
import { showAway } from './views/away.js';
import { unread } from '../sim/story.js';
import { noticesFrom } from '../sim/systems.js';
import { showClosed } from './views/closed.js';
import { takeOff } from './takeoff.js';
import { loadFilm, playFilm } from './film.js';
import { showFounding } from './views/found.js';

const app = document.getElementById('app'), root = document.documentElement, noticeBox = document.getElementById('notice');
const now = () => Date.now();
let world, save, fmt, fig, clock, film, shown = '#', screen = {}, leave = () => {}, noticeTimer;

function notice(message) {
  clearTimeout(noticeTimer);
  noticeBox.textContent = message; noticeBox.classList.add('is-on');
  noticeTimer = setTimeout(() => noticeBox.classList.remove('is-on'), world.settings.ui.noticeMs);
}

const setTheme = (theme) => { root.dataset.theme = theme; writeText(world.settings.game.themeKey, theme); };
// Remembers when the game was last open, so it can tell you what happened while it was closed.
const markSeen = () => { if (save) writeText(world.settings.game.seenKey, String(now())); };
const planOf = (design) => planCabin(design, find(world.aircraft, design.aircraft), world.cabin);

function keep() {
  save.lastOpenedAt = now();
  if (!writeText(world.settings.game.saveKey, pack(save, world.settings.game.packFromLetters))) notice('This browser refused to save. Download a backup in Settings before closing.');
}

// Flies everything that was due since last time. Saved only when something happened, because it can always be worked out again.
function catchUp() {
  if (!save) return;
  const mark = () => [save.ledger, save.flights, save.flights.filter((f) => f.known), save.flights.filter((f) => f.left), save.notes, save.cancelled].map((x) => x.length).join(), was = mark();
  Object.assign(save, advance(save, now(), world));
  if (mark() !== was) { keep(); showCount(); }
}

function readSave() {
  const text = readText(world.settings.game.saveKey);
  if (!text) return null;
  try { const found = unpack(text); if (isUsableSave(found, world.settings.game.saveVersion, world)) return bringForward(found, world); } catch { /* handled below */ }
  // Never throw away a save we can't read: keep a copy beside it.
  writeText(`${world.settings.game.saveKey}.unreadable`, text);
  notice('Your saved airline could not be read. A copy has been kept in this browser.');
  return null;
}

function showCount() {
  const counts = { problems: [problemsToFix(save, planOf, noticesFrom(world, save, now())).length, 'problem to fix', 'problems to fix'], messages: [unread(world, save), 'message not read', 'messages not read'] };
  for (const box of app.querySelectorAll('[data-count]')) { const [count, one, many] = counts[box.dataset.count]; box.hidden = !count; box.textContent = fmt.whole(count); box.setAttribute('aria-label', fmt.count(count, one, many)); }
}

const isPhone = () => root.dataset.layout === 'phone', searchHint = () => (isPhone() ? 'Search' : 'Search Airports, Routes, Aircraft and Cabins');

function shell(home) {
  const a = save.airline;
  app.innerHTML = `<a class="skip" href="#main">Skip to the Page</a>
  <aside class="menu">${logo(world.settings.game.name)}<div class="airline"><b>${esc(a.name)}</b><span>${esc(homeLine(home))}</span></div>
    <nav aria-label="Main"></nav></aside>
  <header class="bar"><div class="picker search">${icon('search')}<input id="find" type="search" autocomplete="off" spellcheck="false" placeholder="${searchHint()}" aria-label="Search airports, routes, aircraft and cabins" role="combobox" aria-expanded="false" aria-controls="find-list" aria-autocomplete="list"><ul id="find-list" role="listbox" aria-label="Results" hidden></ul></div>
    <p class="clocks"><b data-clock-home></b><span data-clock-utc></span></p></header>
  <main id="main" tabindex="-1"></main>`;
  const box = document.getElementById('find');
  bindPicker(box, document.getElementById('find-list'), { find: (text) => searchAll(world, save, text), nothing: 'Nothing found. Try a city, an airport code or an aircraft.', onPick: (x) => { box.value = ''; box.blur(); if (location.hash === x.go) draw(true); else location.hash = x.go; } });
  app.querySelector('.skip').onclick = (e) => { e.preventDefault(); document.getElementById('main').focus(); };
  const tick = () => { app.querySelector('[data-clock-home]').textContent = `${fmt.time(now(), home.zone)} ${placeName(home)}`; app.querySelector('[data-clock-utc]').textContent = `${fmt.time(now(), 'UTC')} UTC`; };
  tick(); clock = setInterval(tick, world.settings.ui.clockRefreshMs);
  showMenu();
}
function showMenu() { drawMenu(app.querySelector('.menu nav'), { menu: world.menu, key: world.settings.game.menuKey, page: address()[0].page, isPhone: isPhone() }); showCount(); }

const homeLine = (at) => `${save.airline.iata} · ${placeName(at)} (${at.iata})`;
// Swaps in another airline, or none at all.
function take(next) {
  save = next && bringForward(next, world);
  if (save) { keep(); markSeen(); } else for (const key of ['saveKey', 'seenKey', 'foldKey']) writeText(world.settings.game[key], null);
}
// Flies the time the airline was shut, and says what happened, if it was shut for long enough to matter.
function catchUpFrom(since) {
  const at = now(); if (!save || at - since < world.settings.ui.awayMinMinutes * 60 * 1000) return () => {};
  const away = goForward(save, since, at, world); save = away.save;
  return () => { if (away.report) showAway(context(), away.report, since, at); };
}
const goToDashboard = () => { history.replaceState(null, '', '#dashboard'); draw(true); };

function context() {
  return { world, save, fmt, fig, now, notice, keep, planOf, setTheme, theme: () => root.dataset.theme, home: save && world.airports.find((a) => a.iata === save.airline.home), isPhone, redraw: () => draw(true), refreshMenu: showCount,
    go: (hash) => { location.hash = hash; },
    // The one way a page changes a part of the airline: brings it up to date, makes the change, and saves. Gives back { problem } if it couldn't be done.
    act: (system, change) => { const done = act(save, now(), world, system, change); if (!done.problem) { Object.assign(save, done.save); keep(); showCount(); } return done; },
    // If the new airline can't be shown, the old one comes back, untouched.
    replaceSave: (next) => {
      const before = save, kept = readText(world.settings.game.saveKey);
      try { take(next); const tell = next ? catchUpFrom(next.lastOpenedAt) : () => {}; if (next) keep(); goToDashboard(); tell(); } catch (error) { save = before; writeText(world.settings.game.saveKey, kept); draw(true); throw error; }
    },
    // A new airline gets a moment of its own on the way to its dashboard.
    startAirline: async (next) => {
      take(next); const at = world.airports.find((a) => a.iata === save.airline.home);
      const words = { home: placeName(at), airports: fmt.whole(world.airports.length), countries: fmt.whole(countriesIn(world.airports)), cash: fmt.money(save.cash) };
      const shown = await playFilm(app, { world, loading: film, words, mostWaitMs: world.settings.film.mostWaitMs });
      return takeOff(app, { name: save.airline.name, note: homeLine(at), rules: world.settings.takeOff, open: () => { shown?.remove(); goToDashboard(); }, money: { value: save.cash, draw: (value) => fig(fmt.money(value)) } });
    },
    cabinPlan: (design, options = {}) => { const aircraft = find(world.aircraft, design.aircraft); return drawPlan(planOf(design), design, aircraft, world.cabin, world.settings.drawing, { detail: false, label: `Seat plan: ${design.name}`, ...options }); } };
}

// The page in the address and what follows it: #aircraft/2 is that page and '2'. Any address the game doesn't know is the first page.
function address() { const [name, ...rest] = location.hash.slice(1).split('/'), pages = pagesIn(world.menu), page = pages.find((p) => p.page === name); return page ? [page, ...rest] : [pages[0]]; }
// Goes to the page in the address. Each page's file is only fetched the first time it is opened.
async function visit() {
  const { page } = address()[0];
  try { await loadPage(world, page); } catch (error) { console.error(error); history.replaceState(null, '', shown); notice('That page could not be loaded. Check your connection, then try again.'); return; }
  if (address()[0].page === page) draw(true);
}

// moved is true when the player has gone somewhere, so the keyboard should carry on from the new page.
function draw(moved = false) {
  const [page, ...rest] = address(); if (save && !pageReady(page.page)) { visit(); return; }
  leave(); leave = () => {}; clearInterval(clock); catchUp();
  const ctx = { ...context(), page }; screen = ctx;
  if (!save) { document.title = world.settings.game.name; film = loadFilm(world); leave = showFounding(app, ctx) ?? leave; scrollTo(0, 0); return; }
  shell(ctx.home);
  const main = document.getElementById('main'); leave = (save.loans?.closedAt && !world.loans.openWhenClosed.includes(page.page) ? showClosed : pageReady(page.page).show)(main, ctx, ...rest) ?? leave;
  shown = location.hash || '#'; document.title = `${main.querySelector('h1').textContent} - ${world.settings.game.name}`;
  scrollTo(0, 0); if (moved) main.focus({ preventScroll: true });
}

function watchSize() {
  const { phoneMaxPx, laptopMaxPx, smallLaptopMaxPx, tabletMaxPx } = world.settings.ui, [phone, laptop, small, tablet] = [phoneMaxPx, laptopMaxPx, smallLaptopMaxPx, tabletMaxPx].map((px) => matchMedia(`(max-width: ${px}px)`));
  const set = () => { root.dataset.layout = phone.matches ? 'phone' : laptop.matches ? 'laptop' : 'desktop'; root.dataset.size = tablet.matches ? 'tablet' : small.matches ? 'small' : 'full'; };
  set(); for (const query of [phone, laptop, small, tablet]) query.addEventListener('change', () => { set(); if (query === phone) relayout(); });
  // Pages keep what the player has typed and only redraw the parts that are different on a phone.
  function relayout() { const box = document.getElementById('find'); if (box) { box.placeholder = searchHint(); showMenu(); } screen.relayout?.(); }
}

try {
  world = await loadWorld();
  fmt = formats(world.settings.locale, world.economy.currency, world.settings.shortMoney); fig = drawFigures(world.figures);
  save = readSave();
  root.dataset.theme = readText(world.settings.game.themeKey) === 'dark' ? 'dark' : 'light';
  watchSize();
  addEventListener('hashchange', visit);
  // The same airline open in another tab: follow what was done there.
  addEventListener('storage', (e) => { if (e.key !== world.settings.game.saveKey) return; const at = scrollY; save = readSave(); draw(); scrollTo(0, at); });
  const tell = catchUpFrom(save && (Number(readText(world.settings.game.seenKey)) || save.lastOpenedAt));
  if (save) { catchUp(); keep(); markSeen(); }
  await Promise.all([pagesIn(world.menu)[0], address()[0]].map((p) => loadPage(world, p.page)));
  draw();
  tell();
  setInterval(() => { catchUp(); markSeen(); }, world.settings.ui.dashboardRefreshMs);
  addEventListener('pagehide', markSeen);
} catch (error) {
  console.error(error); clearInterval(clock);
  const kept = world && readText(world.settings.game.saveKey);
  app.innerHTML = `<div class="failed"><h1>The Game Could Not Start</h1><p>${kept ? 'Something went wrong while opening your airline. It is still saved in this browser, and you can download a copy.' : 'A file did not load. Check your connection, then reload the page. Your airline is safe in this browser.'}</p><p class="actions"><button type="button" class="button">Reload the Page</button>${kept ? `<a class="button" download="${world.settings.game.backupName}.json">Download Backup</a>` : ''}</p></div>`;
  if (kept) app.querySelector('a').href = URL.createObjectURL(new Blob([kept], { type: 'application/json' }));
  app.querySelector('button').onclick = () => location.reload();
}

// Starts the game, draws the menu and top bar, and chooses which page to show.
import { loadWorld, readText, writeText } from './store.js';
import { formats, esc, icon, logo, placeName } from './dom.js';
import { drawFigures } from './figures.js';
import { bindPicker, searchAll } from './picker.js';
import { drawPlan } from './plan.js';
import { planCabin, find } from '../sim/cabin.js';
import { isUsableSave, bringForward } from '../sim/airline.js';
import { problemsToFix, whileAway } from '../sim/summary.js';
import { showDashboard } from './views/dashboard.js';
import { showAway } from './views/away.js';
import { showMap } from './views/map.js';
import { showFounding } from './views/found.js';
import { showCabins } from './views/cabins.js';
import { showEditor } from './views/editor.js';
import { showAircraft } from './views/aircraft.js';
import { showSettings } from './views/settings.js';

const app = document.getElementById('app'), root = document.documentElement, noticeBox = document.getElementById('notice');
const now = () => Date.now();
let world, save, fmt, fig, clock, leave = () => {}, noticeTimer;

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
  if (!writeText(world.settings.game.saveKey, JSON.stringify(save))) notice('This browser refused to save. Download a backup in Settings before closing.');
}

function readSave() {
  const text = readText(world.settings.game.saveKey);
  if (!text) return null;
  try { const found = JSON.parse(text); if (isUsableSave(found, world.settings.game.saveVersion, world.airports)) return bringForward(found); } catch { /* handled below */ }
  // Never throw away a save we can't read: keep a copy beside it.
  writeText(`${world.settings.game.saveKey}.unreadable`, text);
  notice('Your saved airline could not be read. A copy has been kept in this browser.');
  return null;
}

function showCount() {
  const count = problemsToFix(save, planOf).length, box = app.querySelector('[data-count-problems]');
  if (box) { box.hidden = !count; box.textContent = fmt.whole(count); box.setAttribute('aria-label', fmt.count(count, 'problem to fix', 'problems to fix')); }
}

function shell(home) {
  const a = save.airline, link = (page, name, mark, extra = '') => `<a href="#${page}">${icon(mark)}<span>${name}</span>${extra}</a>`;
  app.innerHTML = `<a class="skip" href="#main">Skip to the Page</a>
  <aside class="menu">${logo(world.settings.game.name)}<div class="airline"><b>${esc(a.name)}</b><span>${esc(a.iata)} · ${esc(placeName(home))} (${esc(home.iata)})</span></div>
    <nav aria-label="Main">${link('dashboard', 'Dashboard', 'gauge', '<em class="count" data-count-problems hidden></em>')}${link('aircraft', 'Aircraft', 'plane')}${link('cabins', 'Cabins', 'armchair')}${link('settings', 'Settings', 'settings')}</nav></aside>
  <header class="bar"><div class="picker search">${icon('search')}<input id="find" type="search" autocomplete="off" spellcheck="false" placeholder="${root.dataset.layout === 'phone' ? 'Search' : 'Search Airports, Aircraft and Cabins'}" aria-label="Search airports, aircraft and cabins" role="combobox" aria-expanded="false" aria-controls="find-list" aria-autocomplete="list"><ul id="find-list" role="listbox" aria-label="Results" hidden></ul></div>
    <p class="clocks"><b data-clock-home></b><span data-clock-utc></span></p></header>
  <main id="main" tabindex="-1"></main>`;
  const box = document.getElementById('find');
  bindPicker(box, document.getElementById('find-list'), { find: (text) => searchAll(world, save, text), nothing: 'Nothing found. Try a city, an airport code or an aircraft.', onPick: (x) => { box.value = ''; box.blur(); location.hash = x.go; } });
  const tick = () => { app.querySelector('[data-clock-home]').textContent = `${fmt.time(now(), home.zone)} ${placeName(home)}`; app.querySelector('[data-clock-utc]').textContent = `${fmt.time(now(), 'UTC')} UTC`; };
  tick(); clock = setInterval(tick, world.settings.ui.clockRefreshMs);
  showCount();
}

function context() {
  return { world, save, fmt, fig, now, notice, keep, planOf, setTheme, theme: () => root.dataset.theme, home: save && world.airports.find((a) => a.iata === save.airline.home), phone: root.dataset.layout === 'phone', redraw: draw, refreshMenu: showCount,
    go: (hash) => { location.hash = hash; },
    replaceSave: (next) => { save = next && bringForward(next); if (save) { keep(); markSeen(); } else for (const key of ['saveKey', 'seenKey', 'foldKey']) writeText(world.settings.game[key], null); if (location.hash === '#dashboard') draw(); else location.hash = '#dashboard'; },
    cabinPlan: (design, options = {}) => { const aircraft = find(world.aircraft, design.aircraft); return drawPlan(planOf(design), design, aircraft, world.cabin, world.settings.drawing, { detail: false, label: `Seat plan: ${design.name}`, ...options }); } };
}

function draw() {
  leave(); leave = () => {}; clearInterval(clock);
  const ctx = context();
  if (!save) { document.title = world.settings.game.name; leave = showFounding(app, ctx) ?? leave; scrollTo(0, 0); return; }
  shell(ctx.home);
  const main = document.getElementById('main'), [page, id] = location.hash.slice(1).split('/'), design = save.cabins.find((c) => String(c.id) === id);
  const screens = { map: () => showMap(main, ctx, id), aircraft: () => showAircraft(main, ctx, id), cabins: () => (design ? showEditor(main, ctx, design) : showCabins(main, ctx)), settings: () => showSettings(main, ctx) };
  leave = (screens[page] ?? (() => showDashboard(main, ctx)))() ?? leave;
  // The map opens from the dashboard, so Dashboard stays marked in the menu.
  (app.querySelector(`.menu nav a[href="#${page}"]`) ?? app.querySelector('.menu nav a')).setAttribute('aria-current', 'page');
  document.title = `${main.querySelector('h1').textContent} - ${world.settings.game.name}`;
  scrollTo(0, 0);
}

function watchSize() {
  const { phoneMaxPx, laptopMaxPx, smallLaptopMaxPx, tabletMaxPx } = world.settings.ui, [phone, laptop, small, tablet] = [phoneMaxPx, laptopMaxPx, smallLaptopMaxPx, tabletMaxPx].map((px) => matchMedia(`(max-width: ${px}px)`));
  const set = () => { root.dataset.layout = phone.matches ? 'phone' : laptop.matches ? 'laptop' : 'desktop'; root.dataset.size = tablet.matches ? 'tablet' : small.matches ? 'small' : 'full'; };
  set(); for (const query of [phone, laptop, small, tablet]) query.addEventListener('change', () => { set(); if (query === phone) draw(); });
}

try {
  world = await loadWorld();
  fmt = formats(world.settings.locale, world.economy.currency, world.settings.shortMoney); fig = drawFigures(world.figures);
  save = readSave();
  root.dataset.theme = readText(world.settings.game.themeKey) === 'dark' ? 'dark' : 'light';
  watchSize();
  addEventListener('hashchange', () => { if (location.hash !== '#main') draw(); });
  const since = save && (Number(readText(world.settings.game.seenKey)) || save.lastOpenedAt), opened = now(), report = save && whileAway(save, since, opened, world.flying.lateAfterMinutes);
  if (save) { keep(); markSeen(); }
  draw();
  if (report) showAway(context(), report, since, opened);
  setInterval(markSeen, world.settings.ui.dashboardRefreshMs);
  addEventListener('pagehide', markSeen);
} catch (error) {
  console.error(error);
  app.innerHTML = '<div class="failed"><h1>The Game Could Not Start</h1><p>A file did not load. Check your connection, then reload the page. Your airline is safe in this browser.</p><button type="button" class="button">Reload the Page</button></div>';
  app.querySelector('button').onclick = () => location.reload();
}

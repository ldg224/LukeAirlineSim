// Starts the game, draws the menu and chooses which screen to show.
import { loadWorld, readText, writeText } from './store.js';
import { formats, esc, icon, placeName } from './dom.js';
import { bindPicker } from './picker.js';
import { applyAccent } from './colour.js';
import { drawPlan } from './plan.js';
import { planCabin, find } from '../sim/cabin.js';
import { isUsableSave, bringForward } from '../sim/airline.js';
import { showDashboard } from './views/dashboard.js';
import { showFounding } from './views/found.js';
import { showCabins } from './views/cabins.js';
import { showEditor } from './views/editor.js';
import { showAircraft } from './views/aircraft.js';
import { showSettings } from './views/settings.js';

const app = document.getElementById('app'), root = document.documentElement, noticeBox = document.getElementById('notice');
const now = () => Date.now();
let world, save, fmt, clock, leave = () => {}, noticeTimer;

function notice(message) {
  clearTimeout(noticeTimer);
  noticeBox.textContent = message; noticeBox.classList.add('is-on');
  noticeTimer = setTimeout(() => noticeBox.classList.remove('is-on'), world.settings.ui.noticeMs);
}

function setTheme(theme) {
  root.dataset.theme = theme; writeText(world.settings.game.themeKey, theme);
  if (save) applyAccent(save.airline.colour, world.settings.contrast);
}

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

function shell() {
  const home = world.airports.find((a) => a.iata === save.airline.home), a = save.airline;
  const link = (hash, name, mark) => `<a href="${hash}">${icon(mark)}<span>${name}</span></a>`;
  app.innerHTML = `<a class="skip" href="#main">Skip to the page</a>
  <aside class="menu"><a class="brand" href="#dashboard"><span class="badge">${esc(a.iata)}</span><span><strong>${esc(a.name)}</strong><small>${esc(a.icao)}, based in ${esc(placeName(home))}</small></span></a>
    <nav aria-label="Main">${link('#dashboard', 'Dashboard', 'gauge')}${link('#aircraft', 'Aircraft', 'plane')}${link('#cabins', 'Cabin designs', 'armchair')}
      <div class="menu-tree">${save.cabins.slice(0, world.settings.ui.menuDesigns).map((c) => `<a href="#cabins/${c.id}"><span>${esc(c.name)}</span></a>`).join('')}</div>
      ${link('#settings', 'Settings', 'settings')}</nav>
    <div class="menu-foot"><span>${esc(world.settings.game.name)}</span><button type="button" class="button is-quiet" data-theme-switch></button></div></aside>
  <header class="bar"><dl><div><dt>Cash</dt><dd>${fmt.money(save.cash)}</dd></div></dl>
    <div class="picker search">${icon('search')}<input id="find" type="search" autocomplete="off" spellcheck="false" placeholder="Search airports" aria-label="Search airports" role="combobox" aria-expanded="false" aria-controls="find-list" aria-autocomplete="list"><ul id="find-list" role="listbox" aria-label="Matching airports" hidden></ul></div>
    <dl class="clocks"><div><dt>${esc(home.iata)}</dt><dd data-clock="home"></dd></div><div><dt>UTC</dt><dd data-clock="utc"></dd></div></dl>
    <button type="button" class="button is-quiet bar-theme" data-theme-switch></button><a class="badge is-round" href="#settings" aria-label="Airline settings">${esc(a.iata)}</a></header>
  <main id="main" tabindex="-1"></main>`;
  const find = document.getElementById('find');
  bindPicker(find, document.getElementById('find-list'), world, { onPick: (x) => { find.value = ''; find.blur(); location.hash = `#dashboard/${x.iata}`; } });
  const tick = () => {
    app.querySelector('[data-clock="home"]').textContent = fmt.time(now(), home.zone);
    app.querySelector('[data-clock="utc"]').textContent = fmt.time(now(), 'UTC');
  };
  tick(); clock = setInterval(tick, world.settings.ui.clockRefreshMs);
  const switches = app.querySelectorAll('[data-theme-switch]');
  const label = () => switches.forEach((b) => { const dark = root.dataset.theme === 'dark'; b.innerHTML = `${icon(dark ? 'moon' : 'sun')}<span>${dark ? 'Dark' : 'Light'}</span>`; b.setAttribute('aria-label', dark ? 'Use light mode' : 'Use dark mode'); });
  switches.forEach((b) => { b.onclick = () => { setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark'); label(); }; });
  label();
}

function draw() {
  leave(); leave = () => {}; clearInterval(clock);
  const ctx = { world, save, fmt, now, notice, keep, go: (hash) => { location.hash = hash; }, phone: root.dataset.layout === 'phone', redraw: draw,
    replaceSave: (next) => { save = next && bringForward(next); if (save) { applyAccent(save.airline.colour, world.settings.contrast); keep(); } else writeText(world.settings.game.saveKey, null); if (location.hash === '#dashboard') draw(); else location.hash = '#dashboard'; },
    refreshMenu: () => { app.querySelectorAll('.menu-tree a').forEach((a) => { const c = save.cabins.find((x) => a.hash === `#cabins/${x.id}`); if (c) a.firstElementChild.textContent = c.name; }); } };
  app.classList.remove('is-listing');
  if (!save) { document.title = world.settings.game.name; leave = showFounding(app, ctx) ?? leave; scrollTo(0, 0); return; }
  shell();
  ctx.home = world.airports.find((a) => a.iata === save.airline.home);
  ctx.cabinPlan = (design, options = {}) => {
    const aircraft = find(world.aircraft, design.aircraft);
    return drawPlan(planCabin(design, aircraft, world.cabin), design, aircraft, world.cabin, world.settings.drawing, { detail: false, label: `Seat plan: ${design.name}`, ...options });
  };
  const main = document.getElementById('main'), [page, id] = location.hash.slice(1).split('/');
  const design = save.cabins.find((c) => String(c.id) === id);
  const screens = { cabins: () => (design ? showEditor(main, ctx, design) : showCabins(main, ctx)), settings: () => showSettings(main, ctx), aircraft: () => showAircraft(main, ctx, id) };
  app.classList.toggle('is-listing', page === 'aircraft');
  leave = (screens[page] ?? (() => showDashboard(main, ctx, page === 'dashboard' ? id : null)))() ?? leave;
  const here = design && page === 'cabins' ? `#cabins/${id}` : screens[page] ? `#${page}` : '#dashboard';
  const links = [...app.querySelectorAll('.menu nav a')], shown = links.some((a) => a.getAttribute('href') === here) && root.dataset.layout !== 'phone' ? here : `#${here.slice(1).split('/')[0]}`;
  links.forEach((a) => { if (a.getAttribute('href') === shown) a.setAttribute('aria-current', 'page'); });
  document.title = `${main.querySelector('h1')?.textContent ?? save.airline.name} - ${world.settings.game.name}`;
  scrollTo(0, 0);
}

try {
  world = await loadWorld();
  fmt = formats(world.settings.locale, world.economy.currency);
  save = readSave();
  setTheme(readText(world.settings.game.themeKey) ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  const narrow = matchMedia(`(max-width: ${world.settings.ui.phoneMaxPx}px)`);
  const layout = () => { root.dataset.layout = narrow.matches ? 'phone' : 'desktop'; };
  layout(); narrow.addEventListener('change', () => { layout(); draw(); });
  addEventListener('hashchange', () => { if (location.hash !== '#main') draw(); });
  if (save) keep();
  draw();
} catch (error) {
  console.error(error);
  app.innerHTML = '<div class="failed"><h1>The game could not start</h1><p>A file did not load. Check your connection, then reload the page. Your airline is safe in this browser.</p><button type="button" class="button">Reload the page</button></div>';
  app.querySelector('button').onclick = () => location.reload();
}

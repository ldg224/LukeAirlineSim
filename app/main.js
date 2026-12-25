// Starts the game, draws the menu and chooses which screen to show.
import { loadWorld, readText, writeText } from './store.js';
import { formats, esc } from './dom.js';
import { applyAccent } from './colour.js';
import { drawPlan } from './plan.js';
import { planCabin, find } from '../sim/cabin.js';
import { isUsableSave } from '../sim/airline.js';
import { showDashboard } from './views/dashboard.js';
import { showFounding } from './views/found.js';
import { showCabins } from './views/cabins.js';
import { showEditor } from './views/editor.js';
import { showSettings } from './views/settings.js';

const app = document.getElementById('app'), root = document.documentElement, noticeBox = document.getElementById('notice');
const now = () => Date.now();
let world, save, fmt, clock, leave = () => {}, noticeTimer;

export const menu = [
  { group: 'Overview', items: [{ hash: '#dashboard', name: 'Dashboard' }] },
  { group: 'Fleet', items: [{ hash: '#cabins', name: 'Cabin designs' }] },
  { group: 'Airline', items: [{ hash: '#settings', name: 'Settings' }] },
];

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
  try { const found = JSON.parse(text); if (isUsableSave(found, world.settings.game.saveVersion, world.airports)) return found; } catch { /* handled below */ }
  // Never throw away a save we can't read: keep a copy beside it.
  writeText(`${world.settings.game.saveKey}.unreadable`, text);
  notice('Your saved airline could not be read. A copy has been kept in this browser.');
  return null;
}

function shell() {
  const home = world.airports.find((a) => a.iata === save.airline.home);
  app.innerHTML = `<a class="skip" href="#main">Skip to the page</a>
  <aside class="menu"><a class="brand" href="#dashboard"><span class="code">${esc(save.airline.iata)}</span><strong>${esc(save.airline.name)}</strong></a>
    <nav aria-label="Main">${menu.map((g) => `<div class="menu-group"><h2>${g.group}</h2>${g.items.map((i) => `<a href="${i.hash}">${i.name}</a>`).join('')}</div>`).join('')}</nav>
    <p class="menu-foot"><button type="button" class="text-button" data-theme-switch></button><span>${esc(world.settings.game.name)}</span></p></aside>
  <header class="bar"><dl><div><dt>Cash</dt><dd>${fmt.money(save.cash)}</dd></div><div><dt>${esc(home.city || home.name)}</dt><dd data-clock="home"></dd></div><div><dt>UTC</dt><dd data-clock="utc"></dd></div></dl></header>
  <main id="main" tabindex="-1"></main>`;
  const tick = () => {
    app.querySelector('[data-clock="home"]').textContent = `${fmt.day(now(), home.zone)}, ${fmt.time(now(), home.zone)}`;
    app.querySelector('[data-clock="utc"]').textContent = fmt.time(now(), 'UTC');
  };
  tick(); clock = setInterval(tick, world.settings.ui.clockRefreshMs);
  const switcher = app.querySelector('[data-theme-switch]');
  const name = () => { switcher.textContent = root.dataset.theme === 'dark' ? 'Use light mode' : 'Use dark mode'; };
  switcher.onclick = () => { setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark'); name(); };
  name();
}

function draw() {
  leave(); leave = () => {}; clearInterval(clock);
  const ctx = { world, save, fmt, now, notice, keep, go: (hash) => { location.hash = hash; }, phone: root.dataset.layout === 'phone', redraw: draw,
    replaceSave: (next) => { save = next; if (save) { applyAccent(save.airline.colour, world.settings.contrast); keep(); } else writeText(world.settings.game.saveKey, null); if (location.hash === '#dashboard') draw(); else location.hash = '#dashboard'; } };
  if (!save) { document.title = world.settings.game.name; leave = showFounding(app, ctx) ?? leave; scrollTo(0, 0); return; }
  shell();
  ctx.home = world.airports.find((a) => a.iata === save.airline.home);
  ctx.cabinPlan = (design, options = {}) => {
    const aircraft = find(world.aircraft, design.aircraft);
    return drawPlan(planCabin(design, aircraft, world.cabin), design, aircraft, world.cabin, world.settings.drawing, { detail: false, label: `Seat plan: ${design.name}`, ...options });
  };
  const main = document.getElementById('main'), [page, id] = location.hash.slice(1).split('/');
  const design = save.cabins.find((c) => String(c.id) === id);
  const screens = { cabins: () => (design ? showEditor(main, ctx, design) : showCabins(main, ctx)), settings: () => showSettings(main, ctx) };
  leave = (screens[page] ?? (() => showDashboard(main, ctx)))() ?? leave;
  const here = screens[page] ? `#${page}` : '#dashboard';
  app.querySelectorAll('.menu nav a').forEach((a) => { if (a.getAttribute('href') === here) a.setAttribute('aria-current', 'page'); });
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

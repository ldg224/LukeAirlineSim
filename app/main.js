// Starts the game, draws the menu and top bar, and chooses which page to show.
import { isTaken, loadWorld, readText, writeText } from './store.js';
import { makeSisters } from './sisters.js';
import { openText, put, putRaw } from './shelf.js';
import { pack } from './pack.js';
import { formats, esc, icon, logo, placeName } from './dom.js';
import { drawFigures } from './figures.js';
import { drawBar, refreshBar, shapeBar } from './topbar.js';
import { read } from './browser.js';
import { pagesIn, pageReady, loadPage } from './pages.js';
import { drawMenu } from './menu.js';
import { drawPlan } from './plan.js';
import { planCabin, find } from '../sim/cabin.js';
import { bringForward } from '../sim/airline.js';
import { airlinesFor } from '../sim/faces.js';
import { countriesIn } from '../sim/geo.js';
import { catchingUp, inTurns } from './catch-up.js';
import { problemsToFix, forward } from '../sim/summary.js';
import { advance, act, inSteps } from '../sim/live.js';
import { showAway } from './views/away.js';
import { loseGate } from '../sim/systems/gates.js';
import { unread } from '../sim/story.js';
import { noticesFrom } from '../sim/systems.js';
import { HOUR, MINUTE } from '../sim/clock.js';
import { cantStart, idOf } from '../sim/systems/sisters.js';
import { showClosed } from './views/closed.js';
import { takeOff } from './takeoff.js';
import { loadFilm, playFilm } from './film.js';
import { showFounding } from './views/found.js';
import { openOnline } from './online/online.js';
import { makePlayers } from './online/players.js';
import { makeCardArt } from './online/card-art.js';
import { makeAgreements } from './online/agreements.js';
import { makeAlliances } from './online/alliances.js';
import { learn } from '../sim/systems/agreements.js';
import { askProblem, learnDeals } from '../sim/systems/deals.js';
import { learnShares } from '../sim/systems/codeshares.js';
import { codesToFree, freeCodes } from '../sim/codeshare-numbers.js';
import { isBound } from '../sim/codeshares.js';
import { playerAlliance } from '../sim/alliances.js';
import { learn as learnAllies } from '../sim/systems/alliance.js';
import { facesIn, idFor, inShared, meet, metBy } from '../sim/players.js';
import { tapNotes } from './tap-notes.js';
import { askForLogo } from './your-logo.js';
import { watchForNewer } from './newer.js';
import { clock as serverClock } from './online/clock.js';

const app = document.getElementById('app'), root = document.documentElement, noticeBox = document.getElementById('notice');
const { now } = serverClock, START = 'start';
let world, save, online, players, agreements, alliances, sisters, following = false, flying = false, turn = 0, past = null, fmt, fig, clock, film, shownYet = false, shown = '#', screen = {}, leave = () => {}, noticeTimer;

function notice(message) {
  clearTimeout(noticeTimer);
  noticeBox.textContent = message; noticeBox.classList.add('is-on');
  noticeTimer = setTimeout(() => noticeBox.classList.remove('is-on'), world.settings.ui.noticeMs);
}

// The bar a phone draws above the game is the colour of the game's own top.
const paintTop = () => { document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue('--menu-bg').trim(); };
const setTheme = (theme) => { root.dataset.theme = theme; paintTop(); writeText(world.settings.game.themeKey, theme); };
// Remembers when the game was last open, so it can tell you what happened while it was closed. Not once the player has signed out: what the next one missed starts from their own last visit.
const markSeen = () => { if (save && !following && !online?.over()) writeText(world.settings.game.seenKey, String(now())); };
const planOf = (design) => planCabin(design, find(world.aircraft, design.aircraft), world.cabin);

// flown is true when only the clock has moved the airline on, not the player. A big airline goes in a moment later, but nothing has to wait for it.
// soon sends it online straight away all the same.
function keep(flown, soon) {
  // What the player does always counts, even in the moment between two stretches of flyOn: it stops, and what is left is flown the next time round.
  if (flying && flown !== true) { turn += 1; flying = following = false; }
  if (following) return;
  const { packFromLetters, squashFromLetters } = world.settings.game; save.lastOpenedAt = now();
  put(sisters.key(), pack(save, packFromLetters), squashFromLetters, (kept) => { if (kept) { online?.changed(flown === true, soon); players?.changed(); } else if (kept === false) notice('This browser refused to save. Download a backup in Settings before closing.'); });
}

// Flies everything that was due since last time. Saved only when something happened, because it can always be worked out again. later is true when whoever asks saves it afterwards.
function catchUp(later = false) {
  if (!save || following) return;
  const mark = () => [save.ledger, save.flights, save.flights.filter((f) => f.known), save.flights.filter((f) => f.left), save.notes, save.cancelled].map((x) => x.length).join(), was = mark();
  Object.assign(save, advance(save, now(), world));
  if (mark() !== was && !later) { keep(true); showCount(); }
}

// The other airlines are called what they are called in the airline that is opening.
const opening = (next) => { world.airlines = airlinesFor(world, next); return next; };
// Puts the other players' airlines, as they are now, in the world of the open one. at is the moment it happens: for an airline that was shut that is when it was last flown, so the time since is flown among them.
function meetPlayers(when) {
  if (!players) return; const at = when ?? now(); hearAgreements(when); const cards = players.everyone(); world.met = facesIn(world, cards); world.paints.clear(); for (const c of cards) if (c.paint) world.paints.set(c.id, c.paint); if (!save || !inShared(save)) { if (!save) world.airlines = airlinesFor(world, null); return; }
  if (following) return; const { others, me } = players.forSave(save); if (save.living.stamp === me.stamp && save.living.me === me.id) return;
  const before = world.airlines; world.airlines = airlinesFor(world, metBy(world, save, others, me)); const done = act(save, at, world, 'living', (_, copy, out) => meet(world, copy, out, others, me));
  if (done.problem) { world.airlines = before; console.error(done.problem); return; } Object.assign(save, done.save); keep(true); showCount(); hearAgreements(when); freeNumbers(at);
}
// A partner's flight that is gone gives back the number it had from this airline.
function freeNumbers(at) { if (!codesToFree(world, save, at).length) return; const done = act(save, at, world, 'codeshares', (_, copy, out) => freeCodes(world, copy, out)); if (done.problem) { console.error(done.problem); return; } Object.assign(save, done.save); keep(true, true); showCount(); screen?.heard?.(); }
// Tells the open airline what has happened to its contracts with other players. It hears before it meets them, so that it knows whose flights are its own, and again the first time, when it didn't yet know which airline it is.
function hearAgreements(at) {
  const live = at === undefined; at ??= now(); const me = save?.living?.me; if (!agreements || following || !me || !inShared(save)) return; hearAlliances(at, me); hearDeals(at, me, live); hearShares(at, me); const found = agreements.of(me); if (JSON.stringify(found) === JSON.stringify(save.agreements.list)) return;
  const done = act(save, at, world, 'agreements', (mine, copy, out) => learn(world, mine, out, found, me)); if (done.problem) { console.error(done.problem); return; } Object.assign(save, done.save); keep(true, true); showCount(); screen?.heard?.();
}
// The same for aircraft that go from one player to another. live is true when this is now, and not the moment an airline that was shut was last flown.
function hearDeals(at, me, live) {
  const found = agreements.dealsOf(me); if (!found) return; const { list, moved } = save.deals, same = JSON.stringify(found) === JSON.stringify(list.slice(0, found.length)) && list.length === found.length; if (same && !(live && list.some((d) => d.state === 'signed' && !moved[d.ref]))) return;
  const done = act(save, at, world, 'deals', (_, copy, out) => learnDeals(world, copy, out, found, me, live)); if (done.problem) { console.error(done.problem); return; } const news = !same || JSON.stringify(done.save.deals.moved) !== JSON.stringify(moved); Object.assign(save, done.save); keep(true, news); showCount(); screen?.heard?.();
}
// The same for codeshares.
function hearShares(at, me) {
  const found = agreements.sharesOf(me); if (!found || JSON.stringify(found) === JSON.stringify(save.codeshares.list)) return;
  const done = act(save, at, world, 'codeshares', (_, copy, out) => learnShares(world, copy, out, found, me)); if (done.problem) { console.error(done.problem); return; } Object.assign(save, done.save); keep(true, true); showCount(); screen?.heard?.();
}
// Fetches both from the store. The airline goes on with what it knew when that can't be done.
const lookAgreements = () => Promise.all((agreements ? [agreements.look(), alliances.look(save ? [idFor(online.cloud.account().uid, save)] : [])] : []).map((x) => x.catch((error) => { if (!error.kind) console.error(error); })));
// The same for its alliance, and for who is in the others.
let artSeen = '';
function hearAlliances(at, me) {
  const found = alliances.of(me), { groups, members, invites } = save.alliance; if (save.alliance.me === me && JSON.stringify(found) === JSON.stringify({ groups, members, invites })) { if (artSeen !== alliances.artNow()) { artSeen = alliances.artNow(); screen?.heard?.(); } return; } artSeen = alliances.artNow();
  const done = act(save, at, world, 'alliance', (mine, copy, out) => learnAllies(world, mine, out, found, me)); if (done.problem) { console.error(done.problem); return; } Object.assign(save, done.save); keep(true); showCount(); screen?.heard?.();
}
const withAlliances = Object.fromEntries(['found', 'rename', 'setNeeds', 'setArt', 'setOpen', 'ask', 'takeBack', 'invite', 'uninvite', 'accept', 'decline', 'admit', 'refuse', 'remove', 'pass', 'leave', 'look', 'artOf'].map((what) => [what, what === 'artOf' ? (id) => alliances.artOf(id) : async (...given) => { const done = await alliances[what](...(what === 'look' ? [] : [save.living.me]), ...given); if (what === 'leave' && !done.problem) await endShares(); hearAgreements(); return done; }]));
// An airline that leaves its alliance gives notice on its codeshares, so their places in the store come free.
async function endShares() { for (const c of save.codeshares.list) if (c.state === 'signed' && c.notice === undefined) await agreements.endShare(save.living.me, c.ref).catch((error) => console.error(error)); }
// What the open airline can do about them. Each gives { problem } if it couldn't be done.
const withAgreements = Object.fromEntries(['offer', 'sign', 'decline', 'takeBack', 'giveNotice', 'offerDeal', 'askDeal', 'takeDeal', 'declineDeal', 'takeBackDeal', 'endDeal', 'offerShare', 'takeShare', 'declineShare', 'takeBackShare', 'endShare', 'look'].map((what) => [what, async (...given) => { const kind = what === 'askDeal' && askProblem(world, save, ...given, now()); if (kind) return { problem: { kind } }; const sharing = ['offerShare', 'takeShare'].includes(what); if (sharing) { const other = what === 'offerShare' ? given[0] : save.codeshares.list.find((c) => c.ref === given[0])?.from; if (!playerAlliance(world, save)?.members.includes(other)) return { problem: { kind: 'notAlly' } }; given.push((c) => isBound(save, c)); }
  const done = await agreements[what](...(what === 'look' ? [] : [save.living.me]), ...given); hearAgreements(); return done; }]));
// Airlines of the player's that have closed: whoever has a contract with one gets notice.
const leaveAgreements = (saves) => { const uid = online?.cloud.account()?.uid; if (!agreements || !uid || !saves.length) return; const ids = saves.map((x) => idFor(uid, x)); for (const kept of [agreements.leave(ids), alliances.gone(ids)]) kept.catch((error) => console.error(error)); };
// The open airline. One that can't be read is kept beside it (app/sisters.js), and past is the name of one from before The Great Reset.
const readSave = async () => { past = null; return opening(await sisters.read()); };

// The saved airline was changed by another tab or another device: show that one. Until it is open, the old one must not be saved over it.
async function follow() { const at = scrollY; turn += 1; flying = false; following = true; try { sisters.again(); save = await readSave(); } finally { following = false; } if (save && isLong(save.advancedTo)) await wake(); draw(); scrollTo(0, at); }

function showCount() {
  if (!save || !app.querySelector('.bar')) return; refreshBar(app.querySelector('.bar'), { save, fmt });
  const counts = { problems: [problemsToFix(save, planOf, noticesFrom(world, save, now())).length, 'problem to fix', 'problems to fix'], messages: [unread(world, save), 'message not read', 'messages not read'] };
  for (const box of app.querySelectorAll('[data-count]')) { if (!counts[box.dataset.count]) continue; const [count, one, many] = counts[box.dataset.count]; box.hidden = !count; box.textContent = fmt.whole(count); box.setAttribute('aria-label', fmt.count(count, one, many)); }
}

const isPhone = () => root.dataset.layout === 'phone';

function shell(home) {
  const a = save.airline;
  app.innerHTML = `<a class="skip" href="#main">Skip to the Page</a>
  <aside class="menu">${logo(world.settings.game.name)}<div class="airline"><b>${esc(a.name)}</b><span>${esc(homeLine(home))}</span></div>
    <nav aria-label="Main"></nav></aside>
  <header class="bar"></header>
  <main id="main" tabindex="-1"></main>`;
  clock = drawBar(app.querySelector('.bar'), { world, save, fmt, home, now, isPhone, page: address()[0], open: (go) => { if (location.hash === go) draw(true); else location.hash = go; } });
  app.querySelector('.skip').onclick = (e) => { e.preventDefault(); document.getElementById('main').focus(); };
  showMenu();
}
function showMenu() { drawMenu(app.querySelector('.menu nav'), { menu: world.menu, key: world.settings.game.menuKey, favouritesKey: world.settings.game.favouritesKey, page: address()[0].page, isPhone: isPhone(), drawn: showCount }); }

const homeLine = (at) => `${save.airline.iata} · ${placeName(at)} (${at.iata})`;
// Swaps in another airline, or none at all.
function take(next) {
  save = opening(next && bringForward(next, world));
  if (save) { keep(); markSeen(); } else { sisters.clear(); for (const key of ['seenKey', 'foldKey', 'unsavedKey']) putRaw(world.settings.game[key], null); online?.changed(); players?.closed(online.isEmpty); }
}
// Flies the airline a long way on, a stretch at a time, with a window that says how far it has come if it takes a while. Gives nothing if the airline was changed before it was done, here, in another tab or on another device.
async function flyOn(steps, until) {
  const { ui } = world.settings, mine = turn += 1, { zone } = homeNow(), box = catchingUp({ ui, from: save.advancedTo, until, day: (ms) => fmt.day(ms, zone) }), at = document.activeElement; following = flying = app.inert = true;
  try { return await inTurns(steps(ui.catchUpHours * HOUR), { ui, tell: box.tell, still: () => turn === mine }); } finally { box.close(); app.inert = false; if (turn === mine) following = flying = false; if (at?.isConnected) at.focus({ preventScroll: true }); }
}
const isLong = (since) => now() - since >= world.settings.ui.awayMinMinutes * MINUTE;
// Flies the time the airline was shut, and says what happened, if it was shut for long enough to matter.
async function catchUpFrom(since) {
  const at = now(); if (!save || !isLong(since)) return () => {};
  const away = await flyOn((ms) => forward(save, since, at, world, ms), at); if (!away) return () => {}; save = away.save;
  return () => { if (away.report) showAway(context(), away.report, since, at); };
}
// The game was open all along, but the computer was asleep, or a copy that hasn't been flown for a while came from elsewhere.
async function wake() { const at = now(), awake = await flyOn((ms) => inSteps(save, at, world, ms), at); if (awake) { Object.assign(save, awake); keep(true); showCount(); } }
const homeNow = () => world.airports.find((a) => a.iata === save.airline.home);
const arrive = (shown) => takeOff(app, { name: save.airline.name, note: homeLine(homeNow()), rules: world.settings.takeOff, open: () => { shown?.remove(); goToDashboard(); }, money: { value: save.cash, draw: (value) => fig(fmt.money(value)) } });
// Finishes any move between the player's airlines that was cut short, and tells the open one what the others fly.
const settle = async () => { try { await sisters.settle(); } catch (error) { console.error(error); notice(error.message); } };
// Shows whichever airline is chosen, flown up to now. Nothing is saved until it is there, so one can't be written over another.
async function showOpen(show = goToDashboard) {
  following = true; try { save = await readSave(); } finally { following = false; }
  meetPlayers(save?.advancedTo); const tell = await catchUpFrom(save?.lastOpenedAt); if (save) { catchUp(); keep(true); markSeen(); await settle(); hearAgreements(); } await show(); tell();
}
async function openAirline(at, show) {
  catchUp(); if (await sisters.write(save) === false) { notice('This browser refused to save, so the other airline can’t be opened now.'); return; }
  following = true; sisters.choose(at); await showOpen(show);
}
const goToDashboard = () => { history.replaceState(null, '', '#dashboard'); draw(true); };

// The Used Market with other players (sim/shared-market.js). fresh gives whether the list changed. take writes an aircraft down for the open airline before it is bought.
const sharedMarket = {
  async fresh() { catchUp(); const ids = () => save?.market?.list.map((x) => x.id).join(), was = ids(); await players.freshMarket(); return was !== ids(); },
  async take(x) { const mine = save, got = await players.takeUsed(mine, x); if (got && save !== mine) { players.giveBack(x); throw new Error('Your airline has just changed on another device. Try again.'); } return got; },
  giveBack: (x) => players.giveBack(x),
};
// The gates real players share, in the same way (app/online/gates.js). x is { at, gate }.
const sharedGates = {
  async take(x) { const mine = save, got = await players.takeGate(mine, x); if (got && save !== mine) { players.giveGate(x); throw new Error('Your airline has just changed on another device. Try again.'); } return got; },
  giveBack: (x) => players.giveGate(x),
};
// What goes on the player's card: every airline of theirs, as it is in their account now. Nothing goes while a newer copy is being opened, or when there is none: it is sent once there is.
async function savesToSend() {
  await online.newest(); const list = save && !following ? (await sisters.all()).map((x) => x.save).filter(inShared) : []; if (!list.length || following) throw Object.assign(new Error('Nothing to send yet'), { kind: 'changed' }); return list;
}
// Somebody else had these first. Another airline of the player's hears of it once it is open.
function lostGates(lost) {
  if (!save || following) return; for (const { by, at, gate } of lost) { const x = by === players.idOf(save) && save.gates.list.find((y) => y.at === at && y.gate === gate); if (!x) continue; const done = act(save, now(), world, 'gates', (mine, copy, out) => loseGate(world, copy, mine, out, x.id)); if (!done.problem) Object.assign(save, done.save); } keep(true); showCount();
}

function context() {
  return { world, save, past, fmt, fig, now, notice, keep, planOf, setTheme, theme: () => root.dataset.theme, shared: players && sharedMarket, agreements: agreements && withAgreements, alliances: alliances && withAlliances, sharedGates: players && sharedGates, takeNames: players?.takeNames, home: save && world.airports.find((a) => a.iata === save.airline.home), isPhone, online, redraw: () => draw(true), refreshMenu: showCount,
    go: (hash) => { location.hash = hash; },
    // The one way a page changes a part of the airline: brings it up to date, makes the change, and saves. Gives back { problem } if it couldn't be done.
    act: (system, change) => { const done = act(save, now(), world, system, change); if (!done.problem) { Object.assign(save, done.save); keep(); showCount(); } return done; },
    // Swaps in every airline of a backup, or none at all. If they can't be shown, the old ones come back, untouched.
    replaceSave: async (next) => {
      if (!next) { const all = agreements ? (await sisters.all()).map((x) => x.save) : []; take(null); goToDashboard(); leaveAgreements(all); return; } const before = save, list = [next].flat(); following = true;
      try { await sisters.replace(list); following = false; save = null; take(list[0]); const tell = await catchUpFrom(list[0].lastOpenedAt); keep(); goToDashboard(); tell(); } catch (error) { following = false; save = opening(before); draw(true); throw error; } await settle();
    },
    // The player's other airlines: see app/sisters.js. open shows another one, leave removes the open one and shows the next, and start founds one and shows it.
    sisters: { count: sisters.count, all: sisters.all, move: sisters.move, open: openAirline, leave: () => { const gone = save; following = true; sisters.drop(); leaveAgreements([gone]); return showOpen(); },
      close: async (id) => { const gone = agreements && (await sisters.all()).find((x) => idOf(x.save) === id)?.save, done = await sisters.close(id); if (gone && !done.problem) leaveAgreements([gone]); return done; },
      start: async (input, amount) => { const done = await sisters.start(input, amount); if (!done.problem) await openAirline(done.at, () => arrive()); return done; } },
    // A new airline gets a moment of its own on the way to its dashboard.
    startAirline: async (next) => {
      if (past) { sisters.clear(); past = null; } take(next); meetPlayers(); const at = homeNow();
      const words = { home: placeName(at), airports: fmt.whole(world.airports.length), countries: fmt.whole(countriesIn(world.airports)), cash: fmt.money(save.cash) };
      const shown = await playFilm(app, { world, loading: film, words, mostWaitMs: world.settings.film.mostWaitMs });
      return arrive(shown);
    },
    cabinPlan: (design, options = {}) => { const aircraft = find(world.aircraft, design.aircraft); return drawPlan(planOf(design), design, aircraft, world.cabin, world.settings.drawing, { detail: false, label: `Seat plan: ${design.name}`, ...options }); } };
}

// The page in the address and what follows it: #aircraft/2 is that page and '2'. Any address the game doesn't know is the first page.
function address() { const [name, ...rest] = location.hash.slice(1).split('/'), pages = pagesIn(world.menu), page = pages.find((p) => p.page === name); return page ? [page, ...rest] : [pages[0]]; }
// Each page's file is fetched once: as soon as the pointer reaches a link to it, so it is ready by the time the link is pressed.
const coming = new Map();
function fetchPage(page) {
  if (!coming.has(page)) coming.set(page, loadPage(world, page).catch((error) => { coming.delete(page); throw error; }));
  return coming.get(page);
}
function getReady(e) { const page = e.target.closest?.('a[href^="#"]')?.getAttribute('href').slice(1).split('/')[0]; if (page && pagesIn(world.menu).some((p) => p.page === page)) fetchPage(page).catch(() => {}); }
// Goes to the page in the address.
async function visit() {
  const { page } = address()[0];
  // The menu answers the press at once, even when the page itself is still on its way.
  if (!pageReady(page) && app.querySelector('.menu nav')) showMenu();
  try { await fetchPage(page); } catch (error) { console.error(error); history.replaceState(null, '', shown); if (app.querySelector('.menu nav')) showMenu(); notice('That page could not be loaded. Check your connection, then try again.'); return; }
  if (address()[0].page === page) glide(() => draw(true));
}
// Changes the page with a short, soft move, where the browser can and the player hasn't asked for less motion.
// Never in Safari or on an iPhone: the move crashes their engine, WebKit (tested 27 Dec 2026). Only WebKit has GestureEvent.
function glide(change) {
  if (!document.startViewTransition || 'GestureEvent' in window || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) { change(); return; }
  root.dataset.moving = ''; const move = document.startViewTransition(change), over = () => { if (glide.last === move) delete root.dataset.moving; }; glide.last = move; move.ready.catch(() => {}); move.finished.then(over, over);
}

// moved is true when the player has gone somewhere, so the keyboard should carry on from the new page.
function draw(moved = false) {
  const [page, ...rest] = address(); if (save && !pageReady(page.page)) { visit(); return; }
  leave(); leave = () => {}; clearInterval(clock); catchUp();
  const ctx = { ...context(), page }; screen = ctx;
  // Another airline is founded on the same page as the first, with the open one as its parent.
  if (save && rest[0] === START && page.founds && !cantStart(world, save, sisters.count())) { document.title = world.settings.game.name; leave = showFounding(app, { ...ctx, parent: save }) ?? leave; scrollTo(0, 0); return; }
  if (!save) { document.title = world.settings.game.name; film = loadFilm(world); leave = showFounding(app, ctx) ?? leave; online?.foot(app.querySelector('.found-form')); scrollTo(0, 0); return; }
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
  function relayout() { if (app.querySelector('.bar')) { shapeBar(app.querySelector('.bar'), isPhone()); showMenu(); } screen.relayout?.(); }
}

try {
  // A page from before files carried their version (30 Dec 2026) is opened again, once: refreshing always gets the new one.
  if (!globalThis.fileNow && !sessionStorage.getItem('lukeairlinesim.newest')) { sessionStorage.setItem('lukeairlinesim.newest', String(true)); location.reload(); await new Promise(() => {}); }
  // An old page that is about to be refreshed never opens an airline (index.html).
  [world] = await Promise.all([loadWorld(), globalThis.isLatest]);
  fmt = formats(world.settings.locale, world.economy.currency, world.settings.shortMoney); fig = drawFigures();
  root.dataset.theme = readText(world.settings.game.themeKey) === 'dark' ? 'dark' : 'light'; paintTop();
  watchSize();
  // Signs in first, when accounts are on, and gets the player's airlines from their account.
  sisters = makeSisters({ world, now, opening: () => following, current: () => save, swap: (next) => Object.assign(save, next), changed: (flown) => online?.changed(flown), past: (name) => { past = name; }, unread: () => notice(`Your saved airline could not be read. ${online ? 'Reload the page to try again.' : 'A copy has been kept in this browser.'}`) });
  online = await openOnline(app, { world, fmt, now, notice, newer: follow });
  sisters.again(true); save = await readSave();
  if (online && world.players.on) { world.paints = new Map(); players = makePlayers({ world, cloud: online.cloud, now, saves: savesToSend, cardArt: makeCardArt({ world, load: async (name) => { world[name] ??= await read(`data/${name}.json`); } }), met: async () => { if (!shownYet) return; await lookAgreements(); meetPlayers(); hearAgreements(); }, lostGates }); if (world.agreements.on) { agreements = makeAgreements({ world, cloud: online.cloud, now }); alliances = makeAlliances({ world, cloud: online.cloud, now }); } await Promise.all([players.look(), lookAgreements()]); meetPlayers(save?.advancedTo); shownYet = true; if (!save) players.closed(online.isEmpty); }
  addEventListener('hashchange', visit); app.addEventListener('pointerover', getReady);
  tapNotes(); watchForNewer({ rules: world.settings.ui.newer, canReload: () => !flying && !following && !online?.state().waiting });
  // The same airline open in another tab: follow what was done there.
  addEventListener('storage', (e) => { if (e.key === sisters.key()) follow(); });
  const tell = await catchUpFrom(save && (Number(readText(world.settings.game.seenKey)) || save.lastOpenedAt));
  if (save) { catchUp(true); await settle(); hearAgreements(); }
  await Promise.all([...new Set([pagesIn(world.menu)[0], address()[0]].map((p) => p.page))].map(fetchPage));
  draw();
  tell(); askForLogo(context(), () => draw());
  // Saving a big airline takes a moment, so the page is shown first. Closing the game before then loses nothing: it is worked out again.
  if (save) setTimeout(() => { keep(true); markSeen(); }, world.settings.ui.settleMs);
  setInterval(() => { if (following) return; if (players && serverClock.isApart(online.clockApartMs)) players.look(); if (save && isLong(save.advancedTo)) wake(); else catchUp(); markSeen(); }, world.settings.ui.dashboardRefreshMs);
  addEventListener('pagehide', markSeen);
} catch (error) {
  console.error(error); clearInterval(clock);
  // With accounts on, the browser has no copy: what is open came from the account, and is still there.
  const key = sisters?.key() ?? world?.settings.game.saveKey, kept = world && await openText(readText(key));
  app.innerHTML = `<div class="failed"><h1>The Game Could Not Start</h1><p>${kept ? `Something went wrong while opening your airline. It is still saved in ${isTaken(key) ? 'your account' : 'this browser'}, and you can download a copy.` : 'A file did not load. Check your connection, then reload the page. Your airline is safe.'}</p><p class="actions"><button type="button" class="button">Reload the Page</button>${kept ? `<a class="button" download="${world.settings.game.backupName}.json">Download Backup</a>` : ''}</p></div>`;
  if (kept) app.querySelector('a').href = URL.createObjectURL(new Blob([kept], { type: 'application/json' }));
  app.querySelector('button').onclick = () => location.reload();
}

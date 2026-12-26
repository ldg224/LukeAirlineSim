// Accounts and saving online. main.js opens this before it reads the save: it signs the player in, makes sure the right airline is in the browser, and from
// then on sends each change up. The browser's own copy is always the one being played, so the game carries on by itself without a connection.
// While config/online.json says off, openOnline gives back null and nothing here does anything.
import { read, readText, writeText } from '../store.js';
import { unpack } from '../pack.js';
import { isUsableSave } from '../../sim/airline.js';
import { makeCloud } from './cloud.js';
import { freshNote, isWaiting, makeSync } from './sync.js';
import { squash, unsquash } from '../squash.js';
import { makeBundle } from './bundle.js';
import { makeScreens } from './screens.js';
import { drawCard } from './card.js';

const style = (name) => new Promise((done) => document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `styles/${name}.css`, onload: done, onerror: done })));
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const BROWSER = 'browser', OUT = 'out', GONE = 'gone';

export async function openOnline(root, { world, fmt, now, notice, newer }) {
  const rules = await read('config/online.json'); if (!rules.on) return null;
  await Promise.all(['online.tokens', 'online'].map(style));
  const { game } = world.settings, { saveKey } = game, { keys } = rules, watchers = new Set();
  const stored = (key) => { try { return JSON.parse(readText(key)); } catch { return null; } }, store = (key, value) => writeText(key, value && JSON.stringify(value));
  const lock = (job) => (navigator.locks ? navigator.locks.request(keys.sync, job) : job());
  const open = (text) => { try { const s = unpack(text); return isUsableSave(s, game.saveVersion, world) ? s : null; } catch { return null; } };
  const airlines = makeBundle({ saveKey, others: keys.others, squashFrom: game.squashFromLetters, read: readText });
  // Every airline in a bundle, the first one first, or null if any of them can't be read.
  const openAll = (text) => { try { const all = airlines.listOf(text).map(open); return all.length && all.every(Boolean) ? all : null; } catch { return null; } };
  const facts = (text, at) => { const all = text && openAll(text); if (!all) return null; const [s, ...more] = all, sum = (value) => all.reduce((total, x) => total + value(x), 0);
    return { many: more.length > 0, name: s.airline.name + (more.length ? ` and ${fmt.whole(more.length)} More` : ''), iata: s.airline.iata, home: s.airline.home, cash: sum((x) => x.cash), fleet: sum((x) => (x.fleet ?? []).length), at: at || Math.max(...all.map((x) => x.lastOpenedAt || x.foundedAt)), text: more.length ? text : airlines.partsOf(text)[saveKey] }; };
  const inBrowser = async () => facts(await airlines.text());
  const download = ({ text, iata }) => { const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: `${game.backupName}-${iata}-${new Date(now()).toISOString().split('T')[0]}.json` }); link.click(); URL.revokeObjectURL(link.href); };
  const cloud = makeCloud({ rules, now, renewed: (account) => store(keys.account, account) });
  const screens = makeScreens(root, { world, fmt, rules, cloud, download, factsOf: inBrowser });
  let sync, played, playing = false, problem = '', ended = false, told = false, timer;
  const show = () => { for (const look of watchers) look(); };

  // An airline that isn't this account's is squashed and kept beside the save, never thrown away.
  const heldKey = (who) => `${keys.held}.${who}`;
  async function aside(who, note) {
    let key = heldKey(who); while (readText(key)) key += '+';
    if (!store(key, { note, save: await squash(await airlines.text()) })) throw Object.assign(new Error('This browser has no room to keep the airline that is already in it. Download a backup of it first, then clear some space.'), { kind: 'full' });
    airlines.place(new Map()); store(keys.sync, null);
  }
  async function bringBack(who) {
    let key = heldKey(who); while (readText(`${key}+`)) key += '+';
    const held = stored(key); if (!held || airlines.has()) return;
    if (airlines.place(await airlines.prepare(await unsquash(held.save)))) { store(keys.sync, held.note); writeText(key, null); }
  }
  // Signing out finishes here, after the page has reloaded, so nothing can still be playing the airline that is being put away.
  async function leave() {
    const account = stored(keys.account); if (!account?.leaving) return '';
    const note = stored(keys.sync), mine = note?.uid === account.uid, unsent = mine && account.leaving === OUT && isWaiting(note) && airlines.has();
    if (unsent) await aside(account.uid, note);
    else if (mine) { airlines.place(new Map()); store(keys.sync, null); }
    if (account.leaving === GONE) for (let key = heldKey(account.uid); readText(key); key += '+') writeText(key, null);
    for (const key of [game.seenKey, game.foldKey]) writeText(key, null);
    store(keys.account, null); await bringBack(BROWSER);
    return unsent ? 'Your last changes couldn’t be saved online. They are kept in this browser until you sign in here again.' : account.leaving === GONE ? 'Your account and everything in it have been deleted.' : '';
  }
  // Links in emails open the game with what they are for in the address.
  async function followLink() {
    const asked = new URLSearchParams(location.search), mode = asked.get('mode'), code = asked.get('oobCode'); if (!mode || !code) return '';
    history.replaceState(null, '', location.pathname + location.hash);
    if (mode === 'resetPassword') { const account = await screens.newPassword(code); if (account) store(keys.account, account); return ''; }
    try { await cloud.finish(code); return mode === 'verifyEmail' ? 'Your email address is confirmed.' : 'Your email address has been changed. Sign in with it.'; } catch (error) { return error.message; }
  }
  // Whose airline is in this browser? Another account's is put aside. One with no account yet can be moved into this one.
  async function claim(uid) {
    const note = stored(keys.sync);
    if (airlines.has() && note && note.uid !== uid) await aside(note.uid, note); else if (note && note.uid !== uid) store(keys.sync, null);
    if (!airlines.has()) await bringBack(uid);
    if (!airlines.has() || stored(keys.sync)) return;
    const here = await inBrowser(); if (!here) { await aside(BROWSER, null); return; }
    const head = await cloud.head(uid), got = head && await cloud.load(uid, head), there = got && facts(got.text, got.head.at);
    if (got && !there) throw Object.assign(new Error('Your online airline was saved by a newer version of the game. Reload the page to get it.'), { kind: 'unreadable' });
    if (await screens.move(here, there) === 'here') store(keys.sync, { ...freshNote(uid), base: head?.time ?? null, parts: head?.parts ?? 0, root: head?.root ?? '', changes: 1, changedAt: here.at }); else await aside(BROWSER, null);
  }
  const ask = ({ here, there }) => { const mine = facts(here.text, here.at); return !there ? screens.removed(mine) : screens.two(mine, facts(there.text, there.at)); };
  const syncFor = (uid) => makeSync({ cloud, uid, rules, airlines, read: readText, write: writeText, now, lock, ask, tell: notice, usable: (text) => Boolean(openAll(text)), nameOf: (text) => unpack(airlines.partsOf(text)[saveKey]).airline.name,
    // The new copy may have been played more recently than this browser was: While You Were Away starts from there.
    newer: (text) => { writeText(game.seenKey, text && String(open(airlines.playedIn(text)).lastOpenedAt)); played = airlines.played(); return playing ? newer() : undefined; } });

  function plan(ms) { clearTimeout(timer); timer = setTimeout(settle, ms); }
  function trouble(error) {
    if (!error.kind) console.error(error);
    ended = error.kind === 'signed-out';
    problem = ended || ['full', 'refused', 'unreadable'].includes(error.kind) ? `${error.message} Your airline is safe in this browser.` : 'Your airline can’t be saved online right now. It is safe in this browser, and will go up as soon as it can.';
    if (!told) { told = true; notice(problem); }
    if (!ended) plan(rules.retryMs); show();
  }
  async function settle() {
    if (ended) return; clearTimeout(timer); timer = undefined;
    try { await sync.settle(); problem = ''; told = false; if (isWaiting(sync.note()) && timer === undefined) plan(rules.saveAfterMs); show(); } catch (error) { trouble(error); }
  }

  async function enter() {
    let said = await lock(leave); said = await followLink() || said;
    for (;;) {
      let account = stored(keys.account);
      if (!account) { account = await screens.signIn({ said }); store(keys.account, account); }
      cloud.use(account); said = '';
      try {
        await lock(() => claim(account.uid)); sync = syncFor(account.uid);
        const first = sync.settle(), here = airlines.has(); let done = false;
        const watched = first.then(() => { done = true; }, (error) => { if (done === null) trouble(error); else throw error; });
        // A slow connection doesn't hold up an airline that is already here.
        await (here ? Promise.race([watched, wait(rules.startWaitMs)]) : watched);
        if (!done) done = null;
        return;
      } catch (error) {
        if (error.kind === 'signed-out') { store(keys.account, null); said = error.message; continue; }
        if (sync && airlines.has() && ['offline', 'busy', 'broken', 'refused'].includes(error.kind)) { trouble(error); return; }
        if (!error.kind) console.error(error);
        if (await screens.blocked(error.kind ? error : new Error('Something went wrong while opening your airline.'), await inBrowser()) === 'out') { store(keys.account, { ...account, leaving: OUT }); said = await lock(leave); }
      }
    }
  }
  await enter(); playing = true; played = airlines.played();

  // Looks for a newer copy now and then, and at once when the player comes back to this window, so they carry on from where the other device got to.
  let looked = now(); const run = () => { if (!document.hidden) { looked = now(); settle(); } }, back = () => { if (now() - looked > rules.lookAgainMs) run(); };
  setInterval(run, rules.checkEveryMs); addEventListener('online', run);
  for (const what of ['focus', 'pageshow', 'pointermove', 'pointerdown', 'keydown']) addEventListener(what, back, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden || isWaiting(sync.note())) settle(); });
  // Signed out, or in as someone else, in another tab.
  addEventListener('storage', (e) => { if (e.key !== keys.account) return; const account = stored(keys.account); if (account?.uid !== cloud.account()?.uid || account.leaving) location.reload(); else cloud.use(account); });

  const goodbye = (leaving) => { store(keys.account, { uid: sync.note().uid, leaving }); location.reload(); };
  const online = {
    cloud, watch: (look) => { watchers.add(look); return () => watchers.delete(look); },
    state: () => ({ email: cloud.account()?.email ?? '', problem, ended, waiting: isWaiting(sync.note()), sentAt: sync.note().sentAt }),
    // main.js says so after every save. flown is true when nothing but the clock changed it.
    // Opening another of the airlines isn't a change either, but the next device should open the same one, so it goes up at once.
    changed: (flown = false) => { const turned = airlines.played() !== played; played = airlines.played(); sync.changed(flown, turned); if ((!flown || turned) && !ended) { if (timer === undefined || problem) plan(rules.saveAfterMs); show(); } },
    async signOut() { if (!ended) await Promise.race([settle(), wait(rules.waitMs)]); goodbye(OUT); },
    signInAgain: () => { store(keys.account, null); location.reload(); },
    async deleteAccount(password) { const { uid } = sync.note(); await lock(() => cloud.deleteAccount(password)); store(keys.account, { uid, leaving: GONE }); location.reload(); },
    // Settings gives it a block to fill. With no airline yet, the starting page gets one line that opens the same thing.
    card: (box, save) => drawCard(box, { online, rules, fmt, notice, zone: () => world.airports.find((a) => a.iata === save?.airline.home)?.zone, download: save && (async () => download(await inBrowser())) }),
    foot(box) {
      const line = document.createElement('p'); line.className = 'hint on-foot'; line.innerHTML = 'Signed in as <b></b>. <button type="button" class="text-button">Your Account</button>'; line.querySelector('b').textContent = online.state().email; box.append(line);
      line.querySelector('button').onclick = () => {
        const dialog = document.createElement('dialog'); dialog.className = 'away on-account'; dialog.setAttribute('aria-label', 'Your Account'); dialog.innerHTML = '<section class="side-card"></section><form method="dialog"><button class="button">Close</button></form>';
        document.body.append(dialog); const stop = online.card(dialog.firstChild); dialog.addEventListener('close', () => { stop(); dialog.remove(); }); dialog.showModal();
      };
    },
  };
  return online;
}

// Accounts and saving online. main.js opens this before it reads the save: it signs the player in, gets their airlines from their account, and from then on
// saves each change straight back. The account has the only saved copy. The browser keeps nothing but who is signed in, so without a connection the game waits.
// While config/online.json says off, openOnline gives back null and nothing here does anything.
import { browser, read, readText, takeOver, writeText } from '../store.js';
import { unpack } from '../pack.js';
import { isUsableSave } from '../../sim/airline.js';
import { clock } from './clock.js';
import { CloudError, makeCloud } from './cloud.js';
import { early } from './early.js';
import { isWaiting, makeSync } from './sync.js';
import { makeBundle, makeHolder } from './bundle.js';
import { makeScreens } from './screens.js';
import { drawCard, showSaved } from './card.js';
import { removeAll } from './agreements.js';
import { makeAlliances } from './alliances.js';

const style = (name) => new Promise((done) => document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: globalThis.fileNow?.(`styles/${name}.css`) ?? `styles/${name}.css`, onload: done, onerror: done })));
const SLOW = ['offline', 'busy', 'limit'];

export async function openOnline(root, { world, fmt, now, notice, newer }) {
  const rules = await read('config/online.json'); if (!rules.on) return null;
  await Promise.all(['online.tokens', 'online'].map(style));
  const { game } = world.settings, { saveKey } = game, { keys } = rules, watchers = new Set();
  const stored = (key) => { try { return JSON.parse(readText(key)); } catch { return null; } }, store = (key, value) => writeText(key, value && JSON.stringify(value));
  const open = (text) => { try { const s = unpack(text); return isUsableSave(s, game.saveVersion, world) ? s : null; } catch { return null; } };
  // Airlines played in this browser before there were accounts. From here on, everything about an airline is held by the page and never written in the browser.
  const old = makeBundle({ saveKey, others: keys.others, store: browser }), holder = makeHolder((key) => key === saveKey || key === keys.sync || [`${saveKey}.`, keys.others].some((start) => key.startsWith(start)));
  takeOver(holder); const airlines = makeBundle({ saveKey, others: keys.others, store: holder });
  // Every airline in a bundle, the first one first, or null if any of them can't be read. A big one takes a moment to open, so the last answer is kept. They are only for looking at.
  let last = {}; const openAll = (text) => { if (last.text === text) return last.all; let all = null; try { all = airlines.listOf(text).map(open); if (!all.length || !all.every(Boolean)) all = null; } catch { all = null; } last = { text, all }; return all; };
  const facts = (text) => { const all = text && openAll(text); if (!all) return null; const [s, ...more] = all, sum = (value) => all.reduce((total, x) => total + value(x), 0);
    return { many: more.length > 0, name: s.airline.name + (more.length ? ` and ${fmt.whole(more.length)} More` : ''), iata: s.airline.iata, home: s.airline.home, cash: sum((x) => x.cash), fleet: sum((x) => (x.fleet ?? []).length), at: Math.max(...all.map((x) => x.lastOpenedAt || x.foundedAt)), text: more.length ? text : airlines.partsOf(text)[saveKey] }; };
  const onScreen = async () => facts(await airlines.text());
  const download = ({ text, iata }) => { const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: `${game.backupName}-${iata}-${new Date(now()).toISOString().split('T')[0]}.json` }); link.click(); URL.revokeObjectURL(link.href); };
  let sooner = await early; const cloud = sooner?.cloud ?? makeCloud({ rules, now, hear: clock.hear, renewed: (account) => store(keys.account, account) });
  const screens = makeScreens(root, { world, fmt, rules, cloud, download, factsOf: async () => facts(await old.text()) });
  let sync, played, playing = false, stopped = false, misses = 0, leaving = false, closing = false, late = false, timer, due = Infinity;
  const unsaved = () => Boolean(sync) && isWaiting(sync.note()), show = () => { for (const look of watchers) look(); };

  // Forgets who is signed in, and loads the page again so nothing of theirs stays on the screen.
  function goodbye(gone) { closing = true; store(keys.account, gone ? { gone } : null); for (const key of [game.seenKey, game.foldKey, keys.left, ...(gone ? [game.unsavedKey] : [])]) writeText(key, null); location.reload(); }
  // Links in emails open the game with what they are for in the address.
  async function followLink() {
    const asked = new URLSearchParams(location.search), mode = asked.get('mode'), code = asked.get('oobCode'); if (!mode || !code) return '';
    history.replaceState(null, '', location.pathname + location.hash);
    if (mode === 'resetPassword') { const account = await screens.newPassword(code); if (account) store(keys.account, account); return ''; }
    try { await cloud.finish(code); return mode === 'verifyEmail' ? 'Your email address is confirmed.' : 'Your email address has been changed. Sign in with it.'; } catch (error) { return error.message; }
  }
  // Airlines from before there were accounts can move into this one. They leave the browser only when the account has them and they have been read back whole.
  async function bringIn(uid) {
    const text = await old.text(), here = text && readText(keys.left) !== uid && facts(text); if (!here) return;
    if (await airlines.text() !== text) {
      if (await screens.move(here, await onScreen()) !== 'here') { writeText(keys.left, uid); return; }
      airlines.place(text); sync.changed(false);
    }
    late = false; await sync.settle(); if (late) { await bringIn(uid); return; }
    if ((await cloud.load(uid, await cloud.head(uid), { whole: true })).text !== text) throw new CloudError('broken', 'What came back from your account wasn’t the same as what was sent. Everything is still in this browser.');
    old.place(null);
  }
  const arrived = (here, all) => { if (!playing) screens.opening(here / all); };
  // What early.js began, if it was for this account. Its pieces are in the cloud's hands by then, so settling only looks for anything newer. One that failed is tried again there, unless trying again would only mean waiting twice.
  async function carryOn(uid) { const begun = sooner; sooner = null; if (begun?.uid !== uid) return; begun.listen(arrived); try { await begun.coming; } catch (error) { if (SLOW.includes(error.kind) || error.kind === 'signed-out') throw error; } }
  const syncFor = (uid) => makeSync({ cloud, uid, rules, airlines, read: readText, write: writeText, now, usable: (text) => Boolean(openAll(text)), arrived,
    // It may have been played on another device since it was last open here: While You Were Away starts from whichever is later.
    newer(text) { writeText(game.seenKey, text && String(Math.max(Number(readText(game.seenKey)), openAll(text)[airlines.playedIn(text)].lastOpenedAt))); played = airlines.played(); if (playing) newer(); },
    lost(there) { late = true; if (playing) notice(there ? 'This airline had already been changed on another device, so that is what you see now. Your last change here wasn’t saved.' : 'Your airline was removed on another device.'); } });

  const limitWords = () => `The free service the game saves to has a limit for each day, and it has been reached. It starts again at ${fmt.time(cloud.limitEnds(), Intl.DateTimeFormat().resolvedOptions().timeZone)} your time.`;
  // The game stops behind a window whenever it can't save, so nothing is done that won't be kept.
  function stop(error) {
    const last = unsaved(), keepOpen = last ? ' Your last change isn’t saved yet, so keep this page open.' : '', again = ['again', 'Try Now', 'is-main'], copy = last ? [['copy', 'Download a Backup']] : [];
    // Whatever the page said a moment ago about saving isn't true any more.
    if (last) document.getElementById('notice').classList.remove('is-on');
    stopped = true; screens.cover(error.kind === 'signed-out' ? { title: 'You Have Been Signed Out', lead: `Sign in again to carry on.${last ? ' Your last change wasn’t saved.' : ''}`, picks: [['in', 'Sign In Again', 'is-main']] }
      : error.kind === 'limit' ? { title: 'Online Saving Is Full for Today', lead: `${limitWords()} The game then carries on by itself.${keepOpen}`, picks: [again, ...copy] }
      : SLOW.includes(error.kind) ? { title: error.kind === 'offline' ? 'No Connection' : 'Your Account Can’t Be Reached', lead: `Your airline is kept in your account, so the game waits until it can be reached, then carries on by itself.${keepOpen}`, picks: [again, ...copy] }
      : { title: 'Not Saved', lead: `${error.kind ? error.message : 'Something went wrong while saving.'}${last ? ' Loading the page again goes back to your last save.' : ''}`, picks: [again, ['reload', 'Reload the Page'], ...copy] },
    { again: settle, copy: async () => download(await onScreen()), reload: () => { closing = true; location.reload(); }, in: () => goodbye() }); show();
  }
  // Whichever is wanted sooner: a change never waits behind a slower second try.
  function plan(ms) { if (now() + ms >= due) return; clearTimeout(timer); due = now() + ms; timer = setTimeout(settle, ms); }
  async function settle() {
    clearTimeout(timer); due = Infinity;
    try {
      await sync.settle(); misses = 0; if (stopped) { stopped = false; screens.uncover(); }
      if (unsaved()) plan(rules.saveAfterMs); else if (leaving) goodbye(); show();
    } catch (error) {
      if (!error.kind) console.error(error); misses += 1; const slow = SLOW.includes(error.kind);
      // One missed look is nothing. A change that didn't get there is, and so is a full day.
      if (!slow || error.kind === 'limit' || unsaved() || misses > 1 || leaving) stop(error); if (slow) plan(error.kind === 'limit' ? rules.checkEveryMs : rules.retryMs);
    }
  }

  async function enter() {
    const { gone } = stored(keys.account) ?? {}; if (gone) store(keys.account, null);
    let said = await followLink() || (gone ? 'Your account and everything in it have been deleted.' : '');
    for (;;) {
      let account = stored(keys.account);
      if (!account) { airlines.place(null); store(keys.sync, null); sync = null; account = await screens.signIn({ said }); store(keys.account, account); screens.opening(); }
      if (cloud.account()?.refresh !== account.refresh) cloud.use(account); said = ''; sync ??= syncFor(account.uid);
      // Someone already signed in sees the game's usual first words, unless their airline takes a while to come.
      const slow = setTimeout(() => screens.opening(), rules.openingAfterMs);
      try { await carryOn(account.uid); await sync.settle(); clearTimeout(slow); await bringIn(account.uid); return; } catch (error) {
        clearTimeout(slow);
        if (error.kind === 'signed-out') { store(keys.account, null); said = error.message; continue; }
        if (!error.kind) console.error(error);
        if (await screens.blocked(error.kind === 'limit' ? new CloudError(error.kind, limitWords()) : error.kind ? error : new Error('Something went wrong while opening your airline.'), await onScreen()) === 'out') store(keys.account, null);
      }
    }
  }
  await enter(); playing = true; played = airlines.played();

  // Looks for a newer copy often while the game is being looked at, and at once when the player comes back to it.
  // How long ago is counted on the computer's clock: the other one can stand still while the computer sleeps.
  let looked = Date.now(); const look = () => { if (document.hidden) return; looked = Date.now(); settle(); }, back = () => { if (Date.now() - looked > rules.lookAgainMs) look(); };
  setInterval(look, rules.checkEveryMs); addEventListener('online', settle); addEventListener('offline', () => { stop(new CloudError('offline', '')); plan(rules.retryMs); });
  for (const what of ['focus', 'pageshow', 'pointermove', 'pointerdown', 'keydown']) addEventListener(what, back, { passive: true, capture: true });
  // Back from another app or tab: nothing can be pressed until the newest copy is there, which is usually at once.
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) { if (unsaved()) settle(); return; } if (Date.now() - looked < rules.lookAgainMs) return;
    const at = document.activeElement; looked = Date.now(); root.inert = true; try { await settle(); } finally { root.inert = false; if (at?.isConnected) at.focus({ preventScroll: true }); }
  });
  addEventListener('beforeunload', (e) => { if (!closing && unsaved()) e.preventDefault(); });
  // Signed out, or in as someone else, in another tab.
  addEventListener('storage', (e) => { if (e.key !== keys.account) return; const account = stored(keys.account); if (account?.uid !== cloud.account()?.uid) { closing = true; location.reload(); } else cloud.use(account); });

  const online = {
    cloud, watch: (tell) => { watchers.add(tell); return () => watchers.delete(tell); },
    state: () => ({ email: cloud.account()?.email ?? '', waiting: unsaved(), stopped, sentAt: sync.note().sentAt }),
    // main.js says so after every save. flown is true when nothing but the clock changed it.
    // Opening another of the airlines isn't a change either, but the next device should open the same one, so it goes up at once.
    // soon is for news from another player that shouldn't wait for the hourly save.
    changed: (flown = false, soon = false) => { const turned = soon || airlines.played() !== played; played = airlines.played(); sync.changed(flown, turned); if (!flown || turned) { plan(rules.saveAfterMs); show(); } },
    // Gets anything newer another device saved. A page left open somewhere mustn't tell the other players what the airline was like hours ago.
    newest: () => sync.settle(),
    // Whether the account really has no airline, which isn't the same as one that couldn't be opened.
    isEmpty: async () => { await sync.settle(); return !airlines.has() && !sync.note().base; },
    // Whether the page is on its way out for good, so nothing more is written for this player.
    over: () => closing, clockApartMs: rules.clockApartMs,
    // Signs out once everything is saved.
    signOut() { leaving = true; settle(); },
    // Whoever has a contract with one of the player's airlines gets notice first.
    async deleteAccount(password) { await sync.inTurn(() => cloud.deleteAccount(password, async () => { if (world.agreements.on) { await removeAll({ world, cloud, now, uid: cloud.account().uid }); await makeAlliances({ world, cloud, now }).removeAll(); } })); goodbye(true); },
    // Settings gives it a block to fill. With no airline yet, the starting page gets one line that opens the same thing.
    card: (box, save) => drawCard(box, { world, online, rules, fmt, notice, zone: () => world.airports.find((a) => a.iata === save?.airline.home)?.zone, download: save && (async () => download(await onScreen())) }),
    foot(box) {
      const line = document.createElement('p'); line.className = 'hint on-foot'; line.innerHTML = 'Signed in as <b></b>. <button type="button" class="text-button">Your Account</button>'; line.querySelector('b').textContent = online.state().email; box.append(line);
      line.querySelector('button').onclick = () => {
        const dialog = document.createElement('dialog'); dialog.className = 'away on-account'; dialog.setAttribute('aria-label', 'Your Account'); dialog.innerHTML = '<section class="side-card"></section><form method="dialog"><button class="button">Close</button></form>';
        document.body.append(dialog); const stop = online.card(dialog.firstChild); dialog.addEventListener('close', () => { stop(); dialog.remove(); }); dialog.showModal();
      };
    },
  };
  showSaved(root, online); return online;
}

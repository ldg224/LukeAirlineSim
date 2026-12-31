// Keeps more than one airline for one player: where each is saved, which is open, and moving money and aircraft between them. What the airlines know about each other is in sim/systems/sisters.js.
// The first airline is under saveKey, as it always was. The others are beside it, under sistersKey and a number, and sistersKey with OPEN says which one is being played. With one airline, none of those exist.
import { pack, unpack } from './pack.js';
import { openText, put, putRaw } from './shelf.js';
import { readText } from './store.js';
import { isUsableSave, bringForward, startOf } from '../sim/airline.js';
import { worldFor } from '../sim/faces.js';
import { isLiving } from '../sim/living.js';
import { inShared } from '../sim/living-skies.js';
import { isBeforeStart } from '../sim/players.js';
import { inTurns } from './catch-up.js';
import { HOUR } from '../sim/clock.js';
import { act, inSteps } from '../sim/live.js';
import { cantClose, crossOff, idOf, learn, newSister, receive, send, summaryOf } from '../sim/systems/sisters.js';

const OPEN = 'list', FIRST = 1;
// An airline from before The Great Reset can't be played in the world after it. It is recognised, so the player is told why.
// Nor can one that flew among the computer's airlines, now that the others are real players.
export const isFromBefore = (world, save) => world.living.on && (!isLiving(save) || Boolean(world.players?.on && (!inShared(save) || isBeforeStart(world, startOf(save)))));
// Every airline in a backup, the first one first. A backup of one airline is that airline by itself, and one downloaded with an account has them by the name they are saved under.
export function openBackup(world, text) {
  const { game } = world.settings, found = unpack(text), parts = found.parts && Object.entries(found.parts).filter(([key]) => key === game.saveKey || Number(key.slice(game.sistersKey.length))).sort(([a], [b]) => (b === game.saveKey) - (a === game.saveKey) || (a < b ? -1 : 1)).map(([, value]) => unpack(value));
  const all = found.airlines ?? parts ?? [found]; if (!all.length || all.length > world.sisters.most || new Set(all.map(idOf)).size < all.length || !all.every((s) => isUsableSave(s, game.saveVersion, world))) throw new Error('Not a backup'); if (all.some((s) => isFromBefore(world, s))) throw Object.assign(new Error('An airline from before the reset'), { isOld: true }); return all;
}
// What to tell a player whose backup couldn't be opened.
export const wrongBackup = (world, error) => (error.isOld ? (world.players?.on ? 'That airline is from before everyone started again together, so it can’t be opened now.' : 'That airline flew before The Great Reset, so it can’t be opened now.') : `That file is not a ${world.settings.game.name} backup.`);
export const backupOf = (all) => JSON.stringify(all.length > 1 ? { airlines: all } : all[0], null, 2);

// past(name) is told when the airline to open is from before The Great Reset: it stays where it is until another is started.
// current() is the airline being played, and swap(next) puts a changed one in its place on the screen. opening() is true while another is chosen but isn't on the screen yet.
export function makeSisters({ world, now, current, swap, changed, unread, past = () => {}, opening = () => false }) {
  const { game, ui } = world.settings, places = Array.from({ length: world.sisters.most }, (_, i) => FIRST + i), keyOf = (place) => (place === FIRST ? game.saveKey : `${game.sistersKey}${place}`), used = () => places.filter((p) => readText(keyOf(p)));
  const chosen = () => { const place = Number(readText(`${game.sistersKey}${OPEN}`)); return used().includes(place) ? place : (used()[0] ?? FIRST); };
  // turn goes up whenever the player opens another airline or takes one away. A move still under way then stops where it is, as if the page had closed, and is finished the next time (settle).
  let place = chosen(), turn = 0; const looked = new Map(), go = (to) => { place = to; turn += 1; };
  const write = (at, save) => new Promise((done) => { put(keyOf(at), pack(save, game.packFromLetters), game.squashFromLetters, done); });
  async function read(at) {
    const text = readText(keyOf(at)); if (!text) return null;
    try { const found = unpack(await openText(text)); if (isUsableSave(found, game.saveVersion, world)) { if (!isFromBefore(world, found)) return bringForward(found, world); past(found.airline.name); return null; } } catch { /* handled below */ }
    // Never throw away a save we can't read: keep a copy beside it.
    putRaw(`${game.saveKey}.unreadable${at === FIRST ? '' : `.${at}`}`, text); unread(); return null;
  }
  // There is always one under saveKey: if that one goes, the next takes its place.
  const tidy = () => { const [next] = used(); if (next && next !== FIRST) { putRaw(keyOf(FIRST), readText(keyOf(next))); putRaw(keyOf(next), null); if (place === next) place = FIRST; } };
  const mark = () => putRaw(`${game.sistersKey}${OPEN}`, used().length > 1 || place !== FIRST ? String(place) : null);
  // Every airline as it is now. The open one is the one on the screen, and another is only read.
  const all = async () => { const during = turn; return (await Promise.all(used().map(async (at) => (at === place ? { at, during, open: true, get save() { return current(); } } : { at, during, open: false, save: await read(at) })))).filter((x) => x.save); };
  async function keep(x, save, flown) { if (x.open) swap(save); else x.save = save; if (await write(x.at, save) === false) throw new Error('This browser has no room left.'); changed(flown); }
  const change = async (x, job, flown) => { if (x.during !== turn) return { problem: { kind: 'gone' } }; const done = act(x.save, Math.max(now(), x.save.advancedTo), world, 'sisters', (_, copy, out) => job(copy, out)); if (!done.problem) await keep(x, done.save, flown); return done; };

  // Hands over what one airline has sent. A new airline that hasn't been made yet is made from its note.
  // flown is true when the game does it by itself, so it isn't a change the player made.
  async function deliver(list, from, flown) {
    for (const note of [...from.save.sisters.sent]) {
      if (from.during !== turn) return;
      let to = list.find((x) => idOf(x.save) === note.to);
      if (!to && note.found) { const at = places.find((p) => !readText(keyOf(p))), save = bringForward(newSister(world, from.save, note, game.saveVersion), world); to = { at, during: turn, open: false, save }; list.push(to); await keep(to, save, flown); }
      if (to && (await change(to, (copy, out) => receive(world, copy, out, idOf(from.save), note), flown)).problem?.kind === 'gone') return; await change(from, (copy) => crossOff(copy, note), flown);
    }
  }
  // Another airline flown up to now. Someone may change it while it is being flown, and then it is flown again. Whoever asks a second time meanwhile carries on from the first.
  async function flown(at) {
    for (;;) {
      const text = readText(keyOf(at)); if (!text) return null; const had = looked.get(at);
      const fly = async () => { const from = had?.text === text ? await had.save : await read(at); return from && inTurns(inSteps(from, Math.max(now(), from.advancedTo), worldFor(world, from), ui.catchUpHours * HOUR), { ui }); }, job = { text, save: fly() }; looked.set(at, job);
      try { const save = await job.save; if (readText(keyOf(at)) === text) return save; } catch (error) { looked.delete(at); throw error; }
    }
  }
  // Only one thing at a time may read and write several airlines, and nothing asked for before another one was opened is done after it.
  let last = Promise.resolve(); const inTurn = (job) => { const asked = turn, next = last.then(() => (asked === turn && !opening() ? job() : { problem: { kind: 'gone' } })); last = next.catch(() => {}); return next; };
  // Finishes anything a closed page left half done, then tells the open airline what the others fly.
  const settle = () => inTurn(async () => {
    if (used().length < FIRST + 1 && !current()?.sisters.sent.length) return; const list = await all(); for (const x of [...list]) await deliver(list, x, true);
    const open = list.find((x) => x.open), others = list.filter((x) => !x.open).map((x) => summaryOf(world, x.save)); if (open && JSON.stringify(open.save.sisters.others) !== JSON.stringify(others)) await change(open, (copy, out) => learn(copy, out, others), true);
  });
  return {
    key: () => keyOf(place), count: () => used().length, settle,
    // Everything the player has, flown up to now to look at. Nothing is saved by looking, and looking again only flies the time since, unless what is kept has changed.
    async all() {
      for (;;) { const open = place, list = await Promise.all(used().map(async (at) => (at === open ? { at, open: true, get save() { return current(); } } : { at, open: false, save: await flown(at) }))); if (open === place) return list.filter((x) => x.save); }
    }, read: () => read(place), write: (save) => write(place, save),
    // Looks again at which airline is open, after the saves were changed from outside.
    again(anew) { if (anew || !readText(keyOf(place))) { const to = chosen(); if (to !== place) go(to); } },
    choose(at) { go(at); mark(); },
    // Moves money or an aircraft, by the airlines' ids: what is { amount } or { aircraft }.
    move: (from, to, what) => inTurn(async () => { const list = await all(), [a, b] = [from, to].map((id) => list.find((x) => idOf(x.save) === id)); if (!a || !b || a === b) return { problem: { kind: 'gone' } }; const done = await change(a, (copy, out) => send(world, copy, out, to, what, Math.max(now(), a.save.advancedTo))); if (!done.problem) await deliver(list, a); return done; }),
    // Starts another airline with money from the open one, and gives back where it is kept.
    start: (input, amount) => inTurn(async () => { const list = await all(), a = list.find((x) => x.open), at = now(); if (list.length >= world.sisters.most) return { problem: { kind: 'most' } }; const done = await change(a, (copy, out) => send(world, copy, out, String(at), { amount, found: { ...input, at } }, at)); if (done.problem) return done; await deliver(list, a); const made = a.during === turn && list.find((x) => idOf(x.save) === String(at)); return made ? { at: made.at } : { problem: { kind: 'gone' } }; }),
    // Closes an airline that isn't open. What cash it has left comes to the open one.
    close: (id) => inTurn(async () => {
      const list = await all(), x = list.find((y) => idOf(y.save) === id), open = list.find((y) => y.open); if (!x || x.open) return { problem: { kind: 'gone' } }; const no = cantClose(x.save); if (no) return { problem: no };
      if (x.save.cash > 0) { const done = await change(x, (copy, out) => send(world, copy, out, idOf(open.save), { amount: copy.cash }, now())); if (done.problem) return done; await deliver(list, x); if (x.during !== turn) return { problem: { kind: 'gone' } }; }
      putRaw(keyOf(x.at), null); tidy(); open.at = place; await change(open, (copy, out) => learn(copy, out, list.filter((y) => y !== x && !y.open).map((y) => summaryOf(world, y.save)))); mark(); changed(); return {};
    }),
    // Takes the open airline away and opens another, or takes them all away.
    drop() { putRaw(keyOf(place), null); tidy(); go(chosen()); mark(); changed(); },
    clear() { for (const p of places) putRaw(keyOf(p), null); go(FIRST); mark(); },
    // Puts a whole backup in place of everything there is, or leaves everything as it was.
    async replace(list) {
      const before = places.map((p) => [keyOf(p), readText(keyOf(p))]), was = place; turn += 1;
      try { for (const p of places) putRaw(keyOf(p), null); for (const [i, save] of list.entries()) if (!(await write(FIRST + i, save))) throw new Error('This browser has no room left.'); place = FIRST; mark(); } catch (error) { for (const [key] of before) putRaw(key, null); for (const [key, text] of before) if (text) putRaw(key, text); place = was; mark(); throw error; }
    },
  };
}

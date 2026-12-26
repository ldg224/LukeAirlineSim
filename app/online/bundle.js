// Everything one account owns in this browser, as one piece of text: the airline under saveKey and any others beside it, whose names start with others.
// It goes online whole or not at all, so money moved between two airlines can never arrive in only one of them.
import { isBusy, openText, putRaw } from '../shelf.js';
import { squash } from '../squash.js';

export function makeBundle({ saveKey, others, squashFrom, read, names = () => Object.keys(localStorage), write = putRaw }) {
  // An airline is under saveKey, or others and a number. Anything else there is a short note, like which one is being played, and goes along as it is.
  const isAirline = (key) => key === saveKey || Number(key.slice(others.length)) > 0;
  const keys = () => [saveKey, ...names().filter((k) => k.startsWith(others)).sort()].filter((k) => read(k));
  const bundle = {
    has: () => Boolean(read(saveKey)), busy: isBusy,
    // All read at one moment, before anything is opened, so a move between two airlines is never seen half done.
    async text() { if (!bundle.has()) return null; const kept = keys().map((key) => [key, read(key)]), parts = {}; for (const [key, value] of kept) parts[key] = isAirline(key) ? await openText(value) : value; return JSON.stringify({ parts }); },
    partsOf: (text) => JSON.parse(text).parts,
    // Every airline in it, the first one first, and the one being played.
    listOf: (text) => Object.entries(bundle.partsOf(text)).filter(([key]) => isAirline(key)).map(([, value]) => value),
    playedIn(text) { const parts = bundle.partsOf(text), note = Object.keys(parts).find((key) => !isAirline(key)); return parts[`${others}${parts[note]}`] ?? parts[saveKey]; },
    // Which one is being played here, as it is written in the browser.
    played: () => keys().filter((key) => !isAirline(key)).map(read).join(),
    // Putting it back is in two steps, because squashing takes a moment and nothing may change between looking and writing.
    async prepare(text) { const parts = text ? bundle.partsOf(text) : {}, ready = new Map(); for (const [key, value] of Object.entries(parts)) ready.set(key, value.length < squashFrom ? value : await squash(value)); return ready; },
    // All of it goes in, or the browser is left as it was.
    place(ready) {
      const before = new Map(keys().map((k) => [k, read(k)])), clear = () => { for (const k of keys()) write(k, null); };
      clear(); for (const [key, value] of ready) if (!write(key, value)) { clear(); for (const [k, v] of before) write(k, v); return false; }
      return true;
    },
  };
  return bundle;
}

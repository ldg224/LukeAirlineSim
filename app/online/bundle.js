// Everything one account owns, as one piece of text: the airline under saveKey and any others beside it, whose names start with others.
// It goes online whole or not at all, so money moved between two airlines can never arrive in only one of them.
import { openText } from '../shelf.js';

// Where the airlines are while the game is open. Nothing in it is written in the browser, and closing the page forgets it: the account has the only saved copy.
export function makeHolder(holds) {
  const held = new Map(); return { holds, names: () => [...held.keys()], read: (key) => held.get(key) ?? null, write(key, value) { if (value === null) held.delete(key); else held.set(key, value); return true; } };
}

export function makeBundle({ saveKey, others, store: { read, write, names } }) {
  // An airline is under saveKey, or others and a number. Anything else there is a short note, like which one is being played, and goes along as it is.
  const isAirline = (key) => key === saveKey || Number(key.slice(others.length)) > 0;
  const keys = () => [saveKey, ...names().filter((k) => k.startsWith(others)).sort()].filter((k) => read(k));
  const bundle = {
    has: () => Boolean(read(saveKey)),
    // All read at one moment, before anything is opened, so a move between two airlines is never seen half done.
    async text() { if (!bundle.has()) return null; const kept = keys().map((key) => [key, read(key)]), parts = {}; for (const [key, value] of kept) parts[key] = isAirline(key) ? await openText(value) : value; return JSON.stringify({ parts }); },
    partsOf: (text) => JSON.parse(text).parts,
    // Every airline in it, the first one first, and which of those is being played.
    listOf: (text) => Object.entries(bundle.partsOf(text)).filter(([key]) => isAirline(key)).map(([, value]) => value),
    playedIn(text) { const parts = bundle.partsOf(text), note = Object.keys(parts).find((key) => !isAirline(key)); return Math.max(0, Object.keys(parts).filter(isAirline).indexOf(`${others}${parts[note]}`)); },
    // Which one is being played, as it is written down here.
    played: () => keys().filter((key) => !isAirline(key)).map(read).join(),
    // Puts these airlines in place of whatever is here. null leaves nothing.
    place(text) { for (const key of keys()) write(key, null); for (const [key, value] of Object.entries(text ? bundle.partsOf(text) : {})) write(key, value); },
  };
  return bundle;
}

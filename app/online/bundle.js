// Everything one account owns in this browser, as one piece of text: the airline under saveKey and any others beside it, whose names start with others.
// It goes online whole or not at all, so money moved between two airlines can never arrive in only one of them.
import { openText, putRaw } from '../shelf.js';
import { squash } from '../squash.js';

export function makeBundle({ saveKey, others, squashFrom, read, names = () => Object.keys(localStorage), write = putRaw }) {
  const keys = () => [saveKey, ...names().filter((k) => k.startsWith(others)).sort()].filter((k) => read(k));
  const bundle = {
    has: () => Boolean(read(saveKey)),
    async text() { if (!bundle.has()) return null; const parts = {}; for (const key of keys()) parts[key] = await openText(read(key)); return JSON.stringify({ parts }); },
    partsOf: (text) => JSON.parse(text).parts,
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

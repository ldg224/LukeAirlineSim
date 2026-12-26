// Where airlines are kept in the browser. A browser holds about 5 million letters for the whole game, and a big airline is more than that, so past a certain
// size it is squashed on the way in. Squashing takes a moment, so the answer comes back through done(kept), at once for a small airline.
import { isTaken, writeText } from './store.js';
import { squash, unsquash } from './squash.js';

const lines = new Map(), lineOf = (key) => { if (!lines.has(key)) lines.set(key, { cut: 0, now: null, next: null }); return lines.get(key); };
// Every save is written as {...}, and squashed letters never start that way.
export const openText = async (text) => (text && !text.startsWith('{') ? unsquash(text) : text);
// Writes a value as it is, or removes it with null, and drops anything still being squashed for the same place.
export function putRaw(key, value) { const line = lineOf(key); line.cut++; line.next = null; return writeText(key, value); }

async function work(key, line) {
  while (line.next) {
    line.now = line.next; line.next = null; const { text, done } = line.now, { cut } = line, small = await squash(text).catch(() => text);
    if (cut === line.cut) { const kept = writeText(key, small); for (const tell of done) tell(kept); }
  }
  line.now = null;
}
export function put(key, text, squashFrom, done = () => {}) {
  // Only the browser is short of room.
  if (text.length < squashFrom || isTaken(key)) { done(putRaw(key, text)); return; }
  // Only the newest copy waits its turn, but everyone who asked is told.
  const line = lineOf(key); line.next = { text, done: [...(line.next?.done ?? []), done] }; if (!line.now) work(key, line);
}
// The page is closing: there is no time to squash, so what is waiting goes in as it is, if there is room.
export function hurry() { for (const [key, line] of lines) { const last = line.next ?? line.now; if (last) { const told = [...new Set([...(line.now?.done ?? []), ...last.done])]; if (writeText(key, last.text)) { line.cut++; line.next = null; for (const tell of told) tell(true); } } } }
globalThis.addEventListener?.('pagehide', hurry);

// Where airlines are kept in the browser. A browser holds about 5 million letters for the whole game, and a big airline is more than that, so past a certain
// size it is squashed on the way in. Squashing takes a moment, so the answer comes back through done(kept), at once for a small airline.
// Everyone who asks is told once: true when what they gave, or something newer, is in; false when the browser had no room; null when the place was emptied first.
import { isTaken, writeText } from './store.js';
import { squash, unsquash } from './squash.js';

// now is what is being squashed for a place, and next is the newest copy behind it. Whatever is written there in the meantime takes both away, so nothing older can go in after it.
const lines = new Map(), lineOf = (key) => { if (!lines.has(key)) lines.set(key, { busy: false, now: null, next: null }); return lines.get(key); };
const take = (line) => { const waiting = [line.now, line.next].filter(Boolean); line.now = line.next = null; return waiting; };
const tell = (waiting, kept) => { for (const { done } of waiting) for (const one of done) one(kept); };
// Every save is written as {...}, and squashed letters never start that way.
export const openText = async (text) => (text && !text.startsWith('{') ? unsquash(text) : text);
// Writes a value as it is, or removes it with null, and drops anything still being squashed for the same place.
export function putRaw(key, value) { const waiting = take(lineOf(key)), kept = writeText(key, value); tell(waiting, value === null ? null : kept); return kept; }

async function work(key, line) {
  line.busy = true;
  try {
    while (line.next) {
      const job = line.now = line.next; line.next = null; const small = await squash(job.text).catch(() => job.text);
      if (line.now === job) { line.now = null; tell([job], writeText(key, small)); }
    }
  } finally { line.busy = false; }
}
export function put(key, text, squashFrom, done = () => {}) {
  // Only the browser is short of room.
  if (text.length < squashFrom || isTaken(key)) { done(putRaw(key, text)); return; }
  // Only the newest copy waits its turn, but everyone who asked is told.
  const line = lineOf(key); line.next = { text, done: [...(line.next?.done ?? []), done] }; if (!line.busy) work(key, line);
}
// The page is closing: there is no time to squash, so what is waiting goes in as it is, if there is room.
export function hurry() { for (const [key, line] of lines) { const last = line.next ?? line.now; if (last && writeText(key, last.text)) tell(take(line), true); } }
globalThis.addEventListener?.('pagehide', hurry);

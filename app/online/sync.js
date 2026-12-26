// Keeps the airline in this browser and the one online the same, and never throws one away without asking.
// Beside the save the browser keeps a note: whose it is, which online copy it came from (base), how many times the player has changed it (changes),
// and how many of those are online (sent). Flights that have flown by themselves are not changes: any copy works them out the same.
import { CloudError } from './cloud.js';

export const freshNote = (uid) => ({ uid, base: null, changes: 0, sent: 0, changedAt: 0, sentAt: 0, flown: false, trying: null, tried: 0 });
export const isWaiting = (note) => Boolean(note) && note.changes !== note.sent;

// What to do, given whether there is an airline here, what is online, and the note.
export function decide(here, head, note) {
  if ((head?.time ?? null) === note.base) return isWaiting(note) ? 'send' : head && !here ? 'fetch' : 'nothing';
  if (!head) return here ? 'ask' : 'fetch';
  return isWaiting(note) && here ? 'ask' : 'fetch';
}

export function makeSync({ cloud, uid, rules, saveKey, read, write, now, usable, nameOf, ask, newer, tell = () => {}, lock = (job) => job(), makeStamp = () => crypto.randomUUID() }) {
  const text = () => read(saveKey), note = () => { try { const n = JSON.parse(read(rules.keys.sync)); return n?.uid === uid ? n : freshNote(uid); } catch { return freshNote(uid); } };
  const mark = (change) => { const next = { ...note(), ...change }; write(rules.keys.sync, JSON.stringify(next)); return next; };
  const put = (value, head, changes) => {
    if (!write(saveKey, value)) throw new CloudError('full', 'This browser refused to save. Free some space, then reload the page.');
    mark({ base: head?.time ?? null, sent: changes, changedAt: head?.at ?? 0, flown: false, trying: null }); newer(value);
  };
  async function send(head) {
    const stamp = makeStamp(), mine = text(), before = mark({ trying: stamp, tried: note().changes, flown: false });
    const time = mine ? await cloud.save(uid, { text: mine, name: nameOf(mine), at: before.changedAt || now(), stamp }, head) : await cloud.remove(uid, head);
    // Anything the player changed while it was sending stays waiting.
    mark({ base: time, sent: before.tried, trying: null, sentAt: now() });
  }
  const open = async (head) => { const got = await cloud.load(uid, head); if (!usable(got.text)) throw new CloudError('unreadable', 'Your online airline was saved by a newer version of the game.'); return got; };

  async function pass() {
    const head = await cloud.head(uid); let n = note();
    // The last save got there, but its answer was lost on the way back.
    if (head && n.trying === head.stamp) n = mark({ base: head.time, sent: n.tried, trying: null, sentAt: now() });
    const step = decide(Boolean(text()), head, n);
    if (step === 'nothing') { if (text() && n.flown && now() - n.sentAt > rules.flownEveryMs) await send(head); return true; }
    if (step === 'send') { await send(head); return true; }
    if (step === 'fetch') {
      const removedHere = isWaiting(n), got = head && await open(head);
      if (note().changes !== n.changes) return false;
      put(got?.text ?? null, got?.head, n.changes); if (removedHere && got) tell('This airline was played on another device after you removed it here, so it has been kept.');
      return true;
    }
    const got = head && await open(head), pick = await ask({ here: { text: text(), at: n.changedAt }, there: got && { text: got.text, at: got.head.at } });
    if (pick === 'there') { put(got?.text ?? null, got?.head, note().changes); return true; }
    mark({ base: head?.time ?? null, changes: note().changes + 1, trying: null }); return false;
  }
  return {
    note, mark,
    changed: (flown) => (flown ? mark({ flown: true }) : mark({ changes: note().changes + 1, changedAt: now() })),
    // Goes round again when something moved while it was working.
    settle: () => lock(async () => {
      for (let i = 0; i < rules.mostPasses; i++) { try { if (await pass()) return; } catch (error) { if (error.kind !== 'changed') throw error; } }
      throw new CloudError('busy', 'Another device keeps saving this airline. Close the game there, then try again.');
    }),
  };
}

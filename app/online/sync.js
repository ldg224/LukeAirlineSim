// Keeps the game on this screen and the account the same. The account has the only saved copy, so whatever is in it is right.
// While the game is open it holds a note: which online copy it came from (base, and parts, its list of pieces), how many times the player has changed it since (changes), and how
// many of those are saved (sent). Flights that have flown by themselves are not changes: every device works them out the same.
// root names the player's last change that is saved. A copy that has only flown on keeps its root, so it never counts as somebody else's.
import { CloudError } from './cloud.js';

const SOON = 'soon';
export const freshNote = (uid) => ({ uid, base: null, parts: '', root: '', changes: 0, sent: 0, sentAt: 0, since: 0, flown: false, trying: null, tried: 0 });
export const isWaiting = (note) => Boolean(note) && note.changes !== note.sent;

// What to do, given whether there is an airline on this screen, what is online, and the note.
export function decide(here, head, note) {
  if ((head?.time ?? null) === note.base) return isWaiting(note) ? 'send' : head && !here ? 'fetch' : 'nothing';
  // It has only flown on there, and so has this one, so there is nothing new to show.
  if (here && head?.root && head.root === note.root) return isWaiting(note) ? 'send' : 'same';
  return 'fetch';
}

// arrived(here, all) is told how many of the missing pieces have come so far. lost(there) is told when a change made here came too late, because another device had already saved a newer one, or had removed the airline (there is false).
export function makeSync({ cloud, uid, rules, airlines, read, write, now, usable, newer, arrived, lost = () => {}, makeStamp = () => crypto.randomUUID() }) {
  const note = () => { try { const n = JSON.parse(read(rules.keys.sync)); return n?.uid === uid ? { ...freshNote(uid), ...n } : freshNote(uid); } catch { return freshNote(uid); } };
  const mark = (change) => { const next = { ...note(), ...change }; write(rules.keys.sync, JSON.stringify(next)); return next; };
  const from = (head) => ({ base: head?.time ?? null, parts: head?.parts ?? '', root: head?.root ?? '' });
  // One at a time, in the order they were asked for.
  let last = Promise.resolve(); const inTurn = (job) => { const next = last.then(job); last = next.catch(() => {}); return next; };
  async function send(head) {
    const stamp = makeStamp(), started = note(), mine = await airlines.text(), root = isWaiting(started) ? stamp : started.root, before = mark({ trying: stamp, tried: started.changes, flown: false });
    const done = mine ? await cloud.save(uid, { text: mine, stamp, root }, head) : await cloud.remove(uid, head);
    // Anything the player changed while it was sending stays waiting.
    mark({ ...from(done && { ...done, root }), sent: before.tried, trying: null, sentAt: now(), since: now() });
  }
  const open = async (head) => { const got = await cloud.load(uid, head, { arrived }); if (!usable(got.text)) throw new CloudError('unreadable', 'Your airline was saved by a newer version of the game. Reload the page to get it.'); return got; };
  // The usual case, in one trip: send on top of the copy this one came from. The store refuses if that is no longer the newest.
  async function sendOn() { const n = note(); if (!isWaiting(n) || n.trying) return false; await send(n.base && { time: n.base, parts: n.parts }); return true; }

  async function pass() {
    const head = await cloud.head(uid); let n = note();
    // The last save got there, but its answer was lost on the way back.
    if (head && n.trying === head.stamp) n = mark({ ...from(head), sent: n.tried, trying: null, sentAt: now(), since: now() });
    const here = airlines.has(), step = decide(here, head, n);
    if (step === 'nothing') { if (here && n.flown && (n.flown === SOON || now() - n.since > rules.flownEveryMs)) await send(head); return true; }
    if (step === 'same') { mark(from(head)); return true; }
    if (step === 'send') { await send(head); return true; }
    const got = head && await open(head), late = isWaiting(note());
    airlines.place(got?.text ?? null); mark({ ...from(got?.head), sent: note().changes, since: now(), flown: false, trying: null }); newer(got?.text ?? null); if (late || (here && !got)) lost(Boolean(got));
    return true;
  }
  return {
    note, inTurn,
    // soon is for something other devices should see before the next hourly save, though the player changed nothing.
    changed: (flown, soon) => (flown ? mark({ flown: soon || note().flown === SOON ? SOON : true }) : mark({ changes: note().changes + 1 })),
    // Goes round again when something moved while it was working.
    settle: () => inTurn(async () => {
      const again = async (job) => { try { return await job(); } catch (error) { if (error.kind !== 'changed') throw error; return false; } };
      if (await again(sendOn)) return;
      for (let i = 0; i < rules.mostPasses; i++) if (await again(pass)) return;
      throw new CloudError('busy', 'Another device keeps saving this airline. Close the game there, then try again.');
    }),
  };
}

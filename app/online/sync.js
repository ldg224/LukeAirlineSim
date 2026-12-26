// Keeps the airlines in this browser and the ones online the same, and never throws a copy away without asking.
// Beside the save the browser keeps a note: whose it is, which online copy it came from (base, in so many parts), how many times the player has changed it
// (changes), and how many of those are online (sent). Flights that have flown by themselves are not changes: any copy works them out the same.
// root names the player's last change that is online. A copy that has only flown on keeps its root, so it never counts as somebody else's.
import { CloudError } from './cloud.js';

const SOON = 'soon';
export const freshNote = (uid) => ({ uid, base: null, parts: 0, root: '', changes: 0, sent: 0, changedAt: 0, sentAt: 0, flown: false, trying: null, tried: 0 });
export const isWaiting = (note) => Boolean(note) && note.changes !== note.sent;

// What to do, given whether there is an airline here, what is online, and the note.
export function decide(here, head, note) {
  if ((head?.time ?? null) === note.base) return isWaiting(note) ? 'send' : head && !here ? 'fetch' : 'nothing';
  if (!head) return here ? 'ask' : 'fetch';
  if (!isWaiting(note)) return 'fetch';
  return head.root && head.root === note.root ? 'send' : here ? 'ask' : 'fetch';
}

export function makeSync({ cloud, uid, rules, airlines, read, write, now, usable, nameOf, ask, newer, tell = () => {}, lock = (job) => job(), makeStamp = () => crypto.randomUUID() }) {
  const note = () => { try { const n = JSON.parse(read(rules.keys.sync)); return n?.uid === uid ? { ...freshNote(uid), ...n } : freshNote(uid); } catch { return freshNote(uid); } };
  const mark = (change) => { const next = { ...note(), ...change }; write(rules.keys.sync, JSON.stringify(next)); return next; };
  const from = (head) => ({ base: head?.time ?? null, parts: head?.parts ?? 0, root: head?.root ?? '' });
  const put = (ready, text, head, changes) => {
    if (!airlines.place(ready)) throw new CloudError('full', 'This browser refused to save. Free some space, then reload the page.');
    mark({ ...from(head), sent: changes, changedAt: head?.at ?? 0, flown: false, trying: null }); newer(text);
  };
  async function send(head) {
    const stamp = makeStamp(), started = note(), mine = await airlines.text(), root = isWaiting(started) ? stamp : started.root, before = mark({ trying: stamp, tried: started.changes, flown: false });
    const done = mine ? await cloud.save(uid, { text: mine, name: nameOf(mine), at: before.changedAt || now(), stamp, root }, head) : await cloud.remove(uid, head);
    // Anything the player changed while it was sending stays waiting.
    mark({ ...from(done && { ...done, root }), sent: before.tried, trying: null, sentAt: now() });
  }
  const open = async (head) => { const got = await cloud.load(uid, head); if (!usable(got.text)) throw new CloudError('unreadable', 'Your online airline was saved by a newer version of the game.'); return got; };
  // The usual case, in one trip: send on top of the copy this one came from. The store refuses if that is no longer the newest.
  async function sendOn() { const n = note(); if (!isWaiting(n) || n.trying) return false; await send(n.base && { time: n.base, parts: n.parts }); return true; }

  async function pass() {
    const head = await cloud.head(uid); let n = note();
    // The last save got there, but its answer was lost on the way back.
    if (head && n.trying === head.stamp) n = mark({ ...from(head), sent: n.tried, trying: null, sentAt: now() });
    const here = airlines.has(), step = decide(here, head, n);
    if (step === 'nothing') { if (here && n.flown && (n.flown === SOON || now() - n.sentAt > rules.flownEveryMs)) await send(head); return true; }
    if (step === 'send') { await send(head); return true; }
    const got = head && await open(head);
    if (step === 'fetch') {
      const ready = await airlines.prepare(got?.text ?? null); if (note().changes !== n.changes || airlines.busy?.()) return false;
      put(ready, got?.text ?? null, got?.head, n.changes); if (isWaiting(n) && got) tell('This airline was played on another device after you removed it here, so it has been kept.');
      return true;
    }
    const mine = await airlines.text(), pick = await ask({ here: { text: mine, at: n.changedAt }, there: got && { text: got.text, at: got.head.at } });
    if (pick === 'there') { put(await airlines.prepare(got?.text ?? null), got?.text ?? null, got?.head, note().changes); return true; }
    mark({ ...from(head), changes: note().changes + 1, trying: null }); return false;
  }
  return {
    note, mark,
    // soon is for something other devices should see before the next hourly save, though the player changed nothing.
    changed: (flown, soon) => (flown ? mark({ flown: soon || note().flown === SOON ? SOON : true }) : mark({ changes: note().changes + 1, changedAt: now() })),
    // Goes round again when something moved while it was working.
    settle: () => lock(async () => {
      const again = async (job) => { try { return await job(); } catch (error) { if (error.kind !== 'changed') throw error; return false; } };
      if (await again(sendOn)) return;
      for (let i = 0; i < rules.mostPasses; i++) if (await again(pass)) return;
      throw new CloudError('busy', 'Another device keeps saving this airline. Close the game there, then try again.');
    }),
  };
}

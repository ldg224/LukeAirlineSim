// Contracts with other real players, in the online store. What a record says and what may be done with it is worked out in sim/agreements.js, and the store's own rules (config/firestore.rules) refuse anything else.
// Every change says which copy it was made from. If the other player did something first, it is refused, and the newest is fetched so the player sees what happened.
import { freeSlot, isOpen, offerProblem, overOf, playerOf, readAgreement, signProblem, standingOf, untilFor } from '../../sim/agreements.js';

const LATE = ['changed', 'refused'], late = { problem: { kind: 'late' } };
// What closing an airline, or the whole account, does with one that is still open: takes the offer back, turns it down or gives notice. leaving says whether an airline is one that goes.
export async function leaveAll({ world, cloud, now, leaving }) {
  for (const raw of await cloud.agreements(cloud.account().uid, world.agreements.read)) {
    const a = readAgreement(world, raw), me = a && [a.from, a.to].find(leaving); if (!me || !isOpen(world, a, now())) continue;
    try { if (a.state === 'signed') { if (!a.notice) await cloud.changeAgreement(a, { by: me }, ['notice']); } else await (a.from === me ? cloud.changeAgreement(a, { state: 'withdrawn' }) : cloud.changeAgreement(a, { state: 'declined' }, ['answered'])); } catch (error) { if (!LATE.includes(error.kind)) throw error; }
  }
}

// When the whole account goes: the same for every airline, and then the offers it sent that are over are removed.
export async function removeAll({ world, cloud, now, uid }) {
  const mine = (x) => playerOf(x) === uid; await leaveAll({ world, cloud, now, leaving: mine });
  for (const raw of await cloud.agreements(uid, world.agreements.read)) if (mine(raw.from) && ['withdrawn', 'declined'].includes(raw.state)) await cloud.dropAgreement(raw);
}

export function makeAgreements({ world, cloud, now }) {
  // raw is everything the store has with this player in it, and list what of that can be used.
  let raw = [], list = [], busy = Promise.resolve(); const inTurn = (job) => { const next = busy.then(job); busy = next.catch(() => {}); return next; };
  const fetchAll = async () => { raw = await cloud.agreements(cloud.account().uid, world.agreements.read); list = raw.map((x) => readAgreement(world, x)).filter(Boolean); };
  // Makes one change, then fetches what is there now, whether it worked or not.
  const change = (job) => inTurn(async () => { await fetchAll(); let done; try { done = await job(); } catch (error) { if (!LATE.includes(error.kind)) throw error; done = late; } await fetchAll(); return done ?? {}; });
  const withOne = (ref, may, job) => change(async () => { const a = list.find((x) => x.ref === ref); if (!a) return late; const kind = may(a); if (kind) return { problem: { kind } }; await job(a); });
  return {
    look: () => inTurn(fetchAll), of: (me) => list.filter((a) => a.from === me || a.to === me),
    offer: (me, to, terms) => change(async () => {
      const at = now(), kind = offerProblem(world, list, me, to, terms, at, raw); if (kind) return { problem: { kind } };
      const place = freeSlot(world, raw, playerOf(me), at); await cloud.offerAgreement(place, { from: me, to, text: JSON.stringify(terms), until: untilFor(world, at), over: overOf(world, terms) });
    }),
    sign: (me, ref) => withOne(ref, (a) => (a.to === me ? signProblem(world, list, a, now()) : 'late'), (a) => cloud.changeAgreement(a, { state: 'signed' }, ['answered'])),
    decline: (me, ref) => withOne(ref, (a) => (a.to === me && standingOf(world, a, now()) === 'offered' ? null : 'late'), (a) => cloud.changeAgreement(a, { state: 'declined' }, ['answered'])),
    takeBack: (me, ref) => withOne(ref, (a) => (a.from === me && a.state === 'offered' ? null : 'late'), (a) => cloud.changeAgreement(a, { state: 'withdrawn' })),
    giveNotice: (me, ref) => withOne(ref, (a) => ([a.from, a.to].includes(me) && a.state === 'signed' && !a.notice && isOpen(world, a, now()) ? null : 'late'), (a) => cloud.changeAgreement(a, { by: me }, ['notice'])),
    // Airlines of the player's that have closed, by what they are called on their cards.
    leave: (ids) => inTurn(async () => { await leaveAll({ world, cloud, now, leaving: (x) => ids.includes(x) }); await fetchAll(); }),
  };
}

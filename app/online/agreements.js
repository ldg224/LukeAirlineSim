// Contracts with other real players, and aircraft that go from one to another, in the online store. What a record says and what may be done with it is worked out in sim/agreements.js and sim/aircraft-deals.js, and the store's own rules (config/firestore.rules) refuse anything else.
// Every change says which copy it was made from. If the other player did something first, it is refused, and the newest is fetched so the player sees what happened.
import { freeSlot, isOpen, offerProblem, overOf, playerOf, readAgreement, signProblem, standingOf, untilFor } from '../../sim/agreements.js';
import { readShare, shareOver, shareProblem, shareStanding } from '../../sim/codeshares.js';
import { answererOf, dealOver, dealProblem, dealStanding, isWaiting, readDeal, senderOf, asOffered } from '../../sim/aircraft-deals.js';

const LATE = ['changed', 'refused'], late = { problem: { kind: 'late' } };
// What closing an airline, or the whole account, does with one that is still open: takes the offer back, turns it down or gives notice. leaving says whether an airline is one that goes.
export async function leaveAll({ world, cloud, now, leaving }) {
  for (const raw of await cloud.agreements(cloud.account().uid, world.agreements.read)) {
    const d = readDeal(world, raw); if (d) { await leaveDeal(cloud, d, now(), leaving); continue; } const c = readShare(world, raw); if (c) { await leaveShare(world, cloud, c, now(), leaving); continue; } const a = readAgreement(world, raw), me = a && [a.from, a.to].find(leaving); if (!me || !isOpen(world, a, now())) continue;
    try { if (a.state === 'signed') { if (!a.notice) await cloud.changeAgreement(a, { by: me }, ['notice']); } else await (a.from === me ? cloud.changeAgreement(a, { state: 'withdrawn' }) : cloud.changeAgreement(a, { state: 'declined' }, ['answered'])); } catch (error) { if (!LATE.includes(error.kind)) throw error; }
  }
}

// The same for an aircraft: an offer is taken back or turned down, and one that is rented goes back early. One that is leased out stays where it is until its lease is over.
async function leaveDeal(cloud, d, at, leaving) {
  const me = [d.from, d.to].find(leaving), standing = dealStanding(d, at); if (!me) return;
  try { if (standing === 'offered') await (senderOf(d) === me ? cloud.changeAgreement(d, { state: 'withdrawn' }) : cloud.changeAgreement(d, { state: 'declined' }, ['answered'])); else if (standing === 'running' && d.to === me && d.notice === undefined) await cloud.changeAgreement(d, { by: me }, ['notice']); } catch (error) { if (!LATE.includes(error.kind)) throw error; }
}

// The same for a codeshare. One that runs goes on for its last days, unless the alliance ends it first.
async function leaveShare(world, cloud, c, at, leaving) {
  const me = [c.from, c.to].find(leaving), standing = shareStanding(world, c, at); if (!me) return;
  try { if (standing === 'offered') await (c.from === me ? cloud.changeAgreement(c, { state: 'withdrawn' }) : cloud.changeAgreement(c, { state: 'declined' }, ['answered'])); else if (c.state === 'signed' && c.notice === undefined) await cloud.changeAgreement(c, { by: me }, ['notice']); } catch (error) { if (!LATE.includes(error.kind)) throw error; }
}

// When the whole account goes: the same for every airline, and then the offers it sent that are over are removed.
export async function removeAll({ world, cloud, now, uid }) {
  const mine = (x) => playerOf(x) === uid; await leaveAll({ world, cloud, now, leaving: mine });
  for (const raw of await cloud.agreements(uid, world.agreements.read)) if (mine(raw.from) && ['withdrawn', 'declined'].includes(raw.state)) await cloud.dropAgreement(raw);
}

export function makeAgreements({ world, cloud, now }) {
  // raw is everything the store has with this player in it, and list what of that can be used.
  let raw = [], list = [], deals = null, shares = null, busy = Promise.resolve(); const inTurn = (job) => { const next = busy.then(job); busy = next.catch(() => {}); return next; };
  const fetchAll = async () => { raw = await cloud.agreements(cloud.account().uid, world.agreements.read); list = raw.map((x) => readAgreement(world, x)).filter(Boolean); deals = raw.map((x) => readDeal(world, x)).filter(Boolean); shares = raw.map((x) => readShare(world, x)).filter(Boolean); };
  // Makes one change, then fetches what is there now, whether it worked or not.
  const change = (job) => inTurn(async () => { await fetchAll(); let done; try { done = await job(); } catch (error) { if (!LATE.includes(error.kind)) throw error; done = late; } await fetchAll(); return done ?? {}; });
  const withOne = (ref, may, job) => change(async () => { const a = list.find((x) => x.ref === ref); if (!a) return late; const kind = may(a); if (kind) return { problem: { kind } }; await job(a); });
  const withShare = (ref, may, job) => change(async () => { const c = shares.find((x) => x.ref === ref); if (!c) return late; const kind = may(c); if (kind) return { problem: { kind } }; await job(c); });
  const withDeal = (ref, may, job) => change(async () => { const d = deals.find((x) => x.ref === ref); if (!d) return late; const kind = may(d); if (kind) return { problem: { kind } }; await job(d); });
  // An offer of an aircraft, or for one, from me to the other airline.
  const send = (me, to, terms) => change(async () => {
      const at = now(), kind = dealProblem(world, deals, me, to, terms, at); if (kind) return { problem: { kind } }; const place = freeSlot(world, raw, playerOf(me), at); if (!place) return { problem: { kind: 'most' } };
      const until = untilFor(world, at); await cloud.offerAgreement(place, { from: me, to, text: JSON.stringify(terms), until, over: dealOver(until, asOffered(terms)) }); await fetchAll();
      const same = deals.filter((d) => senderOf(d) === me && isWaiting(d, now()) && d.terms.aircraft.registration === terms.aircraft.registration).sort((a, b) => a.made - b.made || (a.ref < b.ref ? -1 : 1)), mine = same.find((d) => d.slot === place.slot);
      if (mine && same[0] !== mine) { await cloud.changeAgreement(mine, { state: 'withdrawn' }); return { problem: { kind: 'waiting' } }; }
    });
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
    // ---- Aircraft ----
    // null until the store has been asked once.
    dealsOf: (me) => deals && deals.filter((d) => d.from === me || d.to === me),
    // One aircraft offered twice at the same moment, from two devices, is offered once: the later one is taken back before anybody can have answered it.
    offerDeal: send,
    // The owner answers it, just as the other airline answers an offer.
    askDeal: send,
    takeDeal: (me, ref) => withDeal(ref, (d) => (answererOf(d) === me && isWaiting(d, now()) ? null : 'late'), (d) => cloud.changeAgreement(d, { state: 'signed' }, ['answered'])),
    declineDeal: (me, ref) => withDeal(ref, (d) => (answererOf(d) === me && isWaiting(d, now()) ? null : 'late'), (d) => cloud.changeAgreement(d, { state: 'declined' }, ['answered'])),
    takeBackDeal: (me, ref) => withDeal(ref, (d) => (senderOf(d) === me && d.state === 'offered' ? null : 'late'), (d) => cloud.changeAgreement(d, { state: 'withdrawn' })),
    endDeal: (me, ref) => withDeal(ref, (d) => (d.to === me && dealStanding(d, now()) === 'running' && d.notice === undefined ? null : 'late'), (d) => cloud.changeAgreement(d, { by: me }, ['notice'])),
    // ---- Codeshares ----
    // null until the store has been asked once. bound says whether an old one still counts, which the open airline knows from its alliance.
    sharesOf: (me) => shares && shares.filter((c) => c.from === me || c.to === me),
    offerShare: (me, to, terms, bound) => change(async () => {
      const at = now(), kind = shareProblem(world, shares, me, to, terms, at, bound); if (kind) return { problem: { kind } }; const place = freeSlot(world, raw, playerOf(me), at); if (!place) return { problem: { kind: 'most' } };
      const until = untilFor(world, at); await cloud.offerAgreement(place, { from: me, to, text: JSON.stringify(terms), until, over: shareOver(world, until) });
    }),
    takeShare: (me, ref, bound = () => true) => withShare(ref, (c) => (c.to !== me || shareStanding(world, c, now()) !== 'offered' ? 'late' : !c.terms.route ? 'oldShare' : ((kind) => (['sharing', 'sharingAll'].includes(kind) ? kind : null))(shareProblem(world, shares, me, c.from, c.terms, now(), bound))), (c) => cloud.changeAgreement(c, { state: 'signed' }, ['answered'])),
    declineShare: (me, ref) => withShare(ref, (c) => (c.to === me && shareStanding(world, c, now()) === 'offered' ? null : 'late'), (c) => cloud.changeAgreement(c, { state: 'declined' }, ['answered'])),
    takeBackShare: (me, ref) => withShare(ref, (c) => (c.from === me && c.state === 'offered' ? null : 'late'), (c) => cloud.changeAgreement(c, { state: 'withdrawn' })),
    endShare: (me, ref) => withShare(ref, (c) => ([c.from, c.to].includes(me) && c.state === 'signed' && c.notice === undefined ? null : 'late'), (c) => cloud.changeAgreement(c, { by: me }, ['notice'])),
    // Airlines of the player's that have closed, by what they are called on their cards.
    leave: (ids) => inTurn(async () => { await leaveAll({ world, cloud, now, leaving: (x) => ids.includes(x) }); await fetchAll(); }),
  };
}

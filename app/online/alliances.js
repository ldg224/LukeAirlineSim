// Alliances of real players, in the online store. What the records say and what may be done is worked out in sim/alliances.js, and the store's own rules (config/firestore.rules) refuse anything else.
// Changes that belong together are sent as one, and each says which copy it was made from. If somebody did something first it is refused, and the newest is fetched so the player sees what happened.
import { acceptProblem, admitProblem, askProblem, askedOf, bookFor, codeKey, groupOf, inviteProblem, isBanner, isOffered, lookProblem, looksOf, lookText, nameKey, nextLeader, NOBODY, readGroup, readInvite, readMember } from '../../sim/alliances.js';
import { playerOf } from '../../sim/agreements.js';
import { DAY } from '../../sim/clock.js';
import { isLogo } from '../../sim/systems/company.js';

const LATE = ['changed', 'refused'], late = { problem: { kind: 'late' } };

export function makeAlliances({ world, cloud, now }) {
  // Everything the store has, by its name there. The records of alliances and members are only ever changed, so only what is new has to be fetched. Ones of an account that has gone are removed, so now and then everything is. Invitations are the ones to this player's airlines and from the alliances they lead.
  const raw = { alliances: new Map(), members: new Map(), invites: new Map() }, since = {}; let all = 0, book = NOBODY, mine = [], leaving = new Set(), busy = Promise.resolve();
  const uid = () => cloud.account().uid, inTurn = (job) => { const next = busy.then(job); busy = next.catch(() => {}); return next; }, inviteId = (group, to) => `${group}_${to}`;
  const work = () => { book = { groups: [...raw.alliances.values()].map((x) => readGroup(world, x)).filter(Boolean), members: [...raw.members.values()].map(readMember).filter(Boolean), invites: [...raw.invites.values()].map(readInvite).filter(Boolean) }; };
  async function fetchAll() {
    if (now() - all > world.players.sending.everyoneMs) { all = now(); for (const kind of ['alliances', 'members']) { raw[kind].clear(); delete since[kind]; } }
    await Promise.all(['alliances', 'members'].map(async (kind) => { for (const x of await cloud.allyNews(kind, since[kind], world.allianceRules.read)) { raw[kind].set(x.id, x); since[kind] = x.stamp; } })); work();
    const airlines = new Set([...mine, ...book.members.map((m) => m.airline).filter((x) => playerOf(x) === uid())]), led = book.groups.filter((g) => g.state === 'open' && playerOf(g.leader) === uid());
    const lists = await Promise.all([...[...airlines].map((x) => cloud.allyInvites('to', x, world.allianceRules.read)), ...led.map((g) => cloud.allyInvites('alliance', g.id, world.allianceRules.read))]); raw.invites = new Map(lists.flat().map((x) => [x.id, x])); work();
  }
  const change = (job) => inTurn(async () => { await fetchAll(); let done; try { done = await job(); } catch (error) { if (!LATE.includes(error.kind)) throw error; done = late; } await fetchAll(); return done ?? {}; });
  // One change to a record: what is set, which times are the store's own, and the copy it is made from. None is a new one.
  const put = (kind, id, set, stamps = []) => ({ kind, id, set, stamps, version: raw[kind]?.get(id)?.version ?? null }), member = (id, alliance, state, stamps, more = {}) => ({ ...put('members', id, { alliance, state, ...more }, stamps), whole: true });
  const key = (id, alliance) => ({ kind: 'allynames', id, set: { alliance }, stamps: [], version: null }), noKey = (id) => ({ kind: 'allynames', id, drop: true });
  const left = (id, more = {}) => ({ kind: 'members', id, set: { state: 'left', ...more }, stamps: ['left'], version: raw.members.get(id).version }), led = (me) => { const g = groupOf(world, book, me); return g?.leader === me ? g : null; };
  // An alliance that closes takes its pictures with it, so nobody has to fetch them again.
  const noArt = (id) => Object.fromEntries(['logo', 'banner'].filter((what) => raw.alliances.get(id)?.[what]).map((what) => [what, '']));
  // Everything one airline has to say when it goes: a leader hands over, or closes the alliance when nobody else is in it.
  async function goes(me) {
    const m = book.members.find((x) => x.airline === me), group = m && book.groups.find((g) => g.id === m.group); if (m?.state === 'asked') { await cloud.allyChange([put('members', me, { state: 'none' })]); return; } if (m?.state !== 'member') return;
    if (group?.leader !== me || group.state !== 'open') { await cloud.allyChange([left(me)]); return; } const next = nextLeader(book, group.id, me);
    await cloud.allyChange(next ? [put('alliances', group.id, { leader: next }), left(me)] : [put('alliances', group.id, { state: 'closed', ...noArt(group.id) }), left(me), noKey(nameKey(group.name)), noKey(codeKey(group.code))]);
  }
  // Airlines that have closed. One that couldn't be told is tried again the next time.
  async function sendOff() { for (const id of [...leaving]) { await goes(id); leaving.delete(id); } }
  const ruled = (me, kind, job) => { if (!mine.includes(me)) mine = [...mine, me]; return change(async () => { if (kind()) return { problem: { kind: kind() } }; await job(); }); };
  return {
    // airlines are the player's own, by what they are called on their cards.
    look: (airlines = mine) => inTurn(async () => { mine = airlines; await fetchAll(); if (leaving.size) { await sendOff(); await fetchAll(); } }), of: (me) => bookFor(book, me), 
    // Its pictures, or null for one it doesn't have, and a word that is another one whenever any of them may have changed.
    artOf: (id) => { const { logo, banner } = raw.alliances.get(id) ?? {}; return { logo: isLogo(world, logo) && logo ? logo : null, banner: isBanner(world, banner) ? banner : null }; }, artNow: () => [...raw.alliances.values()].map((x) => `${x.id} ${x.version}`).join(),
    found: (me, look, { logo, banner } = {}) => ruled(me, () => (groupOf(world, book, me) ? 'have' : lookProblem(world, look, book.groups)), async () => {
      const x = looksOf(world, look), id = `${uid()}-${Math.round(now())}`; await cloud.allyChange([put('alliances', id, { name: x.name, code: x.code, leader: me, look: lookText(x), open: true, state: 'open', ...(logo && { logo }), ...(banner && { banner }) }, ['made']), key(nameKey(x.name), id), key(codeKey(x.code), id), member(me, id, 'member', ['since'])]);
    }),
    // What isn't given stays as it is.
    rename: (me, change) => ruled(me, () => (led(me) ? lookProblem(world, { ...led(me), ...change }, book.groups, led(me).id) : 'late'), async () => {
      const was = led(me), x = looksOf(world, { ...was, ...change }), swap = [[nameKey(was.name), nameKey(x.name)], [codeKey(was.code), codeKey(x.code)]].filter(([a, b]) => a !== b); await cloud.allyChange([put('alliances', was.id, { name: x.name, code: x.code, look: lookText(x) }), ...swap.flatMap(([a, b]) => [key(b, was.id), noKey(a)])]);
    }),
    // What is asked of members. Only members who are still there stay marked as meeting something.
    setNeeds: (me, needs) => ruled(me, () => (led(me) ? lookProblem(world, { ...led(me), needs }, book.groups, led(me).id) : 'late'), () => { const g = led(me), there = new Set(book.members.filter((m) => m.group === g.id && m.state === 'member').map((m) => m.airline)), kept = looksOf(world, { ...g, needs: needs.map((x) => (x.own ? { ...x, met: x.met.filter((id) => there.has(id)) } : x)) }); return cloud.allyChange([put('alliances', g.id, { look: lookText(kept) })]); }),
    // Changes only what is given: a logo, a banner or both. Empty takes it away.
    setArt: (me, { logo, banner }) => ruled(me, () => (led(me) ? null : 'late'), () => cloud.allyChange([put('alliances', led(me).id, { ...(logo !== undefined && { logo }), ...(banner !== undefined && { banner }) })])),
    setOpen: (me, open) => ruled(me, () => (led(me) ? null : 'late'), () => cloud.allyChange([put('alliances', led(me).id, { open })])),
    ask: (me, id) => ruled(me, () => askProblem(world, book, me, id, now()), () => cloud.allyChange([member(me, id, 'asked', [])])), takeBack: (me) => ruled(me, () => (book.members.some((m) => m.airline === me && m.state === 'asked') ? null : 'late'), () => cloud.allyChange([put('members', me, { state: 'none' })])),
    invite: (me, to) => ruled(me, () => inviteProblem(world, book, me, to, now()), () => cloud.allyChange([{ ...put('invites', inviteId(led(me).id, to), { alliance: led(me).id, to, state: 'open', until: { time: now() + world.allianceRules.answerDays * DAY } }), whole: true }])),
    uninvite: (me, to) => ruled(me, () => (book.invites.some((i) => i.group === led(me)?.id && i.to === to && isOffered(i, now())) ? null : 'late'), () => cloud.allyChange([put('invites', inviteId(led(me).id, to), { state: 'withdrawn' })])),
    accept: (me, id) => ruled(me, () => acceptProblem(world, book, me, id, now()), () => cloud.allyChange([put('invites', inviteId(id, me), { state: 'accepted' }), member(me, id, 'member', ['since'])])),
    decline: (me, id) => ruled(me, () => (book.invites.some((i) => i.group === id && i.to === me && isOffered(i, now())) ? null : 'late'), () => cloud.allyChange([put('invites', inviteId(id, me), { state: 'declined' })])),
    admit: (me, airline) => ruled(me, () => admitProblem(world, book, me, airline, now()), () => cloud.allyChange([put('members', airline, { state: 'member' }, ['since'])])), refuse: (me, airline) => ruled(me, () => (led(me) && askedOf(book, led(me).id).some((m) => m.airline === airline) ? null : 'late'), () => cloud.allyChange([put('members', airline, { state: 'refused' })])),
    remove: (me, airline) => ruled(me, () => (led(me) && airline !== me && book.members.some((m) => m.airline === airline && m.state === 'member' && m.group === led(me).id) ? null : 'late'), () => cloud.allyChange([left(airline, { by: me })])),
    pass: (me, airline) => ruled(me, () => (led(me) && groupOf(world, book, airline)?.id === led(me).id ? null : 'late'), () => cloud.allyChange([put('alliances', led(me).id, { leader: airline })])),
    leave: (me) => ruled(me, () => (groupOf(world, book, me) ? null : 'late'), () => goes(me)),
    // Airlines of the player's that have closed.
    gone: (ids) => inTurn(async () => { for (const id of ids) leaving.add(id); await fetchAll(); try { await sendOff(); } catch (error) { if (!LATE.includes(error.kind)) throw error; await fetchAll(); await sendOff(); } await fetchAll(); }),
    // The whole account goes: every airline leaves, and then what is written down for them is removed.
    removeAll: () => inTurn(async () => { await fetchAll(); for (const m of book.members.filter((x) => playerOf(x.airline) === uid())) { await goes(m.airline); await fetchAll(); } const own = [...raw.members.keys()].filter((id) => playerOf(id) === uid()), asked = [...raw.invites.values()].filter((i) => playerOf(i.to) === uid()); if (own.length + asked.length) await cloud.allyChange([...own.map((id) => ({ kind: 'members', id, drop: true })), ...asked.map(({ id }) => ({ kind: 'invites', id, drop: true }))]); }),
  };
}

// The alliances real players have made, as this airline last heard of them, what being in one costs, and the messages about it. The records themselves are online (app/online/alliances.js). What this can plug into is listed at the top of sim/systems.js.
// The people and freight it brings in come through sim/partnerships.js.
import { isAirline } from '../agreements.js';
import { airlineOf } from '../airlines.js';
import { NOBODY, MEMBER, INVITE, duesFor, friendsAt, groupCalled, hasAlliances, isOffered } from '../alliances.js';
import { isWeekDay } from '../partnerships.js';

const real = Number.isFinite, listOf = (test) => (list) => Array.isArray(list) && list.every(test), text = (x) => typeof x === 'string', maybe = (x, test) => x === undefined || test(x);
// How a save looked when computer airlines decided who could join. An older copy of the game, still open on another device, looks for these before it opens an airline.
const BEFORE = { joined: null, own: null, since: 0, asks: [], refused: [] };
const TESTS = {
  me: (x) => x === null || isAirline(x), groups: listOf((g) => isAirline(g.id) && isAirline(g.leader) && [g.name, g.code, g.motto, g.about, g.colour, g.state].every(text) && real(g.made) && maybe(g.needs, Array.isArray)), members: listOf((m) => isAirline(m.airline) && isAirline(m.group) && MEMBER.includes(m.state) && real(m.at) && [m.since, m.left].every((x) => maybe(x, real))),
  invites: listOf((i) => isAirline(i.group) && isAirline(i.to) && INVITE.includes(i.state) && real(i.until)), friends: listOf(text), paid: listOf(text), began: (x) => x === null || (text(x.group) && Number.isInteger(x.day)), log: listOf((x) => real(x.at) && text(x.kind) && text(x.ally) && (x.airline === null || text(x.airline))),
};
export const alliance = {
  data: ['alliance-rules'],
  // me is what this airline is called on its card. groups, members and invites are what is online (sim/alliances.js). friends are who it shares passengers with today, and began the day it started to: { group, day }. paid is each time it joined, so that it pays once. log is what News tells: { at, kind, ally, airline }.
  fill: (world, save, mine) => ({ ...BEFORE, me: mine?.me ?? null, ...Object.fromEntries(Object.keys(NOBODY).map((key) => [key, mine?.[key] ?? []])), friends: mine?.friends ?? [], began: mine?.began ?? null, paid: mine?.paid ?? [], log: mine?.paid ? mine.log : [] }),
  usable: (world, mine) => Object.entries(TESTS).every(([key, test]) => maybe(mine[key], test)),
  // Who is a member counts from midnight, so that a game that was closed comes to the same as one that was open.
  daily(world, save, at, out) {
    const mine = save.alliance; if (!mine || !hasAlliances(world)) return; const now = friendsAt(world, mine, at).filter((id) => airlineOf(world, id) && !airlineOf(world, id).gone), me = mine.members.find((m) => m.airline === mine.me), on = Boolean(me) && ['member', 'left'].includes(me.state) && me.since <= at && !(me.left <= at);
    if (!on) mine.began = null; else if (mine.began?.group !== me.group) mine.began = { group: me.group, day: out.day };
    if (now.join() !== mine.friends.join()) { mine.friends = now; out.resell(); }
  },
  bills: (world, save, at, day) => (hasAlliances(world) && save.alliance?.began && isWeekDay(save.alliance.began.day, day) ? [{ bill: 'alliance', amount: duesFor(world, save, save.alliance.friends.length) }] : []),
  tells: Object.fromEntries(Object.entries({
    invite: [({ ally }) => `${ally} Invites You`, ({ ally }) => `You can join ${ally}. Say yes or no in Alliance Overview.`, 'alliance'],
    joined: [({ ally }) => `Welcome to ${ally}`, () => 'From midnight its members sell your flights with theirs, and you share lounges.', 'alliance'],
    refused: [({ ally }) => `${ally} Said No`, () => 'You can ask again later, or ask another alliance.', 'alliance'],
    removed: [({ ally }) => `You Are Out of ${ally}`, () => 'Its leader has taken you out. You are free to join another.', 'alliance'],
    needs: [({ ally }) => `${ally} Changed Its Requirements`, () => 'See what is asked of members, and what you meet, in Alliance Members.', 'alliance-members'],
    leader: [({ ally }) => `You Now Lead ${ally}`, () => 'You decide who joins, and how it looks.', 'alliance-members'],
    request: [({ name }) => `${name} Wants to Join`, ({ ally }) => `It has asked to join ${ally}. Say yes or no in Alliance Members.`, 'alliance-members'],
    declined: [({ name }) => `${name} Said No`, ({ ally }) => `It doesn’t want to join ${ally} now.`, 'alliance-members'],
    member: [({ name }) => `${name} Joined ${'Your Alliance'}`, () => 'From midnight its passengers can connect to your flights.', 'alliance-members'],
    gone: [({ name }) => `${name} Left Your Alliance`, ({ ally }) => `It is no longer a member of ${ally}.`, 'alliance-members'],
  }).map(([kind, [title, words, page]]) => [kind, (world, save, note) => { const said = { ally: note.ally, name: airlineOf(world, note.airline)?.name ?? note.name ?? 'Another Airline' }; return { title: title(said), text: words(said), page }; }])),
};

// Puts what was found online in place of what the airline had heard, takes the price of joining or starting, and sends a message for everything somebody else did.
export function learn(world, mine, out, found, me) {
  const was = { groups: mine.groups, members: mine.members, invites: mine.invites }, called = (id) => [...found.groups, ...was.groups].find((g) => g.id === id)?.name ?? 'The Alliance', of = (book, airline) => book.members.find((m) => m.airline === airline), before = of(was, me), now = of(found, me);
  const say = (kind, group, airline = null) => out.tell(kind, { ally: called(group), airline, ...(airline && airlineOf(world, airline) && { name: airlineOf(world, airline).name }) }), write = (kind, group, at, airline = null) => { mine.log = [...mine.log, { at, kind, ally: called(group), airline }]; };
  const isIn = (m) => m?.state === 'member', same = isIn(before) && isIn(now) && before.group === now.group && before.since === now.since, group = isIn(now) ? groupCalled(found, now.group) : null;
  if (isIn(now)) {
    const key = `${now.group} ${now.since}`, started = found.groups.some((g) => g.id === now.group && g.made === now.since); if (!mine.paid.includes(key)) { const { founding, joining } = world.allianceRules; out.pay('alliance', started ? founding : joining); mine.paid = [...mine.paid, key]; write(started ? 'allyStarted' : 'allyJoined', now.group, now.since); }
    if (before?.state === 'asked') say('joined', now.group);
  }
  if (isIn(before) && !same) { const closed = !found.groups.some((g) => g.id === before.group && g.state === 'open'); write(closed ? 'allyClosed' : 'allyLeft', before.group, now?.left ?? out.at); if (now?.state === 'left' && now.removed) say('removed', before.group); }
  if (before?.state === 'asked' && now?.state === 'refused') say('refused', now.group);
  if (same && group) {
    for (const m of found.members) { if (m.airline === me || m.group !== group.id) continue; const then = was.members.find((x) => x.airline === m.airline && x.group === m.group); if (isIn(m) && !isIn(then)) { say('member', group.id, m.airline); write('allyMember', group.id, m.since, m.airline); } }
    for (const m of was.members) if (m.airline !== me && m.group === group.id && isIn(m)) { const next = of(found, m.airline); if (!isIn(next) || next.group !== group.id) say('gone', group.id, m.airline); }
    const asked = (g) => JSON.stringify((g?.needs ?? []).map(({ met: _, ...x }) => x)); if (group.leader !== me && asked(group) !== asked(was.groups.find((g) => g.id === group.id))) say('needs', group.id);
    if (group.leader === me && was.groups.find((g) => g.id === group.id)?.leader !== me) say('leader', group.id);
  }
  if (group?.leader === me) {
    for (const m of found.members) if (m.group === group.id && m.state === 'asked' && !was.members.some((x) => x.airline === m.airline && x.group === m.group && x.state === 'asked' && x.at === m.at)) say('request', group.id, m.airline);
    for (const i of found.invites) if (i.group === group.id && i.state === 'declined' && was.invites.some((x) => x.group === i.group && x.to === i.to && x.state === 'open')) say('declined', group.id, i.to);
  }
  for (const i of found.invites) if (i.to === me && isOffered(i, out.at) && groupCalled(found, i.group) && !was.invites.some((x) => x.group === i.group && x.to === me && x.until === i.until)) say('invite', i.group);
  Object.assign(mine, structuredClone({ groups: found.groups, members: found.members, invites: found.invites }), { me });
}

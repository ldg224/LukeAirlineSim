// Alliances between real players. Every game reads the same records from the online store (app/online/alliances.js) and works everything else out from them here, so everybody has the same list of members.
// A group is { id, name, code, leader, motto, colour, about, needs, open, state, made }. A member is { airline, group, state, at, since, left }: one for each airline, so none can be in two. state is asked, member, refused, none (it took its question back) or left, and removed says that its leader took it out.
// An invite is { group, to, state, until }: open, accepted, declined or withdrawn. Airlines are called what they are on their cards (idFor in sim/players.js).
import { DAY, localAt } from './clock.js';
import { isAirline, playerOf } from './agreements.js';
import { bare } from './airline.js';
import { airlineOf, networkOf } from './airlines.js';
import { airportOf, routeId } from './demand.js';
import { plain } from './players.js';
import { alliedOn, isColour } from './systems/brand.js';
import { airlineWeek, playerWeek } from './world.js';

const add = (list, value) => list.reduce((sum, x) => sum + value(x), 0), real = Number.isFinite, order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
export const MEMBER = ['asked', 'member', 'refused', 'none', 'left'], INVITE = ['open', 'accepted', 'declined', 'withdrawn'];
export const NOBODY = { groups: [], members: [], invites: [] };
export const hasAlliances = (world) => Boolean(world.agreements?.on);

// ---- Reading the records ----
// Letters and numbers only, in capitals. One is made from the name when none is given: the first letter of each word, or the start of a single word.
export function codeFor({ allianceRules: { codeLength: [least, most] } }, name, code = '') { const clean = (x) => x.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, most), given = clean(code), first = clean(name.split(/\s+/).map((w) => w.replace(/[^a-z0-9]/gi, '').slice(0, 1)).join('')); return given || (first.length >= least ? first : clean(name)); }
// What is written down so that no other alliance has the same name or code.
export const nameKey = (name) => `name-${bare(name)}`, codeKey = (code) => `code-${code}`;
// Words and colours as this game may use them, whoever wrote them.
export function looksOf(world, { name, code = '', motto = '', about = '', colour, needs }) {
  const r = world.allianceRules, called = plain(name ?? '', r.nameLength); return { name: called, code: codeFor(world, called, String(code)), motto: plain(motto, r.mottoLength), about: plain(about, r.aboutLength), colour: isColour(colour) ? colour : r.colours[0], needs: needsOf(world, needs) };
}
// What its leader asks of members. { own, met } is in the leader's own words, and met are the members the leader has said meet it. { check, least } is one the game works out, by its id in data/alliance-rules.json, each at most once.
export function needsOf({ allianceRules: { needs: rules } }, list) {
  const all = Array.isArray(list) ? list : [], own = all.filter((x) => typeof x?.own === 'string').map((x) => ({ own: plain(x.own, rules.length), met: [...new Set(Array.isArray(x.met) ? x.met.filter(isAirline) : [])] })).filter((x, i, a) => x.own && a.findIndex((y) => y.own === x.own) === i).slice(0, rules.own);
  return [...own, ...rules.checks.flatMap(({ id, least, most }) => { const x = all.find((y) => y?.check === id && Number.isInteger(y.least) && y.least >= least && y.least <= most); return x ? [{ check: id, least: x.least }] : []; })];
}
// How the words, colour and requirements are kept in the store.
export const lookText = ({ motto, about, colour, needs = [] }) => JSON.stringify({ motto, about, colour, ...(needs.length && { needs }) });
// Every requirement of an alliance for one airline: { ...need, has, met }. has is its figure now, or null where nobody can tell yet, and met is null then too.
export function needsFor(world, save, group, airline, now) {
  const me = airline === save.alliance.me, week = me ? playerWeek(world, save, now) : airlineWeek(world, save, airline, localAt(now, airportOf(world, save.airline.home).zone).day), worn = me ? alliedOn(save) : airlineOf(world, airline)?.allied, figures = { ...week, livery: worn?.group === group.id ? worn.aircraft : 0 };
  return (group.needs ?? []).map((x) => { if (x.own) return { ...x, met: x.met.includes(airline) }; const { of, times } = world.allianceRules.needs.checks.find((c) => c.id === x.check), n = figures[of] ?? null, has = n === null ? null : Math.floor(n * times + 1 / 1000); return { ...x, has, met: has === null ? null : has >= x.least }; });
}
// What is wrong with a name and code, or null. groups are the ones there are, and id the alliance that is being changed.
export function lookProblem(world, look, groups, id = null) {
  const x = looksOf(world, look), others = groups.filter((g) => g.state === 'open' && g.id !== id); if (!bare(x.name)) return 'name'; if (x.code.length < world.allianceRules.codeLength[0]) return 'code'; if (lookText(x).length > world.allianceRules.lookMost) return 'long';
  return others.some((g) => bare(g.name) === bare(x.name)) ? 'nameTaken' : others.some((g) => g.code === x.code) ? 'codeTaken' : null;
}
export function readGroup(world, raw) {
  try { const look = JSON.parse(raw.look), x = looksOf(world, { ...look, name: raw.name, code: raw.code }); return isAirline(raw.id) && isAirline(raw.leader) && ['open', 'closed'].includes(raw.state) && real(raw.made) && bare(x.name) && x.code ? { id: raw.id, ...x, leader: raw.leader, open: raw.open === true, state: raw.state, made: raw.made } : null; } catch { return null; }
}
export const readMember = ({ id, alliance, state, at, since, left, by }) => (isAirline(id) && isAirline(alliance) && MEMBER.includes(state) && real(at) && (state !== 'member' || real(since)) && (state !== 'left' || (real(since) && real(left))) ? { airline: id, group: alliance, state, at, ...(real(since) && { since }), ...(real(left) && { left }), ...(state === 'left' && isAirline(by) && by !== id && { removed: true }) } : null);
export const readInvite = ({ alliance, to, state, until }) => (isAirline(alliance) && isAirline(to) && INVITE.includes(state) && real(until) ? { group: alliance, to, state, until } : null);

// Whether this is a banner the game made: a picture and never an address. Some browsers can only write a JPG.
export const isBanner = ({ allianceRules: { banner } }, x) => typeof x === 'string' && x.length <= banner.most && /^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(x);

// ---- Who is in what ----
export const groupCalled = (book, id) => book.groups.find((g) => g.id === id && g.state === 'open') ?? null;
// The members of an alliance, the leader first and then who has been in longest. A player has one airline in it at most, and any past the most there can be don't count.
export function membersOf(world, book, id) {
  const group = book.groups.find((g) => g.id === id); if (!group) return []; const players = new Set(), first = (m) => (m.airline === group.leader ? 0 : 1);
  return book.members.filter((m) => m.group === id && m.state === 'member').sort((a, b) => first(a) - first(b) || a.since - b.since || order(a.airline, b.airline)).filter((m) => !players.has(playerOf(m.airline)) && players.add(playerOf(m.airline))).slice(0, world.allianceRules.mostMembers);
}
export function groupOf(world, book, airline) { const m = book.members.find((x) => x.airline === airline && x.state === 'member'), group = m && groupCalled(book, m.group); return group && membersOf(world, book, group.id).some((x) => x.airline === airline) ? group : null; }
export const askedOf = (book, id) => book.members.filter((m) => m.group === id && m.state === 'asked').sort((a, b) => a.at - b.at || order(a.airline, b.airline));
export const isOffered = (i, now) => i.state === 'open' && now < i.until;
// Whether one more could still join: everyone who has been invited has a place kept.
export const hasRoom = (world, book, id, now) => membersOf(world, book, id).length + book.invites.filter((i) => i.group === id && isOffered(i, now)).length < world.allianceRules.mostMembers;
// Who leads when the leader goes: the one who has been in longest, or null when there is nobody else.
export const nextLeader = (book, id, going) => book.members.filter((m) => m.group === id && m.state === 'member' && m.airline !== going).sort((a, b) => a.since - b.since || order(a.airline, b.airline))[0]?.airline ?? null;

// ---- What may be done. Each gives why not, or null ----
export function askProblem(world, book, me, id, now) {
  const mine = book.members.find((m) => m.airline === me), group = groupCalled(book, id); if (!group) return 'late'; if (mine?.state === 'member' && groupCalled(book, mine.group)) return 'have'; if (mine?.state === 'asked' && groupCalled(book, mine.group)) return 'waiting'; if (!group.open) return 'shut';
  if (mine?.state === 'refused' && mine.group === id && now < mine.at + world.allianceRules.askAgainDays * DAY) return 'refused'; return membersOf(world, book, id).some((m) => playerOf(m.airline) === playerOf(me)) ? 'self' : hasRoom(world, book, id, now) ? null : 'full';
}
export function inviteProblem(world, book, me, to, now) {
  const group = groupOf(world, book, me); if (group?.leader !== me) return 'late'; if (playerOf(to) === playerOf(me)) return 'self'; if (groupOf(world, book, to)) return 'theyHave'; if (book.invites.some((i) => i.group === group.id && i.to === to && isOffered(i, now))) return 'invited'; if (askedOf(book, group.id).some((m) => m.airline === to)) return 'asked';
  return hasRoom(world, book, group.id, now) ? null : 'full';
}
export function acceptProblem(world, book, me, id, now) {
  if (groupOf(world, book, me)) return 'have'; if (!groupCalled(book, id) || !book.invites.some((i) => i.group === id && i.to === me && isOffered(i, now))) return 'late'; return membersOf(world, book, id).some((m) => playerOf(m.airline) === playerOf(me)) ? 'self' : null;
}
// A place is kept for everyone invited, so only members and invitations are counted.
export function admitProblem(world, book, me, airline, now) { const group = groupOf(world, book, me); if (group?.leader !== me || !askedOf(book, group.id).some((m) => m.airline === airline)) return 'late'; return hasRoom(world, book, group.id, now) ? null : 'full'; }

// ---- What an airline keeps of it ----
// Only what matters to it: every alliance there is and who is in it, and everything about its own.
export function bookFor(book, me) {
  const mine = book.members.find((m) => m.airline === me), its = (id) => id === mine?.group, open = new Set(book.groups.filter((g) => g.state === 'open' || its(g.id)).map((g) => g.id));
  return { groups: book.groups.filter((g) => open.has(g.id)).sort((a, b) => order(a.id, b.id)), members: book.members.filter((m) => m.airline === me || (open.has(m.group) && (m.state === 'member' || its(m.group)))).sort((a, b) => order(a.airline, b.airline)), invites: book.invites.filter((i) => i.to === me || its(i.group)).sort((a, b) => order(a.group + a.to, b.group + b.to)) };
}
// The player's alliance: { id, name, code, motto, colour, about, open, members, own, since } or null. members leaves out the player, and own says whether the player leads it.
export function playerAlliance(world, save) {
  const book = save.alliance, me = book?.me, group = me && hasAlliances(world) ? groupOf(world, book, me) : null; if (!group) return null;
  return { ...group, members: membersOf(world, book, group.id).map((m) => m.airline).filter((x) => x !== me && airlineOf(world, x) && !airlineOf(world, x).gone), own: group.leader === me, since: book.members.find((m) => m.airline === me).since };
}
// Who the airline shares passengers and lounges with at one moment: whoever is in the same alliance then, when it is too. Someone who left later still counts for the days before.
export function friendsAt(world, book, at) {
  const there = (m) => Boolean(m) && ['member', 'left'].includes(m.state) && m.since <= at && !(m.left <= at), mine = book.members.find((m) => m.airline === book.me); if (!there(mine)) return []; const counted = new Set(membersOf(world, book, mine.group).map((m) => m.airline)); if (mine.state === 'member' && !counted.has(mine.airline)) return [];
  return book.members.filter((m) => m !== mine && m.group === mine.group && there(m) && (m.state === 'left' || counted.has(m.airline))).map((m) => m.airline);
}
export const duesFor = ({ allianceRules: { dues } }, save, members) => dues.base + members * dues.perMember + save.fleet.length * dues.perAircraft;

// { group, members, aircraft, flights, passengers, routes, airports, lands }: a week, both ways. A route two members fly counts once. The player's own airline is counted by its own week.
export function allianceWeek(world, save, group, now) {
  const { day } = localAt(now, airportOf(world, save.airline.home).zone), ids = membersOf(world, save.alliance, group.id).map((m) => m.airline).filter((id) => id === save.alliance.me || (airlineOf(world, id) && !airlineOf(world, id).gone)), members = ids.map((id) => (id === save.alliance.me ? playerWeek(world, save, now) : airlineWeek(world, save, id, day))).sort((a, b) => b.passengers - a.passengers), routes = new Map(), count = (id, n) => routes.set(id, (routes.get(id) ?? 0) + n);
  for (const id of ids) if (id === save.alliance.me) { for (const t of save.timetables) for (const x of t.legs) if (x.days.length) count(routeId(x.from, x.to), x.days.length); } else for (const r of networkOf(world, save, id, day)) count(r.route, 2 * r.flights);
  const airports = [...new Set([...routes.keys()].flatMap((r) => r.split('-')))];
  return { group, members, aircraft: add(members, (x) => x.aircraft), flights: add(members, (x) => x.flights), passengers: add(members, (x) => x.passengers ?? 0), routes, airports, lands: new Set(airports.map((c) => airportOf(world, c).country)).size };
}

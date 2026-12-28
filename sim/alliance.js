// The player's own place in an alliance: joining one of the others, or starting one.
import { allies, fleetSize, flightsAt } from './partnerships.js';
import { chance } from './chance.js';
import { wholeImage } from './marketing.js';
import { airlineOf, networkOf } from './airlines.js';
import { openRoutes } from './open-routes.js';
import { allianceOf } from './alliances.js';

const add = (list, value) => list.reduce((sum, x) => sum + value(x), 0), limit = (v, least, most) => Math.max(least, Math.min(most, v));
// { id, name, motto, colour, members, own } or null. One the player started also has a code and about. members leaves out the player.
export function playerAlliance(world, save) {
  const a = save.alliance; if (a?.own) return { id: null, ...a.own, own: true }; const joined = a?.joined && world.alliances.alliances.find((x) => x.id === a.joined); return joined ? { ...joined, own: false } : null;
}
export const duesFor = ({ allianceRules: { dues } }, save, members) => dues.base + members * dues.perMember + save.fleet.length * dues.perAircraft;
// What an alliance looks for before it will consider the player: [{ name, need, have, ok }].
export const needsOf = (world, save) => { const { needs } = world.allianceRules, have = { aircraft: save.fleet.length, routes: openRoutes(save).length, image: Math.round(wholeImage(world, save)) }; return Object.entries(needs).map(([id, need]) => ({ id, need, have: have[id], ok: have[id] >= need })); };
const airports = (world, save, ids, day) => new Set(ids.flatMap((id) => networkOf(world, save, id, day).flatMap((r) => r.route.split('-'))));
// The chance out of 100 that an alliance takes the player, and why.
export function joinChance(world, save, alliance, day) {
  const { points } = world.allianceRules, theirs = airports(world, save, alliance.members, day), fresh = new Set(save.routes.flatMap((r) => r.ends).filter((x) => !theirs.has(x))).size;
  const parts = [{ name: 'A Fair Hearing', points: points.start }, { name: 'Your Fleet', points: Math.min(points.aircraftMost, save.fleet.length * points.aircraft) }, { name: 'Your Image', points: Math.round((wholeImage(world, save) - world.marketing.usual) * points.image) }, { name: 'Places They Lack', points: Math.min(points.newPlaceMost, fresh * points.newPlace) }].filter((p) => p.points); return { percent: Math.round(limit(add(parts, (p) => p.points), world.partnerships.leastChance, world.partnerships.mostChance)), parts };
}
export function inviteChance(world, save, airline) {
  const parts = [{ name: 'How Keen They Are', points: airlineOf(world, airline).keen }, { name: 'New Alliance', points: -world.allianceRules.invitePoints }, { name: 'Your Image', points: Math.round((wholeImage(world, save) - world.marketing.usual) * world.allianceRules.points.image) }, { name: 'Members So Far', points: Math.min(world.allianceRules.points.newPlaceMost, allies(world, save).length * world.allianceRules.points.aircraft) }].filter((p) => p.points); return { percent: Math.round(limit(add(parts, (p) => p.points), world.partnerships.leastChance, world.partnerships.mostChance)), parts };
}
// Whether alliances are in the game yet: not while their folder in data/menu.json is hidden. Until then nothing about them is shown, and one a player is already in stands still and costs nothing.
export const hasAlliances = (world) => world.menu.some((x) => x.folder === 'alliance');
// Airlines in no alliance, the player's included.
export const freeAirlines = (world, save) => { const mine = allies(world, save), { living } = save; return world.airlines.airlines.filter((a) => (!living || living.airlines[a.id]) && !allianceOf(world, a.id) && !mine.includes(a.id)); };
// Letters and numbers only, in capitals. One is made from the name when none is given: the first letter of each word, or the start of a single word.
export function codeFor({ allianceRules: { codeLength: [least, most] } }, name, code = '') { const clean = (x) => x.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, most), given = clean(code), first = clean(name.split(/\s+/).map((w) => w.replace(/[^a-z0-9]/gi, '').slice(0, 1)).join('')); return given || (first.length >= least ? first : clean(name)); }
// Whether another airline could still join: the player, the members and everyone invited all count.
export const hasRoom = ({ allianceRules: { mostMembers } }, { own, asks }) => own.members.length + asks.filter((a) => a.invite).length + 1 < mostMembers;
// The airline that asks to join the player's alliance today, or null. Only ones that fly from the player's airports do. day is the real day, not days since the founding.
export function newRequest(world, save, day) {
  const mine = save.alliance, { requests: rules } = world.allianceRules, luck = (what) => chance(`${save.seed}:ally-${what}:${day}`, world.chance); if (!mine.own || !mine.open || mine.requests.length >= rules.most || !hasRoom(world, mine) || luck('day') >= rules.aDay) return null;
  const ends = [...new Set(save.routes.flatMap((r) => r.ends))], busy = new Set([...mine.requests.map((r) => r.airline), ...[...mine.asks, ...mine.refused].map((r) => r.invite)]), list = freeAirlines(world, save).filter((a) => !busy.has(a.id) && ends.some((iata) => flightsAt(world, save, a.id, iata, day) > 0)), one = list[Math.floor(luck('who') * list.length)];
  return one && luck('sure') * 100 < inviteChance(world, save, one.id).percent ? one.id : null;
}
export { fleetSize };

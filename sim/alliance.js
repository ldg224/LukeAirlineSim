// The player's own place in an alliance: joining one of the others, or starting one.
import { allies, fleetSize } from './partnerships.js';
import { wholeImage } from './marketing.js';
import { airlineOf, networkOf } from './airlines.js';
import { allianceOf } from './alliances.js';

const add = (list, value) => list.reduce((sum, x) => sum + value(x), 0), limit = (v, least, most) => Math.max(least, Math.min(most, v));
// { id, name, motto, colour, members, own } or null. members leaves out the player.
export function playerAlliance(world, save) {
  const a = save.alliance; if (a?.own) return { id: null, ...a.own, own: true }; const joined = a?.joined && world.alliances.alliances.find((x) => x.id === a.joined); return joined ? { ...joined, own: false } : null;
}
export const duesFor = ({ allianceRules: { dues } }, save, members) => dues.base + members * dues.perMember + save.fleet.length * dues.perAircraft;
// What an alliance looks for before it will consider the player: [{ name, need, have, ok }].
export const needsOf = (world, save) => { const { needs } = world.allianceRules, have = { aircraft: save.fleet.length, routes: save.routes.length, image: Math.round(wholeImage(world, save)) }; return Object.entries(needs).map(([id, need]) => ({ id, need, have: have[id], ok: have[id] >= need })); };
const airports = (world, save, ids, day) => new Set(ids.flatMap((id) => networkOf(world, save, id, day).flatMap((r) => r.route.split('-'))));
// The chance out of 100 that an alliance takes the player, and why.
export function joinChance(world, save, alliance, day) {
  const { points } = world.allianceRules, theirs = airports(world, save, alliance.members, day), fresh = new Set(save.routes.flatMap((r) => r.ends).filter((x) => !theirs.has(x))).size;
  const parts = [{ name: 'A Fair Hearing', points: points.start }, { name: 'Your Fleet', points: Math.min(points.aircraftMost, save.fleet.length * points.aircraft) }, { name: 'Your Image', points: Math.round((wholeImage(world, save) - world.marketing.usual) * points.image) }, { name: 'Places They Lack', points: Math.min(points.newPlaceMost, fresh * points.newPlace) }].filter((p) => p.points); return { percent: Math.round(limit(add(parts, (p) => p.points), world.partnerships.leastChance, world.partnerships.mostChance)), parts };
}
export function inviteChance(world, save, airline) {
  const parts = [{ name: 'How Keen They Are', points: airlineOf(world, airline).keen }, { name: 'New Alliance', points: -world.allianceRules.invitePoints }, { name: 'Your Image', points: Math.round((wholeImage(world, save) - world.marketing.usual) * world.allianceRules.points.image) }, { name: 'Members So Far', points: Math.min(world.allianceRules.points.newPlaceMost, allies(world, save).length * world.allianceRules.points.aircraft) }].filter((p) => p.points); return { percent: Math.round(limit(add(parts, (p) => p.points), world.partnerships.leastChance, world.partnerships.mostChance)), parts };
}
// Airlines in no alliance, the player's included.
export const freeAirlines = (world, save) => { const mine = allies(world, save); return world.airlines.airlines.filter((a) => !allianceOf(world, a.id) && !mine.includes(a.id)); };
export { fleetSize };

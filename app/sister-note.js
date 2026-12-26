// What pages say about the player's other airlines: how many passengers a planned week would take from them, and their saves for a page that lists every airline.
import { esc, placeName } from './dom.js';
import { airportOf, routeId } from '../sim/demand.js';
import { takenFrom, takenInWeek } from '../sim/sister-routes.js';
import { idOf } from '../sim/systems/sisters.js';

const about = (n) => Number(n.toPrecision(2));
// Only a real loss is worth a sentence: who else flies a route is listed on its page.
const line = ({ fmt }, { sister, people }, where = '') => { const n = about(people); return n >= 1 ? ` Takes about ${fmt.count(n, 'passenger', 'passengers')} a week from ${esc(sister.name)}${where}.` : ''; };
// For one route, with its forecast as week. Each sentence starts with a space, to follow others. Empty when none of the player's other airlines would lose anyone.
export const routeNote = (ctx, draft, id, week) => takenFrom(ctx.world, ctx.save, draft, id, ctx.now(), week).map((x) => line(ctx, x)).join('');
// For everything one aircraft flies in a planned week.
export function weekNote(ctx, draft) {
  const { world, save } = ctx, list = new Intl.ListFormat('en-AU'), name = (id) => { const { from, to } = draft.legs.find((x) => routeId(x.from, x.to) === id); return [from, to].map((iata) => esc(placeName(airportOf(world, iata)))).join(' to '); };
  return save.sisters.others.length ? takenInWeek(world, save, draft, ctx.now()).map((x) => line(ctx, x, `, on ${list.format(x.routes.map(name))}`)).join('') : '';
}
// What marks one of them in a list with everyone else, and their names and tails by id.
export const ALSO = 'Also Yours';
export const airlinesOf = (others) => new Map(others.map((s) => [idOf(s), s.airline]));
// Calls back with the saves of the airlines that aren't open, flown up to now, and gives back how to stop waiting. Never calls back with one airline.
export function withOthers({ sisters }, then) {
  let left = false; if (sisters?.count() > 1) sisters.all().then((all) => { if (!left) then(all.filter((x) => !x.open).map((x) => x.save)); }); return () => { left = true; };
}

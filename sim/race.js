// How the player is doing against the other airlines after The Great Reset: Monday's table, who is near, and what others did on the player's routes. Used by the Dashboard, World Overview and While You Were Away.
import { WEEK, localAt, mondayOf } from './clock.js';
import { routeCalled } from './living-costs.js';
import { WAYS, YOU, yourFlights } from './living-skies.js';
import { byStanding } from './living.js';
import { movesOn, onRoute, tableOf } from './living-views.js';
import { homeZone } from './live.js';
import { startOfDay } from './market.js';

const add = (list, value) => list.reduce((n, x) => n + value(x), 0);
// The table, best first: { airline, aircraft, people, profit, was, place, own, moved }. Aircraft are what each airline has today. People and profit are last week's, from Monday, and none for an airline that has started since. There is no table before the first Monday.
// moved is how many places up since the week before, 'new' for one that wasn't in Monday's table then or has started since, and null until there have been two Mondays.
export function placesNow(world, save) {
  if (!save.living.table.length) return [];
  const first = save.living.table.length < 2, monday = new Map(tableOf(world, save).map((x) => [x.airline, x]));
  const today = [YOU, ...Object.keys(save.living.airlines)].map((airline) => { const last = monday.get(airline); return { airline, aircraft: airline === YOU ? save.fleet.length : save.living.airlines[airline].planes.length + (save.living.airlines[airline].freight?.length ?? 0), people: last?.people ?? 0, profit: last?.profit ?? 0, was: last?.was ?? null }; });
  return today.sort(byStanding).map((x, i) => ({ ...x, place: i + 1, own: x.airline === YOU, moved: first ? null : x.was === null ? 'new' : x.was - (i + 1) }));
}
// When the next table comes: as Monday starts at the player's home.
export const nextMonday = (world, save, now) => startOfDay(world, save, mondayOf(localAt(now, homeZone(world, save)).day) + WEEK.length);
// Around the player: { table, me, near, above, gap, next }. near is the leader, and up to so many ahead of the player and behind. gap is what is missing to be level with the one above, in aircraft, or to pass it in passengers when both have as many aircraft. next is when the next table comes.
export function raceOf(world, save, now, { ahead, behind }) {
  const table = placesNow(world, save), me = table.find((x) => x.own) ?? null, at = table.indexOf(me), above = table[at - 1] ?? null, from = Math.max(1, Math.min(at - ahead, table.length - ahead - behind - 1)), next = nextMonday(world, save, now);
  return { table, me, above, next, near: table.filter((x, i) => !i || (i >= from && i <= from + ahead + behind)), gap: !me || !above ? null : above.aircraft > me.aircraft ? { aircraft: above.aircraft - me.aircraft } : { people: above.people - me.people + 1 } };
}
// What others did on the player's routes lately, route by route with the newest first: [{ route, yours, all, moves }]. yours and all are flights one way in a week.
export function onYourRoutes(world, save, now, { moves, moveDays }) {
  const yours = yourFlights(world, save, save.living.day), by = new Map();
  for (const m of movesOn(world, save, localAt(now, homeZone(world, save)).day - moveDays).slice(0, moves)) by.set(m.route, [...(by.get(m.route) ?? []), m]);
  return [...by].map(([route, list]) => { const mine = (yours.get(routeCalled(world, route).n)?.flights ?? 0) / WAYS; return { route, yours: Math.round(mine), all: Math.round(mine + add(onRoute(world, save, route), (x) => x.flights)), moves: list }; });
}
// Whether a new table came out between two moments.
export const tableSince = (world, save, since, now) => Boolean(save.living?.table.length) && mondayOf(localAt(now, homeZone(world, save)).day) > localAt(since, homeZone(world, save)).day;

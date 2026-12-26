// What was flown long ago. save.days has a line for each route and day, which would grow for good, so days older than any page asks about are added together in two ways:
// save.months, a line for each route and every few weeks, and save.dayTotals, a line a day for the whole airline, so the date a milestone was reached stays right.
import { DAY } from './clock.js';
import { airportOf, isAbroad } from './demand.js';

const SUMS = ['flights', 'seats', 'sold', 'late', 'sales', 'profit'];
// Whether a day's line is of people going abroad. Each route is only looked up once.
function abroadOn(world) { const known = new Map(); return ({ route, sold }) => { if (route === 'none' || !sold) return false; if (!known.has(route)) known.set(route, isAbroad(world, ...route.split('-').map((iata) => airportOf(world, iata)))); return known.get(route); }; }
// One day's lines go in one at a time and in order, so it never matters how often this runs.
export function foldDays(world, save, until) {
  const { days: kept, together } = world.flying.keepDaily, limit = (Math.floor(until / DAY) - kept) * DAY, old = save.days.filter((d) => d.at < limit), wentAbroad = abroadOn(world); if (!old.length) return;
  const months = new Map((save.months ?? []).map((m) => [`${m.at}-${m.route}`, m])), totals = new Map((save.dayTotals ?? []).map((t) => [t.at, t]));
  for (const d of old) {
    const at = Math.floor(d.at / DAY / together) * together * DAY, key = `${at}-${d.route}`, m = months.get(key), next = { at, route: d.route }; for (const name of SUMS) next[name] = (m?.[name] ?? 0) + d[name];
    // What a day cost isn't known in the oldest saves, and then it isn't known for the weeks it is part of.
    if (d.spent !== undefined && (!m || m.spent !== undefined)) next.spent = (m?.spent ?? 0) + d.spent; const joined = (m?.joined ?? 0) + (d.joined ?? 0); if (joined) next.joined = joined; months.set(key, next);
    const t = totals.get(d.at) ?? { flights: 0, passengers: 0, profit: 0 }; totals.set(d.at, { at: d.at, flights: t.flights + d.flights, passengers: t.passengers + d.sold, profit: t.profit + d.profit, ...((t.abroad || wentAbroad(d)) && { abroad: true }) });
  }
  save.days = save.days.filter((d) => d.at >= limit); save.months = [...months.values()].sort((a, b) => a.at - b.at || (a.route < b.route ? -1 : 1)); save.dayTotals = [...totals.values()].sort((a, b) => a.at - b.at);
}
// Every day with a landing that is no longer kept flight by flight, for the whole airline: { at, flights, passengers, profit, abroad }, oldest first. They are copies, so they can be added to.
export function daysGone(world, save) {
  const wentAbroad = abroadOn(world), days = new Map((save.dayTotals ?? []).map(({ at, flights, passengers, profit, abroad = false }) => [at, { at, flights, passengers, profit, abroad }]));
  for (const d of save.days ?? []) { const t = days.get(d.at) ?? { at: d.at, flights: 0, passengers: 0, profit: 0, abroad: false }; t.flights += d.flights; t.passengers += d.sold; t.profit += d.profit; t.abroad ||= wentAbroad(d); days.set(d.at, t); }
  return [...days.values()].sort((a, b) => a.at - b.at);
}

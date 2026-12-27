// What the Pricing page shows and tries out: fares for each cabin, route and date, and what a change would do.
import { mondayOf, DAY, WEEK } from './clock.js';
import { airportOf } from './demand.js';
import { airlineFares, marketOf, marketToday, hoursLeftAt } from './live.js';
import { weekByRoute, weekProfit, flownRoutes } from './routes.js';
import { seasonOn, holidaysOn } from './seasons.js';
import { cabinPercent, cabinFare } from './seating.js';
import { craftOf } from './fleet.js';

const add = (list, value) => list.reduce((sum, x) => sum + value(x), 0);
export const usualFares = (world, route, now) => route.ends.map((c) => marketOf(world, ...route.ends).fare(airportOf(world, c), now));
export const limitsOf = (world, usual) => [world.fares.lowestPercent, world.fares.highestPercent].map((p) => Math.round((usual * p) / 100));
// An Economy fare moved by some percent, or put back to the usual one. It stays within what the game allows.
export function movedFares(world, route, fares, percent, now) {
  return usualFares(world, route, now).map((usual, i) => { const [low, high] = limitsOf(world, usual); return percent === null ? usual : Math.max(low, Math.min(high, Math.round(fares[i] * (1 + percent / 100)))); });
}

// The cabins behind the front of the airline's own aircraft that sell for something other than the Economy fare, with how many aircraft have them.
export const pricedCabins = (world, save) => { const crafts = save.fleet.map((a) => craftOf(world, a)); return world.cabin.classes.slice(0, -1).map((c) => ({ ...c, aircraft: crafts.filter((x) => x.cabins.some((y) => y.class === c.id)).length })).filter((c) => c.aircraft); };
export const planesWith = (world, save, id, kind) => flownRoutes(save).find((x) => x.route.id === id)?.planes.some((a) => craftOf(world, a).cabins.some((c) => c.class === kind)) ?? false;

// The airline with a draft of new fares: { cabins, routes, flights, fares }. fares are Economy in dollars by route, or null to follow the airline again.
// Routes without a fare of their own move with the airline's percent, which needs world and now. Weeks that are planned but not started move with their route, unless they already had a fare of their own.
export function withFares(save, { cabins, routes, flights = save.pricing.flights ?? {}, fares }, world, now) {
  const last = world?.cabin.classes.at(-1).id, moved = world && cabins[last] !== save.pricing.cabins[last], pricing = { ...save.pricing, cabins, routes, flights }, next = new Map();
  for (const r of save.routes) if (fares[r.id]) next.set(r.id, { fares: [...fares[r.id]], own: true }); else if (world && (fares[r.id] === null || (moved && !r.own))) next.set(r.id, { fares: airlineFares(world, { pricing }, r.ends, now) });
  const was = new Map(save.routes.map((r) => [r.id, r.fares.join()])), move = ([id, x]) => [id, next.has(id) && x.fares.join() === was.get(id) ? { ...x, fares: x.ends.map((c) => next.get(id).fares[save.routes.find((r) => r.id === id).ends.indexOf(c)]) } : x];
  return { ...save, pricing, routes: save.routes.map((r) => { if (!next.has(r.id)) return r; const { own, ...rest } = r; return { ...rest, ...next.get(r.id) }; }), drafts: save.drafts.map((d) => ({ ...d, fares: Object.fromEntries(Object.entries(d.fares).map(move)) })) };
}
const copyOf = (x = {}) => Object.fromEntries(Object.entries(x).map(([id, y]) => [id, { ...y }]));
export const draftOf = (save) => ({ cabins: { ...save.pricing.cabins }, routes: copyOf(save.pricing.routes), flights: copyOf(save.pricing.flights), fares: {} });
// A cabin set to its usual fare, or to the airline's own on one route, needs nothing kept for it.
export function setCabin(draft, id, kind, percent) {
  const next = { ...draft, cabins: { ...draft.cabins }, routes: { ...draft.routes } };
  if (!id) { if (percent === 100) delete next.cabins[kind]; else next.cabins[kind] = percent; return next; }
  const { [kind]: old, ...rest } = next.routes[id] ?? {}, mine = percent === null || percent === (next.cabins[kind] ?? 100) ? rest : { ...rest, [kind]: percent };
  if (Object.keys(mine).length) next.routes[id] = mine; else delete next.routes[id]; return next;
}
// One flight number's own percent for a cabin, kept even when it is the same as its route's, or null to follow the route again.
export function setFlight(draft, n, kind, percent) {
  const { [n]: mine = {}, ...rest } = draft.flights, { [kind]: old, ...others } = mine, next = percent === null ? others : { ...others, [kind]: percent }; return { ...draft, flights: Object.keys(next).length ? { ...rest, [n]: next } : rest };
}
// The percent of its usual fare a cabin costs on one flight number, whichever level it comes from.
export function percentOn(world, save, { n, route: id, from }, kind, now) {
  const own = save.pricing.flights?.[n]?.[kind]; if (own) return own; if (kind !== world.cabin.classes.at(-1).id) return cabinPercent(save, id, kind);
  const route = save.routes.find((r) => r.id === id), i = route.ends.indexOf(from); return Math.round((route.fares[i] / usualFares(world, route, now)[i]) * 100);
}
export const percentLimits = (world, kind) => { const { lowestPercent, highestPercent } = kind === world.cabin.classes.at(-1).id ? world.fares : world.cabinFares; return [lowestPercent, highestPercent]; };
// Several flights made dearer or cheaper by some percent, or put back to what their route costs when step is null.
export function stepFlights(world, save, draft, flights, kind, step, now) {
  const [low, high] = percentLimits(world, kind), shown = { ...save, pricing: { ...save.pricing, flights: draft.flights } }; return flights.reduce((d, x) => setFlight(d, x.n, kind, step === null ? null : Math.max(low, Math.min(high, Math.round(percentOn(world, shown, x, kind, now) * (1 + step / 100))))), draft);
}
// Where a cabin's fare comes from on one flight: 'flight', 'route' or 'airline'.
export function levelOf(world, save, id, kind, n) {
  if (save.pricing.flights?.[n]?.[kind]) return 'flight'; return (kind === world.cabin.classes.at(-1).id ? save.routes.find((r) => r.id === id)?.own : save.pricing.routes[id]?.[kind]) ? 'route' : 'airline';
}
// Saves from before fares were passed down: a route at the usual fare follows the airline, and any other has a fare of its own. No fare changes.
export function markOwn(world, save) {
  const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 1);
  return { ...save, routes: save.routes.map((r) => (near(r.fares, usualFares(world, r, save.advancedTo)) ? r : { ...r, own: true })) };
}

// Every route with its fares, and how full each cabin gets in a week. ready says how a cabin is selling: 'empty', 'early' with the days before it leaves, or ''.
export function routeRows(world, save, now, real) {
  return weekByRoute(world, save, now, real).filter(({ week }) => week.seats).map(({ route, flights, week }) => {
    const usual = usualFares(world, route, now), times = add(route.fares, (v) => v) / add(usual, (v) => v);
    const cabins = world.cabin.classes.filter((c) => week.cabins[c.id]?.seats).map((c) => { const x = week.cabins[c.id], filled = x.sold / x.seats, asked = x.asked / x.seats, early = asked >= world.pricing.soldOutTimes; return { ...c, ...x, filled, early: early ? hoursLeftAt(world, 1 / asked) / 24 : 0, empty: filled < world.pricing.emptyBelow, fare: x.sold ? x.tickets / x.sold : cabinFare(world, save, route.id, c.id, route.fares[0]), percent: cabinPercent(save, route.id, c.id) }; });
    return { id: route.id, route, flights, usual, times, cabins, profit: week.profit, sold: week.sold, seats: week.seats };
  });
}
// How full one cabin gets over the routes given.
export function filledBy(rows, kind) { const list = rows.flatMap((r) => r.cabins.filter((c) => c.id === kind)), seats = add(list, (c) => c.seats); return seats ? add(list, (c) => c.sold) / seats : null; }

// The weeks ahead and how many more or fewer people fly in each, on the airline's own routes. Bigger routes count for more.
export function weeksAhead(world, save, now, many, routes = save.routes.map((r) => r.id)) {
  const first = mondayOf(Math.floor(now / DAY)), pairs = routes.map((id) => id.split('-')), size = pairs.map((p) => marketToday(world, save, ...p).peopleAWeek), all = add(size, (x) => x);
  return Array.from({ length: many }, (_, w) => {
    const monday = first + w * WEEK.length, days = WEEK.map((_, i) => monday + i), times = all ? pairs.reduce((sum, p, i) => sum + (size[i] / all) * (add(days, (d) => seasonOn(world, ...p, d)) / days.length), 0) : 1;
    return { monday, times, special: save.pricing.dates.filter((d) => d.from <= days.at(-1) && d.until >= monday) };
  });
}
// The next holidays that bring the airline's routes more people than an average day, each with its dates and its routes.
export function holidaysAhead(world, save, now, many) {
  const today = Math.floor(now / DAY), last = today + world.pricing.weeks * WEEK.length, found = new Map();
  for (const { id } of save.routes) { const pair = id.split('-');
    for (let day = today; day <= last + world.pricing.longestHoliday; day++) for (const h of holidaysOn(world, ...pair, day)) {
      const x = found.get(h.name) ?? { name: h.name, from: day, until: day, routes: new Set() }; if (x.from > last || day > x.until + WEEK.length) continue; x.until = Math.max(x.until, day); x.from = Math.min(x.from, day); x.routes.add(id); found.set(h.name, x);
    } }
  return [...found.values()].map((x) => { const days = Array.from({ length: x.until - x.from + 1 }, (_, i) => x.from + i), routes = [...x.routes]; return { ...x, routes, times: add(routes, (id) => add(days, (d) => seasonOn(world, ...id.split('-'), d)) / days.length) / routes.length }; }).filter((x) => x.times > 1).sort((a, b) => a.from - b.from || b.times - a.times).slice(0, many);
}
// What a special fare would add or take away over the weeks it touches.
export function tryDate(world, save, date, now) {
  const before = { ...save, pricing: { ...save.pricing, dates: save.pricing.dates.filter((d) => d.id !== date.id) } }, after = { ...before, pricing: { ...before.pricing, dates: [...before.pricing.dates, date] } }; let by = 0;
  for (let monday = mondayOf(date.from); monday <= date.until; monday += WEEK.length) { const at = (monday - 1) * DAY; by += weekProfit(world, after, at, true) - weekProfit(world, before, at, true); }
  return by;
}
export const tryDraft = (world, save, draft, now) => weekProfit(world, withFares(save, draft, world, now), now) - weekProfit(world, save, now);

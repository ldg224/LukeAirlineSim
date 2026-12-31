// Every route in the region, to look into before choosing an aircraft: who travels, who flies it already and whether this airline may.
import { DAY, WEEK, localAt } from './clock.js';
import { airportOf, isAbroad, rivalFlights, routeId, yearlyPassengers } from './demand.js';
import { airlinesOn, airlineOf, typeOf } from './airlines.js';
import { limitFor } from './rights.js';
import { limitNow } from './living-limits.js';
import { isLiving } from './living.js';
import { WAYS, inShared } from './living-skies.js';
import { planFor, marketOf, marketToday } from './live.js';
import { routeChecks, rightsLeft } from './routes.js';
import { firstPlanes } from './fleet.js';

const kept = new WeakMap(), once = (world, key, make) => { if (!kept.has(world.demand)) kept.set(world.demand, new Map()); const mine = kept.get(world.demand); if (!mine.has(key)) mine.set(key, make()); return mine.get(key); };
const nameOf = (a) => a.city || a.name;

// Pairs of airports that some airline flies today. Looking at every two airports takes too long for a page, so the game reads them from data/living-routes.json, which tools/living-routes.mjs writes with findFlown.
const flownPairs = (world) => (world.livingRoutes ? once(world, 'flown', () => world.livingRoutes.routes.split(' ').map((id) => id.split('-'))) : findFlown(world));
export function findFlown(world) {
  const listed = [...world.routes.routes, ...world.routesOverseas.routes].map((r) => r.between), pairs = new Map([...listed, ...world.flownToday.pairs, ...world.overseasFlownToday.pairs].map((p) => [routeId(...p), p]));
  // Flights inside the other countries aren't listed anywhere, so the busy ones are taken as flown.
  for (const country of new Set(world.airports.map((a) => a.country))) world.airports.filter((a) => a.country === country).forEach((a, i, list) => { for (const b of list.slice(i + 1)) if (!pairs.has(routeId(a.iata, b.iata)) && yearlyPassengers(world, a, b).flown) pairs.set(routeId(a.iata, b.iata), [a.iata, b.iata]); });
  // Between countries, the ones nobody looked up are taken as flown when enough people would travel.
  world.airports.forEach((a, i, list) => { for (const b of list.slice(i + 1)) if (isAbroad(world, a, b) && !pairs.has(routeId(a.iata, b.iata)) && yearlyPassengers(world, a, b).flown) pairs.set(routeId(a.iata, b.iata), [a.iata, b.iata]); });
  return [...pairs.values()];
}

// Routes from one airport, or every route someone flies in the real world when from is null. Each route starts at that airport, or at home, or is in order of name.
const pairsFrom = (world, home, from) => once(world, `${home}>${from}`, () => {
  const near = airportOf(world, home).country, first = from ?? home, pairs = from ? world.airports.filter((a) => a.iata !== from).map((a) => [from, a.iata]) : flownPairs(world);
  return pairs.map((pair) => {
    const ends = pair.includes(first) ? [first, pair.find((x) => x !== first)] : [...pair].sort((a, b) => nameOf(airportOf(world, a)).localeCompare(nameOf(airportOf(world, b)))), [a, b] = ends.map((x) => airportOf(world, x));
    return { id: routeId(...ends), a, b, market: marketOf(world, ...ends), limit: limitFor(world, near, a, b) };
  });
});

// The same list with what this airline finds on each route now.
export const marketsFrom = (world, save, home, from) => { const list = pairsFrom(world, home, from); return isLiving(save) ? list.map((x) => ({ ...x, market: marketToday(world, save, x.a.iata, x.b.iata) })) : list; };

// The part of a list the player asked for, in the order they asked for. Routes without the figure being sorted by come last either way.
export const SHOWS = { all: () => true, home: (x) => !x.market.abroad, abroad: (x) => x.market.abroad, quiet: (x) => !x.market.flown };
const VALUES = { route: (x) => nameOf(x.b), km: (x) => x.market.km, people: (x) => x.market.peopleAWeek, flights: (x) => rivalFlights(x.market), filled: (x) => x.market.seatsFilled, fare: (x, now) => x.market.fare(x.a, now), mine: (x, _, mine) => mine.get(x.id) || null };
export function pickMarkets(list, { show, allowed, sort, down }, now, mine = new Map()) {
  const value = VALUES[sort], way = down ? -1 : 1, rows = list.filter((x) => SHOWS[show](x) && (!allowed || x.limit.allowed)).map((x) => ({ x, v: value(x, now, mine) }));
  const order = (p, q) => (p.v === null || q.v === null ? (p.v === null) - (q.v === null) : typeof p.v === 'string' ? p.v.localeCompare(q.v) * way : (p.v - q.v) * way);
  return rows.sort((p, q) => order(p, q) || q.x.market.peopleAWeek - p.x.market.peopleAWeek || (p.x.id < q.x.id ? -1 : 1)).map((r) => r.x);
}

// The share of each route's passengers this airline carried lately. sold covers `days` days, and the market is a week.
export function myShares(world, save, now, days) {
  const sold = new Map(); for (const f of save.flights) if (f.route && f.landed && f.landsAt > now - days * DAY) sold.set(f.route, (sold.get(f.route) ?? 0) + f.sold);
  return new Map([...sold].map(([id, n]) => [id, Math.min(1, (n * WEEK.length) / days / marketToday(world, save, ...id.split('-')).peopleAWeek)]));
}

// How much of an agreement between two countries is still free, once this airline's own flights are counted.
export function limitLeft(world, save, limit) { const [t] = save.timetables; return Math.max(0, Math.floor(t ? rightsLeft(world, save, t.aircraft, t.legs, limit) : limitNow(world, save, limit).left)); }

// Who carries the passengers, with this airline first. Real players are counted by who they really carried, so the shares needn't make a whole. others are the saves of the player's other airlines, by their own flights too. The rest share what those leave.
export function whoFlies(world, save, a, b, now, days, others = []) {
  const id = routeId(a.iata, b.iata), part = (s) => ({ share: myShares(world, s, now, days).get(id) ?? 0, flights: s.timetables.reduce((n, t) => n + t.legs.filter((x) => routeId(x.from, x.to) === id).reduce((m, x) => m + x.days.length, 0), 0) }), { share, flights } = part(save);
  const fareTimes = (s) => { const r = s.routes.find((x) => x.id === id); return r ? r.fares[r.ends.indexOf(a.iata)] / marketOf(world, a.iata, b.iata).fare(a, now) : null; }, yours = others.map((s) => ({ airline: s.airline, yours: true, fareTimes: fareTimes(s), ...part(s) })).filter((x) => x.share || x.flights), left = Math.max(0, 1 - share - yours.reduce((n, x) => n + x.share, 0));
  const all = inShared(save) ? marketToday(world, save, a.iata, b.iata).peopleAWeek : 0, partOf = (r) => (inShared(save) ? Math.min(1, (WAYS * r.passengers) / all) : r.share * left);
  return { share, flights, rivals: [...yours, ...airlinesOn(world, save, id, localAt(now, a.zone).day).map((r) => ({ airline: airlineOf(world, r.airline), type: typeOf(world, r.type), flights: 2 * r.flights, fareTimes: r.fareTimes, share: partOf(r) }))].sort((x, y) => y.share - x.share) };
}

// Passengers on each day of a normal week, both ways together.
export const peopleByDay = (world, market) => WEEK.map((day) => ({ day, people: (market.peopleAWeek / WEEK.length) * world.demand.weekdayTimes[day] }));

// Each kind of aircraft the airline has, or a few it could start with before it has any, and what stops it flying here.
export function craftsFor(world, save, a, b) {
  const planes = save.fleet.length ? save.fleet : firstPlanes(world), kinds = new Map();
  for (const plane of planes) { const { craft, trip } = planFor(world, plane, save), known = kinds.get(craft.name) ?? { name: craft.name, seats: craft.seats, craft, checks: routeChecks(world, save, craft, a.iata, b.iata), ms: trip(a.iata, b.iata).ms, count: 0 }; known.count += 1; kinds.set(craft.name, known); }
  return [...kinds.values()];
}

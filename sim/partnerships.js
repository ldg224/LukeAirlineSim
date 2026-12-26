// Deals with other airlines, and what an alliance adds: who agrees, how many people connect, and what each deal costs and earns.
import { curve } from './cabin.js';
import { chance } from './chance.js';
import { DAY, WEEK } from './clock.js';
import { airportOf, headCharges, isAbroad, marketFor, routeId } from './demand.js';
import { distanceKm, flightHours } from './geo.js';
import { airlineOf, networkOf, typeOf, seatsIn, weekNumber, fleetOf } from './airlines.js';
import { allianceOf } from './alliances.js';
import { craftOf } from './fleet.js';
import { wholeImage } from './marketing.js';

const add = (list, value) => list.reduce((sum, x) => sum + value(x), 0), limit = (v, least, most) => Math.max(least, Math.min(most, v));
export const dealsOf = (save, kind) => (save.partnerships?.deals ?? []).filter((d) => !kind || d.kind === kind);
// The other airlines in the player's alliance.
export const allies = (world, save) => { const a = save.alliance; return a?.own ? a.own.members : a?.joined ? world.alliances.alliances.find((x) => x.id === a.joined)?.members ?? [] : []; };

const kept = new WeakMap();
const once = (world, key, make) => { if (!kept.has(world)) kept.set(world, new Map()); const all = kept.get(world); if (!all.has(key)) all.set(key, make()); return all.get(key); };
// How many flights a week another airline has out of an airport, leaving out one route.
export function flightsAt(world, save, airline, iata, day, not) {
  const all = once(world, `${save.seed} ${weekNumber(day)} ${airline}`, () => { const at = new Map(); for (const r of networkOf(world, save, airline, day)) for (const x of r.route.split('-')) at.set(x, [...(at.get(x) ?? []), r]); return at; });
  return add((all.get(iata) ?? []).filter((r) => r.route !== not), (r) => r.flights);
}
// Everyone who sells our flights as part of theirs: { airline, times }.
export function sellers(world, save) {
  const { codeshareTimes } = world.partnerships, found = new Map(allies(world, save).map((id) => [id, 1])); for (const d of dealsOf(save)) if (world.partnerships.kinds[d.kind]) found.set(d.airline, d.kind === 'codeshare' ? codeshareTimes : 1); return [...found].map(([airline, times]) => ({ airline, times }));
}
// How many times likelier a route is to be chosen because of people connecting at either end.
export function feedTimes(world, save, from, to, day) {
  const list = sellers(world, save); if (!list.length) return 1; const { feed, feedMost } = world.partnerships, id = routeId(from, to);
  return 1 + Math.min(feedMost, add(list, ({ airline, times }) => times * curve(feed, flightsAt(world, save, airline, from, day, id) + flightsAt(world, save, airline, to, day, id))));
}
// Seats a week the airline has out of each airport.
function seatsFrom(world, save) { const all = new Map(); for (const t of save.timetables) { const plane = save.fleet.find((a) => a.id === t.aircraft); if (plane) for (const x of t.legs) all.set(x.from, (all.get(x.from) ?? 0) + x.days.length * craftOf(world, plane).seats); } return all; }
// What selling a codeshare partner's seats brings in each week.
export function commissionFrom(world, save, airline, day) {
  const { connects, commission, fullShare, feed } = world.partnerships, best = feed.at(-1)[1];
  return Math.round(add([...seatsFrom(world, save)], ([iata, seats]) => { const routes = networkOf(world, save, airline, day).filter((r) => r.route.split('-').includes(iata)), flights = add(routes, (r) => r.flights); if (!flights) return 0; const fare = add(routes, (r) => r.flights * marketFor(world, ...r.route.split('-').map((x) => airportOf(world, x))).fare(airportOf(world, iata), day * DAY)) / flights; return seats * fullShare * connects * (curve(feed, flights) / best) * fare * commission; }));
}

// The chance out of 100 that an airline agrees, and why: [{ name, points }].
export function chanceOf(world, save, { kind, airline, generous, lent, day }) {
  const { partnerships: rules } = world, a = airlineOf(world, airline), mine = save.routes.map((r) => r.id), theirs = networkOf(world, save, airline, day), ends = new Set(save.routes.flatMap((r) => r.ends)), meets = theirs.some((r) => r.route.split('-').some((x) => ends.has(x))), same = theirs.filter((r) => mine.includes(r.route)).length, theirsIs = allianceOf(world, airline), friend = allies(world, save).includes(airline);
  const parts = [{ name: 'How Keen They Are', points: a.keen }, { name: 'Kind of Deal', points: { ...Object.fromEntries(Object.entries(rules.kinds).map(([k, x]) => [k, x.points])), regional: rules.regional.points, lounge: rules.lounges.points, host: rules.lounges.hostPoints, gate: lent ? rules.gates.lendPoints : rules.gates.points }[kind] }, { name: 'Your Image', points: (wholeImage(world, save) - world.marketing.usual) * rules.image }, { name: 'What They Want', points: add(a.wants, (w) => rules.wants[w] ?? 0) }];
  if (rules.kinds[kind]) parts.push({ name: 'Routes You Both Fly', points: -Math.min(rules.rivalMost, same * rules.rivalRoute) }, { name: meets ? 'You Meet at an Airport' : 'You Never Meet', points: meets ? rules.meets : -rules.rivalMost });
  if (friend) parts.push({ name: 'Same Alliance', points: rules.sameAlliance }); else if (theirsIs && allies(world, save).length) parts.push({ name: 'Another Alliance', points: -rules.otherAlliance });
  if (generous) parts.push({ name: 'Bigger Signing Fee', points: rules.generous.points });
  return { percent: Math.round(limit(add(parts, (p) => p.points), rules.leastChance, rules.mostChance)), parts: parts.map((p) => ({ ...p, points: Math.round(p.points) })).filter((p) => p.points) };
}
export const chanceWord = (world, percent) => world.partnerships.words.findLast(([from]) => percent >= from)[1];
// The day an answer comes, and what it is. The same question asked on the same day always gets the same answer.
export function answerFor(world, save, name, percent, [soonest, latest]) { const luck = (what) => chance(`${save.seed}:${what}:${name}`, world.chance); return { wait: soonest + Math.floor(luck('answer-day') * (latest - soonest + 1)), yes: luck('answer') * 100 < percent }; }

// A route flown for us by a small airline. We sell the seats and pay it for flying them. One normal week, both ways.
export function operatorsFor(world, a, b) {
  const ends = [a, b].map((x) => airportOf(world, x)), km = distanceKm(...ends, world.astronomy); if (km < world.partnerships.regional.leastKm) return [];
  return world.airlines.airlines.filter((x) => x.kind === 'regional' && ends.every((e) => x.nations.includes(e.country))).flatMap((x) => { const type = x.types.map((t) => typeOf(world, t)).filter((t) => t.rangeKm >= km && ends.every((e) => e.runways.some((r) => r.lengthM >= t.runwayM))).sort((p, q) => q.typicalSeats - p.typicalSeats)[0]; return type ? [{ airline: x.id, type: type.id, seats: seatsIn(world, x, type) }] : []; });
}
export function regionalWeek(world, save, { airline, type: typeId, from, to, flights }, day) {
  const { regional: rules } = world.partnerships, a = airlineOf(world, airline), type = typeOf(world, typeId), ends = [from, to].map((x) => airportOf(world, x)), market = marketFor(world, ...ends), seats = seatsIn(world, a, type), hours = flightHours(market.km, type, world.flying), times = feedTimes(world, save, from, to, day), theirs = market.rivalFlightsAWeek / 2;
  const asked = ((market.peopleAWeek / 2) * flights * times) / Math.max(flights * times + theirs, flights * Math.max(1, times)), sold = Math.min(asked, seats * flights * rules.fullest), abroad = isAbroad(world, ...ends);
  const fares = ends.map((e) => market.fare(e, day * DAY)), sales = add(ends, (e) => { const i = ends.indexOf(e); return sold * (fares[i] - headCharges(world, e, abroad, day * DAY)); }), pays = 2 * flights * (rules.perFlight + rules.perHour * hours + rules.perSeatHour * seats * hours + rules.landingEach);
  return { seats, hours, km: market.km, sold: 2 * sold, load: sold / (seats * flights), sales: Math.round(sales), pays: Math.round(pays), profit: Math.round(sales - pays), fares };
}
// Everyone in a week who would like to fly on a route, all cabins together.
export const askedIn = (week) => add(Object.values(week.cabins), (c) => c.asked);
// The price of a gate for some hours of every day, as a share of a full week's rent. Borrowing costs a little more than that share and lending brings a little less.
export const gatePrice = (world, rent, hours, lent) => Math.round((rent * hours * (lent ? world.partnerships.gates.lendTimes : world.partnerships.gates.borrowTimes)) / world.gates.othersUse.hoursADay);
export const fleetSize = (world, save, airline, day) => add(fleetOf(world, save, airline, day), (x) => x.aircraft);
export const isWeekDay = (since, day) => day > since && !((day - since) % WEEK.length);

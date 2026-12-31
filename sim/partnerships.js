// Deals with other airlines, and what an alliance adds: who agrees, how many people connect, and what each deal costs and earns.
import { curve } from './cabin.js';
import { chance } from './chance.js';
import { typeRange } from './range.js';
import { DAY, WEEK } from './clock.js';
import { airportOf, headCharges, isAbroad, marketFor, routeId } from './demand.js';
import { distanceKm, flightHours } from './geo.js';
import { partnersOn } from './codeshares.js';
import { airlineOf, networkOf, typeOf, seatsIn, weekNumber, fleetOf } from './airlines.js';
import { craftOf } from './fleet.js';
import { wholeImage } from './marketing.js';
import { gatesAt, hoursAWeek, rentOf } from './gates.js';
import { isLiving, marketNow } from './living.js';
import { fairPay, feelingOf, idleOf, rivalOf } from './wishes.js';

const add = (list, value) => list.reduce((sum, x) => sum + value(x), 0), limit = (v, least, most) => Math.max(least, Math.min(most, v));
export const dealsOf = (save, kind) => (save.partnerships?.deals ?? []).filter((d) => !kind || d.kind === kind);
// The other airlines in the player's alliance today (sim/systems/alliance.js).
export const allies = (world, save) => (world.agreements?.on ? save?.alliance?.friends ?? [] : []);

const kept = new WeakMap();
const once = (world, key, make) => { if (!kept.has(world)) kept.set(world, new Map()); const all = kept.get(world); if (!all.has(key)) all.set(key, make()); return all.get(key); };
// How many flights a week another airline has out of an airport, leaving out one route.
// less is more routes to leave out.
export function flightsAt(world, save, airline, iata, day, not, less) {
  const all = once(world, `${save.seed} ${weekNumber(day)} ${airline}`, () => { const at = new Map(); for (const r of networkOf(world, save, airline, day)) for (const x of r.route.split('-')) at.set(x, [...(at.get(x) ?? []), r]); return at; });
  return add((all.get(iata) ?? []).filter((r) => r.route !== not && !less?.has(r.route)), (r) => r.flights);
}
// What a codeshare keeps of each ticket, in percent. One signed before airlines chose their terms keeps the standard share, and nothing on our own seats.
export const rateOf = (world, d) => d.commission ?? world.partnerships.commission.standard;
const codeshareReach = (world, d) => { const { codeshareTimes, nonstop } = world.partnerships; return codeshareTimes * (d.nonstop ? nonstop.times : 1); };
// The members of its alliance, who go by a curve of their own.
const members = (world, save, times) => allies(world, save).map((airline) => ({ airline, times, feed: world.allianceRules.feed }));
// Everyone who sells our flights as part of theirs: { airline, times }, with feed for one that has its own curve.
// On a route with a codeshare that day, people come as whole trips instead (sim/codeshares.js), so they aren't counted here too: ours is our routes the airline sells that way, and its own ones aren't counted among the flights that bring us people.
export function sellers(world, save, day) {
  const found = new Map(); for (const d of dealsOf(save)) if (world.partnerships.kinds[d.kind]) found.set(d.airline, d.kind === 'codeshare' ? codeshareReach(world, d) : 1); return [...[...found].map(([airline, times]) => ({ airline, times })), ...members(world, save, 1).flatMap((x) => { const shares = day === undefined ? [] : partnersOn(world, save, day).find((p) => p.id === x.airline)?.shares ?? []; if (!shares.length) return [x]; if (shares.some((s) => s.route === null)) return []; const routes = (theirs) => new Set(shares.filter((s) => s.theirs === theirs).map((s) => s.route)); return [{ ...x, ours: routes(false), its: routes(true) }]; })];
}
// How many times likelier a route is to be chosen because of people connecting at either end.
export const feedTimes = (world, save, from, to, day) => timesFrom(world, save, sellers(world, save, day), from, to, day);
// The same for freight, which only members of the player's alliance pass on.
export const freightTimes = (world, save, from, to, day) => timesFrom(world, save, members(world, save, world.allianceRules.freightTimes), from, to, day);
function timesFrom(world, save, list, from, to, day) {
  if (!list.length) return 1; const { feed: usual, feedMost } = world.partnerships, id = routeId(from, to);
  return 1 + Math.min(feedMost, add(list.filter((x) => !x.ours?.has(id)), ({ airline, times, feed = usual, its }) => times * curve(feed, flightsAt(world, save, airline, from, day, id, its) + flightsAt(world, save, airline, to, day, id, its))));
}
// Seats a week the airline has out of each airport.
function seatsFrom(world, save) { const all = new Map(); for (const t of save.timetables) { const plane = save.fleet.find((a) => a.id === t.aircraft); if (plane) for (const x of t.legs) all.set(x.from, (all.get(x.from) ?? 0) + x.days.length * craftOf(world, plane).seats); } return all; }
// What selling a codeshare partner's seats brings in each week.
export function commissionFrom(world, save, airline, day, d = {}) {
  const { connects, fullShare, feed } = world.partnerships, commission = rateOf(world, d) / 100, best = feed.at(-1)[1];
  return Math.round(add([...seatsFrom(world, save)], ([iata, seats]) => { const routes = networkOf(world, save, airline, day).filter((r) => r.route.split('-').includes(iata)), flights = add(routes, (r) => r.flights); if (!flights) return 0; const fare = add(routes, (r) => r.flights * marketFor(world, ...r.route.split('-').map((x) => airportOf(world, x))).fare(airportOf(world, iata), day * DAY)) / flights; return seats * fullShare * connects * (curve(feed, flights) / best) * fare * commission; }));
}

// What a codeshare partner keeps each week of the tickets it sells on our flights.
export function commissionTo(world, save, d, day) {
  if (d.commission === undefined) return 0; const { feed, fullShare } = world.partnerships, reach = codeshareReach(world, d); let sales = 0;
  for (const t of save.timetables) { const plane = save.fleet.find((a) => a.id === t.aircraft); if (plane) for (const x of t.legs) { const id = routeId(x.from, x.to), route = save.routes.find((r) => r.id === id), brings = reach * curve(feed, flightsAt(world, save, d.airline, x.from, day, id) + flightsAt(world, save, d.airline, x.to, day, id)); sales += x.days.length * craftOf(world, plane).seats * fullShare * (brings / (1 + brings)) * (route?.fares[route.ends.indexOf(x.from)] ?? 0); } }
  return Math.round((sales * d.commission) / 100);
}
// A normal week's price for a route a small airline flies, or that we fly for a bigger one.
export function flyingPrice({ partnerships: { regional: r } }, { seats, hours, flights, pay = 100, ours }) { return ((ours ? r.oursTimes : 1) * 2 * flights * (r.perFlight + r.perHour * hours + r.perSeatHour * seats * hours + r.landingEach) * pay) / 100; }

// What a gate is worth: some weeks of its rent, more with a bridge.
export const gateWorth = (world, iata, id) => { const g = gatesAt(world, iata).find((x) => x.id === id), { weeks } = world.partnerships.swaps; return rentOf(world, g) * (weeks[g.boarding] ?? weeks.other); };
// How much better off, in weeks of rent, a swap leaves the other airline. takes is the gate we get, gives the one it gets, money what we pay it.
export function swapGain(world, { airport, takes, gives, money = 0 }) { const at = (id) => (id ? gateWorth(world, airport, id) : 0), rent = rentOf(world, gatesAt(world, airport).find((g) => g.id === (takes ?? gives))); return (at(gives) - at(takes) + money) / rent; }

// What the chosen terms do to the answer. The usual terms do nothing.
function termPoints(world, save, d, same) {
  const { commission, nonstop, pay, lounges, gates, swaps } = world.partnerships, out = [];
  // A bigger commission suits whoever sells more of the other's seats.
  if (d.kind === 'codeshare' && d.commission !== undefined) { const best = commissionTo(world, save, d, d.day) >= commissionFrom(world, save, d.airline, d.day, d) ? 1 : -1; out.push({ name: 'The Commission', points: best * commission.points * (d.commission - commission.standard) }); if (d.nonstop) out.push({ name: 'Nonstop Sales', points: -nonstop.points - nonstop.rivalPoints * same }); }
  if (d.pay !== undefined) out.push({ name: 'What Is Paid', points: (d.kind === 'flying' ? -1 : 1) * pay.points * (d.pay - (d.kind === 'regional' && isLiving(save) ? fairPay(world, save, d, d.day) : pay.standard)) });
  if (d.kind === 'host' && d.fee !== undefined) out.push({ name: 'Your Price for a Guest', points: lounges.fee.points * (lounges.hostPays - d.fee) });
  if (d.kind === 'gate' && d.weekly !== undefined) { const fair = gatePrice(world, rentOf(world, gatesAt(world, d.airport).find((g) => g.id === d.gate)), hoursAWeek(d) / WEEK.length, d.lent); if (fair) out.push({ name: 'The Rent', points: limit((d.lent ? -1 : 1) * gates.rentPoints * 100 * (d.weekly / fair - 1), -100, 100) }); }
  if (d.kind === 'swap') out.push({ name: 'What They Gain', points: limit(swaps.points * swapGain(world, d), -swaps.pointsMost, swaps.pointsMost) });
  return out;
}
// The chance out of 100 that an airline agrees, and why: [{ name, points }].
export function chanceOf(world, save, { kind, airline, generous, lent, day, ...ask }) {
  const { partnerships: rules } = world, a = airlineOf(world, airline), mine = save.routes.map((r) => r.id), theirs = networkOf(world, save, airline, day), ends = new Set(save.routes.flatMap((r) => r.ends)), meets = theirs.some((r) => r.route.split('-').some((x) => ends.has(x))), same = theirs.filter((r) => mine.includes(r.route)).length, friend = allies(world, save).includes(airline);
  const parts = [{ name: 'How Keen They Are', points: a.keen }, { name: 'Kind of Deal', points: { ...Object.fromEntries(Object.entries(rules.kinds).map(([k, x]) => [k, x.points])), regional: rules.regional.points, lounge: rules.lounges.points, host: rules.lounges.hostPoints, gate: lent ? rules.gates.lendPoints : rules.gates.points, flying: rules.regional.oursPoints, swap: rules.swaps.base }[kind] }, { name: 'Your Image', points: (wholeImage(world, save) - world.marketing.usual) * rules.image }, { name: 'What They Want', points: add(a.wants, (w) => rules.wants[w] ?? 0) }];
  if (rules.kinds[kind]) parts.push({ name: 'Routes You Both Fly', points: -Math.min(rules.rivalMost, same * rules.rivalRoute) }, { name: meets ? 'You Meet at an Airport' : 'You Never Meet', points: meets ? rules.meets : -rules.rivalMost });
  if (friend) parts.push({ name: 'Same Alliance', points: rules.sameAlliance });
  parts.push(...termPoints(world, save, { kind, airline, lent, day, ...ask }, same));
  const feeling = feelingOf(world, save, airline, day), rival = rivalOf(save, airline, day); if (feeling) parts.push({ name: 'How They Feel About You', points: (feeling / world.wishes.feelings.most) * world.wishes.feelings.points }); if (rival && rival.kind === kind) parts.push({ name: `Their Deal with ${airlineOf(world, rival.with).name}`, points: -world.wishes.rivals.points });
  if (generous) parts.push({ name: 'Bigger Signing Fee', points: rules.generous.points });
  return { percent: Math.round(limit(add(parts, (p) => p.points), rules.leastChance, rules.mostChance)), parts: parts.map((p) => ({ ...p, points: Math.round(p.points) })).filter((p) => p.points) };
}
export const chanceWord = (world, percent) => world.partnerships.words.findLast(([from]) => percent >= from)[1];
// The day an answer comes, and what it is. The same question asked on the same day always gets the same answer.
export function answerFor(world, save, name, percent, [soonest, latest]) { const luck = (what) => chance(`${save.seed}:${what}:${name}`, world.chance); return { wait: soonest + Math.floor(luck('answer-day') * (latest - soonest + 1)), yes: luck('answer') * 100 < percent }; }

// A route flown for us by a small airline. We sell the seats and pay it for flying them. One normal week, both ways.
// After The Great Reset it takes an aircraft of theirs that stands still. Save and day are only needed there.
export function operatorsFor(world, a, b, save, day) {
  const ends = [a, b].map((x) => airportOf(world, x)), km = distanceKm(...ends, world.astronomy); if (km < world.partnerships.regional.leastKm) return []; const can = (x, t) => typeRange(world, t, seatsIn(world, x, t)) >= km && ends.every((e) => e.runways.some((r) => r.lengthM >= t.runwayM));
  if (isLiving(save)) return Object.keys(save.living.airlines).map((id) => airlineOf(world, id)).filter((x) => ends.every((e) => x.nations.includes(e.country))).flatMap((x) => { const plane = idleOf(world, save, x.id, day).find((p) => can(x, typeOf(world, p.type))); return plane ? [{ airline: x.id, type: plane.type, registration: plane.registration, seats: seatsIn(world, x, typeOf(world, plane.type)) }] : []; });
  return world.airlines.airlines.filter((x) => x.kind === 'regional' && ends.every((e) => x.nations.includes(e.country))).flatMap((x) => { const type = x.types.map((t) => typeOf(world, t)).filter((t) => can(x, t)).sort((p, q) => q.typicalSeats - p.typicalSeats)[0]; return type ? [{ airline: x.id, type: type.id, seats: seatsIn(world, x, type) }] : []; });
}
export function regionalWeek(world, save, { airline, type: typeId, from, to, flights, pay }, day) {
  const { regional: rules } = world.partnerships, a = airlineOf(world, airline), type = typeOf(world, typeId), ends = [from, to].map((x) => airportOf(world, x)), usual = marketFor(world, ...ends), market = isLiving(save) ? marketNow(world, save, usual, { from, to }, day) : usual, seats = seatsIn(world, a, type), hours = flightHours(market.km, type, world.flying), feeds = feedTimes(world, save, from, to, day), times = isLiving(save) ? 1 : feeds, people = market.peopleAWeek * (isLiving(save) ? feeds : 1), theirs = market.rivalFlightsAWeek / 2;
  const asked = ((people / 2) * flights * times) / Math.max(flights * times + theirs, flights * Math.max(1, times)), sold = Math.min(asked, seats * flights * rules.fullest), abroad = isAbroad(world, ...ends);
  const fares = ends.map((e) => market.fare(e, day * DAY)), sales = add(ends, (e) => { const i = ends.indexOf(e); return sold * (fares[i] - headCharges(world, e, abroad, day * DAY)); }), pays = flyingPrice(world, { seats, hours, flights, pay });
  return { seats, hours, km: market.km, sold: 2 * sold, load: sold / (seats * flights), sales: Math.round(sales), pays: Math.round(pays), profit: Math.round(sales - pays), fares };
}
// Everyone in a week who would like to fly on a route, all cabins together.
export const askedIn = (week) => add(Object.values(week.cabins), (c) => c.asked);
// The price of a gate for some hours of every day, as a share of a full week's rent. Borrowing costs a little more than that share and lending brings a little less.
export const gatePrice = (world, rent, hours, lent) => Math.round((rent * hours * (lent ? world.partnerships.gates.lendTimes : world.partnerships.gates.borrowTimes)) / world.gates.othersUse.hoursADay);
// Routes a bigger airline might let us fly for it with one of our aircraft: inside its own country, and not one we sell ourselves. Most flights first.
export function routesToFly(world, save, airline, craft, day) {
  const a = airlineOf(world, airline); if (a.kind === 'regional' || craft.seats > world.partnerships.regional.oursMostSeats) return []; const mine = new Set(save.routes.map((r) => r.id));
  return networkOf(world, save, airline, day).filter((r) => { const ends = r.route.split('-').map((x) => airportOf(world, x)); return !mine.has(r.route) && !isAbroad(world, ...ends) && ends[0].country === airportOf(world, save.airline.home).country && distanceKm(...ends, world.astronomy) <= craft.rangeKm && ends.every((e) => e.runways.some((w) => w.lengthM >= craft.runwayM)); }).sort((x, y) => y.flights - x.flights);
}
export const flyingFor = (save, id) => dealsOf(save, 'flying').find((d) => routeId(d.from, d.to) === id);
// What the other airline pays for one of our flights. Flights past the number agreed bring nothing, shared across the week.
export function flightPay(world, save, d, craft) {
  const id = routeId(d.from, d.to), flown = add(save.timetables, (t) => add(t.legs, (x) => (routeId(x.from, x.to) === id ? x.days.length : 0))), { km } = marketFor(world, ...[d.from, d.to].map((x) => airportOf(world, x)));
  return Math.round((flyingPrice(world, { seats: craft.seats, hours: flightHours(km, craft, world.flying), flights: 1, pay: d.pay, ours: true }) / 2) * Math.min(1, flown ? (2 * d.flights) / flown : 1));
}
export const fleetSize = (world, save, airline, day) => add(fleetOf(world, save, airline, day), (x) => x.aircraft);
export const isWeekDay = (since, day) => day > since && !((day - since) % WEEK.length);

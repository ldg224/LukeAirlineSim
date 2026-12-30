// Contracts between two real players. Both games read the same record from the online store (app/online/agreements.js) and work everything else out from it here, so they always agree.
// A record is { ref, slot, version, state, from, to, made, until, over, answered, notice, by, terms }. from is the airline that made the offer and to the one that got it, each called what it is on its card (idFor in sim/players.js).
// state is only what somebody did: offered, signed, declined or withdrawn. Late, running and over follow from the dates (standingOf), so nobody has to be there to write them down.
import { DAY, HOUR, WEEK, localAt, mondayOf, momentOf } from './clock.js';
import { airportOf, routeId } from './demand.js';
import { typeFacts } from './fleet.js';
import { distanceKm, flightHours } from './geo.js';
import { routeCalled } from './living-costs.js';
import { flyingPrice } from './partnerships.js';

const whole = Number.isInteger, within = (x, least, most) => whole(x) && x >= least && x <= most;
export const STATES = ['offered', 'signed', 'declined', 'withdrawn'];
export const isAirline = (id) => typeof id === 'string' && /^[A-Za-z0-9]+-[0-9]+$/.test(id), playerOf = (id) => id.split('-')[0];

// ---- Dates ----
// Midnight as a Monday begins, by the one clock everybody shares.
export const mondayAt = (world, day) => momentOf(day, 0, world.agreements.zone);
// The first Monday that begins at a moment or after it, as a day.
export function mondayAfter(world, ms) { const day = localAt(ms, world.agreements.zone).day, monday = mondayOf(day); return mondayAt(world, monday) >= ms ? monday : monday + WEEK.length; }
// The Mondays an offer made now can begin on. The first is one that is still ahead when the time to answer runs out.
export function startsFrom(world, now) { const { answerDays, terms } = world.agreements, first = mondayAfter(world, now + answerDays * DAY); return Array.from({ length: terms.startsWithin }, (_, i) => first + i * WEEK.length); }
// The latest a contract can end, which is what the store keeps it until.
export const overOf = (world, terms) => mondayAt(world, terms.starts + terms.weeks * WEEK.length);
// When it begins and ends: { begins, ends }, or null for one that was never signed. Notice ends it on a Monday, so there is never part of a week to pay for.
export function spanOf(world, a) {
  if (a.state !== 'signed') return null; const begins = mondayAt(world, a.terms.starts), last = overOf(world, a.terms);
  return { begins, ends: a.notice ? Math.max(begins, Math.min(last, mondayAt(world, mondayAfter(world, a.notice + world.agreements.noticeDays * DAY)))) : last };
}
// Where it stands: offered, late (nobody answered in time), declined, withdrawn, signed (not begun yet), running or over. One that notice ended before its first day is over straight away.
export function standingOf(world, a, now) {
  if (a.state === 'offered') return now > a.until ? 'late' : 'offered'; if (a.state !== 'signed') return a.state;
  const { begins, ends } = spanOf(world, a); return now >= ends || begins >= ends ? 'over' : now >= begins ? 'running' : 'signed';
}
export const isOpen = (world, a, now) => ['offered', 'signed', 'running'].includes(standingOf(world, a, now));
// Whether its place in the store can be used for another one. The rules there say the same.
export const isDone = (world, a, now) => (['declined', 'withdrawn'].includes(a.state) || (a.state === 'offered' && now > a.until) || (a.state === 'signed' && now > (a.notice ? Math.min(a.over, a.notice + 2 * world.agreements.noticeDays * DAY) : a.over) + world.agreements.keptDays * DAY));

// ---- Who does what ----
export const operatorOf = (a) => (a.terms.flier === 'from' ? a.from : a.to), carrierOf = (a) => (a.terms.flier === 'from' ? a.to : a.from), otherOf = (a, me) => (a.from === me ? a.to : a.from);
// An open contract names airports, and whoever flies chooses the routes from them. Whether a route is one of those, and one that people travel.
export const isAnyRoute = (terms) => terms.airports !== undefined;
export function takesRoute(world, terms, id) { const ends = id.split('-'); if (!ends.some((x) => terms.airports.includes(x))) return false; const km = distanceKm(...ends.map((x) => airportOf(world, x)), world.astronomy); return km >= world.partnerships.regional.leastKm && km <= terms.mostKm && Boolean(routeCalled(world, id)); }
// Every route of a contract with what one flight on it pays: [{ route, fee }]. One route is written as route and fee, and a network as routes.
export const routesOf = (terms) => terms.routes ?? [{ route: terms.route, fee: terms.fee }];
const idsOf = (terms) => routesOf(terms).map((x) => routeId(...x.route)), isOnly = (list) => new Set(list).size === list.length;
// What one flight pays on average, if every route gets as many.
export const feeOf = (terms) => { const all = routesOf(terms); return all.reduce((sum, x) => sum + x.fee, 0) / all.length; };
// Two open ones between the same airlines always meet, and one meets every named route from its airports.
const meets = (a, b) => (isAnyRoute(a) ? isAnyRoute(b) || idsOf(b).some((id) => id.split('-').some((x) => a.airports.includes(x))) : isAnyRoute(b) ? meets(b, a) : idsOf(a).some((id) => idsOf(b).includes(id)));
const sameRoute = (a, b) => meets(a.terms, b.terms) && operatorOf(a) === operatorOf(b) && carrierOf(a) === carrierOf(b);
const spansMeet = (world, a, b) => { const [p, q] = [a, b].map((x) => [mondayAt(world, x.terms.starts), overOf(world, x.terms)]); return p[0] < q[1] && q[0] < p[1]; };
// Signed ones that count. Two players can each say yes to the other's offer for the same flying at the same moment: the one signed first counts, on both sides.
export function counted(world, list) {
  const signed = list.filter((a) => a.state === 'signed').sort((a, b) => a.answered - b.answered || (a.ref < b.ref ? -1 : 1)), out = [];
  for (const a of signed) if (!out.some((b) => sameRoute(a, b) && spansMeet(world, a, b))) out.push(a); return out;
}

// ---- Terms ----
// { route: [from, to], flier: 'from' or 'to', type, seats, flights, fee, missed, starts, weeks, opens, shuts }. flights is return trips a week, fee and missed are dollars for one flight, starts is a Monday as a day, and flights leave between the hours opens and shuts.
// A network has routes: [{ route, fee }] in place of route and fee, flights for all of them together, and least, the return trips each of them always gets. missed is one amount for any flight.
// An open one has airports, seats and upTo (the fewest and most seats an aircraft may have), mostKm and pay, the percent of the usual price a flight brings, in place of route, type and fee.
// Only what is known is taken over, because it comes from another player. null when any of it is wrong.
export function readTerms(world, raw) {
  if (raw && isAnyRoute(raw)) return readOpen(world, raw);
  const { terms: rules } = world.agreements, { route, routes, least, flier, type, seats, flights, fee, missed, starts, weeks, opens, shuts } = raw ?? {}, net = routes !== undefined, all = net ? routes : [{ route, fee }];
  const isRoute = (x) => Array.isArray(x) && x.length === 2 && x.every((iata) => typeof iata === 'string' && airportOf(world, iata)) && x[0] !== x[1];
  if (!Array.isArray(all) || (net && (route !== undefined || fee !== undefined || !within(all.length, 2, rules.network.mostRoutes))) || !all.every((x) => isRoute(x?.route) && within(x.fee, 1, rules.mostFee) && canFly(world, type, x.route)) || !isOnly(all.map((x) => routeId(...x.route))) || !['from', 'to'].includes(flier)) return null;
  if (net && (!rules.network.least.includes(least) || least * all.length > flights)) return null;
  if (!within(seats, 1, world.partnerships.regional.oursMostSeats)) return null;
  if (!(net ? rules.network : rules).flights.includes(flights) || !rules.weeks.includes(weeks) || !within(missed, 0, Math.ceil((feeOf({ routes: all }) * rules.missed.most) / 100)) || !whole(starts) || mondayOf(starts) !== starts) return null;
  if (!within(opens, rules.opens, rules.shuts) || !within(shuts, opens + rules.leastHours, rules.shuts)) return null;
  return { ...(net ? { routes: all.map((x) => ({ route: [...x.route], fee: x.fee })), least } : { route: [...route], fee }), flier, type, seats, flights, missed, starts, weeks, opens, shuts };
}
function readOpen(world, { airports, upTo, mostKm, pay, flier, seats, flights, missed, starts, weeks, opens, shuts }) {
  const { terms: rules } = world.agreements, { open } = rules; if (!Array.isArray(airports) || !within(airports.length, 1, open.mostAirports) || !isOnly(airports) || !airports.every((x) => typeof x === 'string' && airportOf(world, x)) || !['from', 'to'].includes(flier)) return null;
  if (!open.seatsFrom.includes(seats) || !open.seatsTo.includes(upTo) || upTo <= seats || !open.mostKm.includes(mostKm) || !within(pay, rules.pay.least, rules.pay.most) || !open.flights.includes(flights) || !rules.weeks.includes(weeks) || !within(missed, 0, rules.mostFee) || !whole(starts) || mondayOf(starts) !== starts) return null;
  if (!within(opens, rules.opens, rules.shuts) || !within(shuts, opens + rules.leastHours, rules.shuts)) return null;
  return { airports: [...airports], flier, seats, upTo, mostKm, pay, flights, missed, starts, weeks, opens, shuts };
}
// One record from the store, or null when it can't be used. at says who may be in it.
export function readAgreement(world, raw) {
  try {
    const { slot, version, state, from, to, made, until, over, answered, notice, by, text } = raw; if (!isAirline(from) || !isAirline(to) || playerOf(from) === playerOf(to) || !STATES.includes(state) || !slot.startsWith(`${playerOf(from)}-`) || ![made, until, over].every(Number.isFinite) || text.length > world.agreements.mostLetters) return null;
    const terms = readTerms(world, JSON.parse(text)); if (!terms) return null;
    // One that starts before the time to answer runs out, or says it is over too early, isn't what the game writes. Its place could be used again while it is still running.
    if (over !== overOf(world, terms) || until > mondayAt(world, terms.starts) || (state === 'signed' && !Number.isFinite(answered)) || (notice !== undefined && (!Number.isFinite(notice) || ![from, to].includes(by)))) return null;
    return { ref: `${slot}.${made}`, slot, version, state, from, to, made, until, over, ...(answered !== undefined && { answered }), ...(notice !== undefined && { notice, by }), terms };
  } catch { return null; }
}
// Types small enough for regional flying that can fly the route.
export function canFly(world, id, route) {
  const type = world.aircraftTypes.types.find((t) => t.id === id); if (!type || type.typicalSeats > world.partnerships.regional.oursMostSeats) return false;
  const facts = typeFacts(world, id), ends = route.map((x) => airportOf(world, x)), km = distanceKm(...ends, world.astronomy); return km >= world.partnerships.regional.leastKm && facts.rangeKm >= km && ends.every((e) => e.runways.some((r) => r.lengthM >= facts.runwayM));
}
export const typesFor = (world, route) => world.aircraftTypes.types.filter((t) => canFly(world, t.id, route)).map((t) => ({ ...typeFacts(world, t.id), id: t.id })).sort((a, b) => a.seats - b.seats);
// The usual price of one flight, and what a share of it comes to.
export function usualFee(world, { route, type, seats }) { const km = distanceKm(...route.map((x) => airportOf(world, x)), world.astronomy); return flyingPrice(world, { seats, hours: flightHours(km, typeFacts(world, type), world.flying), flights: 1, ours: true }) / 2; }
export const percentOf = (amount, percent) => Math.round((amount * percent) / 100);
// What a flight under an open contract pays: by its route and the kind of aircraft, never by one aircraft's own cabin, so both sides come to the same.
export const openFee = (world, terms, id, type) => percentOf(usualFee(world, { route: id.split('-'), type, seats: Math.min(terms.upTo, Math.max(terms.seats, typeFacts(world, type).seats)) }), terms.pay);
// A route and aircraft an open contract could be flown with, to show what it comes to: { route, type, seats, fee }, or null when there is none. The aircraft is the middle one by size, and the route the one nearest to a usual length.
export function exampleOf(world, terms) {
  const { exampleKm } = world.agreements.terms.open, types = world.aircraftTypes.types.map((t) => ({ id: t.id, seats: typeFacts(world, t.id).seats })).filter((t) => t.seats >= terms.seats && t.seats <= terms.upTo).sort((a, b) => a.seats - b.seats || (a.id < b.id ? -1 : 1));
  const away = terms.airports.flatMap((from) => world.airports.filter((x) => x.iata !== from).map((x) => ({ route: [from, x.iata], off: Math.abs(distanceKm(airportOf(world, from), x, world.astronomy) - exampleKm) }))).filter(({ route }) => takesRoute(world, terms, routeId(...route))).sort((a, b) => a.off - b.off);
  const middle = (types.length - 1) / 2; for (const { route } of away) { const type = types.filter((t) => canFly(world, t.id, route)).sort((a, b) => Math.abs(types.indexOf(a) - middle) - Math.abs(types.indexOf(b) - middle))[0]; if (type) return { route, type: type.id, seats: type.seats, fee: openFee(world, terms, routeId(...route), type.id) }; } return null;
}
// What a week comes to if every flight is flown. An open one goes by its example.
export const flightsAWeek = ({ flights }) => 2 * flights, weekOf = (terms, world) => Math.round(flightsAWeek(terms) * (isAnyRoute(terms) ? exampleOf(world, terms)?.fee ?? 0 : feeOf(terms)));

// Why an offer can't be made, or null. list is everything the player has with others, me the airline that asks and to the one that is asked.
// places is the same list with any that can't be read still in it, because they take up a place too.
export function offerProblem(world, list, me, to, terms, now, places = list) {
  if (!isAirline(to) || playerOf(to) === playerOf(me)) return 'self'; if (!readTerms(world, terms)) return 'terms'; if (!startsFrom(world, now).includes(terms.starts)) return 'starts';
  const next = { from: me, to, terms }, open = list.filter((a) => isOpen(world, a, now)); if (open.some((a) => sameRoute(a, next) && spansMeet(world, a, next))) return open.some((a) => sameRoute(a, next) && a.state === 'signed') ? 'have' : 'waiting';
  return freeSlot(world, places, playerOf(me), now) === null ? 'most' : null;
}
// Why an offer can't be accepted, or null.
export function signProblem(world, list, a, now) { if (standingOf(world, a, now) !== 'offered') return 'late'; return list.some((b) => b.ref !== a.ref && b.state === 'signed' && isOpen(world, b, now) && sameRoute(a, b) && spansMeet(world, a, b)) ? 'have' : null; }
// A place in the store for one more: { slot, version }, where version is the one it takes the place of. null when all are in use.
export function freeSlot(world, list, player, now) {
  for (let i = 0; i < world.agreements.slots; i++) { const slot = `${player}-${i}`, had = list.find((a) => a.slot === slot); if (!had || isDone(world, had, now)) return { slot, version: had?.version ?? null }; } return null;
}
export const untilFor = (world, now) => now + world.agreements.answerDays * DAY;
export const hourText = (hour) => new Date(hour * HOUR).toISOString().slice('0000-00-00T'.length, '0000-00-00T00:00'.length);

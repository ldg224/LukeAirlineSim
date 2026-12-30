// Contracts between two real players. Both games read the same record from the online store (app/online/agreements.js) and work everything else out from it here, so they always agree.
// A record is { ref, slot, version, state, from, to, made, until, over, answered, notice, by, terms }. from is the airline that made the offer and to the one that got it, each called what it is on its card (idFor in sim/players.js).
// state is only what somebody did: offered, signed, declined or withdrawn. Late, running and over follow from the dates (standingOf), so nobody has to be there to write them down.
import { DAY, HOUR, WEEK, localAt, mondayOf, momentOf } from './clock.js';
import { airportOf, routeId } from './demand.js';
import { typeFacts } from './fleet.js';
import { distanceKm, flightHours } from './geo.js';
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
const sameRoute = (a, b) => routeId(...a.terms.route) === routeId(...b.terms.route) && operatorOf(a) === operatorOf(b) && carrierOf(a) === carrierOf(b);
const spansMeet = (world, a, b) => { const [p, q] = [a, b].map((x) => [mondayAt(world, x.terms.starts), overOf(world, x.terms)]); return p[0] < q[1] && q[0] < p[1]; };
// Signed ones that count. Two players can each say yes to the other's offer for the same flying at the same moment: the one signed first counts, on both sides.
export function counted(world, list) {
  const signed = list.filter((a) => a.state === 'signed').sort((a, b) => a.answered - b.answered || (a.ref < b.ref ? -1 : 1)), out = [];
  for (const a of signed) if (!out.some((b) => sameRoute(a, b) && spansMeet(world, a, b))) out.push(a); return out;
}

// ---- Terms ----
// { route: [from, to], flier: 'from' or 'to', type, seats, flights, fee, missed, starts, weeks, opens, shuts }. flights is return trips a week, fee and missed are dollars for one flight, starts is a Monday as a day, and flights leave between the hours opens and shuts.
// Only what is known is taken over, because it comes from another player. null when any of it is wrong.
export function readTerms(world, raw) {
  const { terms: rules } = world.agreements, { route, flier, type, seats, flights, fee, missed, starts, weeks, opens, shuts } = raw ?? {};
  if (!Array.isArray(route) || route.length !== 2 || !route.every((x) => typeof x === 'string' && airportOf(world, x)) || route[0] === route[1] || !['from', 'to'].includes(flier)) return null;
  if (!canFly(world, type, route) || !within(seats, 1, world.partnerships.regional.oursMostSeats)) return null;
  if (!rules.flights.includes(flights) || !rules.weeks.includes(weeks) || !within(fee, 1, rules.mostFee) || !within(missed, 0, Math.ceil((fee * rules.missed.most) / 100)) || !whole(starts) || mondayOf(starts) !== starts) return null;
  if (!within(opens, rules.opens, rules.shuts) || !within(shuts, opens + rules.leastHours, rules.shuts)) return null;
  return { route: [...route], flier, type, seats, flights, fee, missed, starts, weeks, opens, shuts };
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
export const flightsAWeek = ({ flights }) => 2 * flights, weekOf = (terms) => flightsAWeek(terms) * terms.fee;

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

// Flights one player's airline makes for another's, under a signed contract (sim/agreements.js). The operator flies them and is paid for each one. The carrier sells their seats, with fares of its own.
// In the operator's game such a flight is one with contract: the ref of the contract, and no seats to sell. Its card says which flights of its week they are, as hired on a leg, and that is where the carrier's game finds them.
// The first flights each way of every week, Monday to Sunday by the date they leave, are the contract's, up to the number agreed. More than that are the operator's own.
// A contract can be for a network of routes. Then the number is for all of them together, and the operator chooses how many go where, except that each route's least flights are kept for it.
import { DAY, WEEK, localAt, momentOf, mondayOf, weekday } from './clock.js';
import { airportOf, routeId } from './demand.js';
import { craftOf, typeOf } from './fleet.js';
import { nextNumber, numbersTaken } from './timetable.js';
import { carrierOf, counted, operatorOf, routesOf, spanOf } from './agreements.js';

const kept = new WeakMap(), MONDAY = 0;
export const dayAt = (world, ms) => localAt(ms, world.agreements.zone).day;
// Every contract of this airline that counts: { a, ref, terms, routes, flies, other, first, last }. routes is [{ id, route, fee }], and id the first one's. first is its first day and last the one after its last. One that never starts isn't here.
export function contractsOf(world, save) {
  const list = save?.agreements?.list, me = save?.living?.me; if (!list?.length || !me) return []; if (kept.get(list)?.me === me) return kept.get(list).all;
  const all = counted(world, list).map((a) => { const { ends } = spanOf(world, a), routes = routesOf(a.terms).map((x) => ({ ...x, id: routeId(...x.route) })), flies = operatorOf(a) === me; return { a, ref: a.ref, terms: a.terms, flies, other: flies ? carrierOf(a) : operatorOf(a), routes, id: routes[0].id, first: a.terms.starts, last: dayAt(world, ends) }; }).filter((c) => c.last > c.first);
  kept.set(list, { me, all }); return all;
}
export const covers = (c, day) => day >= c.first && day < c.last;
export const waysOf = ({ routes }) => routes.flatMap(({ route: [a, b] }) => [[a, b], [b, a]]);
export const isOn = (c, id) => c.routes.some((x) => x.id === id);
// What a flight between two airports pays.
export const feeFor = (c, from, to) => c.routes.find((x) => x.id === routeId(from, to))?.fee ?? 0;
// Out and back are counted apart, over all the routes.
const SIDES = [(route) => route, ([a, b]) => [b, a]], sideOf = (c, from, to) => SIDES.findIndex((way) => c.routes.some((x) => way(x.route)[0] === from && way(x.route)[1] === to));
// Whether an aircraft is the kind that was agreed, and a flight leaves inside the hours that were.
export const suits = (world, { terms }, plane) => !plane.freighter && typeOf(world, plane) === terms.type && craftOf(world, plane).seats >= terms.seats;
export const inHours = ({ terms }, minutes) => minutes >= terms.opens * 60 && minutes <= terms.shuts * 60;
const leaves = (leg, day) => leg.times?.[day] ?? leg.at;
// Which flights of a week are the contract's, out or back: each route's least first, then the earliest of all the others, no more than were agreed. weeks is [{ plane, legs }]. Each is { plane, n, i, r, from }, with i for the weekday and r for which route.
// isIn leaves some out, and gone is how many of each route are used up already. A route without its least leaves those places empty, so flights on another one can't stand in for them.
function chosen(world, c, side, weeks, isIn = () => true, gone = c.routes.map(() => 0)) {
  const least = c.terms.least ?? 0, owed = gone.map((n) => Math.max(0, least - n)), taken = c.routes.map(() => 0), add = (list) => list.reduce((sum, n) => sum + n, 0);
  const all = weeks.filter(({ plane }) => suits(world, c, plane)).flatMap(({ plane, legs, ...week }) => legs.flatMap((x) => { const r = c.routes.findIndex(({ route }) => { const [from, to] = SIDES[side](route); return x.from === from && x.to === to; }); return r < 0 ? [] : x.days.map((d) => ({ plane, n: x.n, i: WEEK.indexOf(d), at: leaves(x, d), r, from: x.from, week })); }))
    .filter((f) => inHours(c, f.at) && isIn(f)).sort((p, q) => p.i - q.i || p.at - q.at || p.n - q.n);
  const kept = new Set(all.filter((f) => taken[f.r]++ < owed[f.r])); return [...kept, ...all.filter((f) => !kept.has(f)).slice(0, Math.max(0, c.terms.flights - add(gone) - add(owed)))];
}
// The contract flights of a normal week: Map of "aircraft number weekday" > contract. on asks for one day's contracts only, otherwise every one that isn't over counts, so that a week can be planned before it starts.
export const keyOf = (aircraft, n, day) => `${aircraft} ${n} ${day}`;
export function normalWeek(world, save, weeks, { on, from = on } = {}) {
  const out = new Map(); for (const c of contractsOf(world, save)) if (c.flies && (on === undefined ? !(c.last <= from) : covers(c, on))) for (const side of SIDES.keys()) for (const f of chosen(world, c, side, weeks)) out.set(keyOf(f.plane.id, f.n, WEEK[f.i]), c); return out;
}
export const weeksOf = (save) => save.timetables.flatMap((t) => { const plane = save.fleet.find((p) => p.id === t.aircraft); return plane ? [{ plane, legs: t.legs }] : []; });
// The contract one flight still to leave is flown under, or null. Flights that have left use up the number too, whatever week they were planned in.
export function contractFor(world, save, { aircraft, n, from, to, day }) {
  for (const c of contractsOf(world, save)) if (c.flies && isOn(c, routeId(from, to)) && covers(c, day)) {
    const monday = mondayOf(day), side = sideOf(c, from, to), gone = save.flights.filter((f) => f.contract === c.ref && f.left && sideOf(c, f.from, f.to) === side && mondayOf(f.day) === monday), known = new Set(gone.map((f) => `${f.number} ${f.day}`)), all = [...save.timetables, ...save.queued];
    const weeks = all.flatMap((t) => { const plane = save.fleet.find((p) => p.id === t.aircraft); return plane ? [{ plane, legs: t.legs, since: t.since, ends: t.cut && save.queued.includes(t) ? Infinity : save.queued.find((q) => q.aircraft === t.aircraft)?.cut ?? Infinity }] : []; });
    const isIn = (f) => { const at = momentOf(monday + f.i, f.at, airportOf(world, f.from).zone); return at >= f.week.since && at < f.week.ends && covers(c, monday + f.i) && at > save.advancedTo - DAY && !known.has(`${f.n} ${monday + f.i}`) && !save.flights.some((x) => x.left && x.number === f.n && x.day === monday + f.i); };
    if (chosen(world, c, side, weeks, isIn, c.routes.map(({ id }) => gone.filter((f) => routeId(f.from, f.to) === id).length)).some((f) => f.plane.id === aircraft && f.n === n && monday + f.i === day)) return c;
  }
  return null;
}
// How many flights a week a plan gives a contract, each way, and why there aren't more: { ways: [n, n], routes: [[n, n]], need, kind }, where routes is the same for each route, and kind is 'type', 'hours', 'least' (a route of a network has fewer than it always gets), 'few' or null.
export function plannedFor(world, save, c) {
  const weeks = weeksOf(save), found = [...SIDES.keys()].map((side) => chosen(world, c, side, weeks)), ways = found.map((x) => x.length), routes = c.routes.map((_, r) => found.map((x) => x.filter((f) => f.r === r).length)), need = c.terms.flights, there = weeks.filter(({ legs }) => legs.some((x) => x.days.length && isOn(c, routeId(x.from, x.to))));
  return { ways, routes, need, kind: ways.every((n) => n >= need) ? null : there.length && !there.some(({ plane }) => suits(world, c, plane)) ? 'type' : there.some(({ plane, legs }) => suits(world, c, plane) && legs.some((x) => isOn(c, routeId(x.from, x.to)) && x.days.some((d) => !inHours(c, leaves(x, d))))) ? 'hours' : routes.flat().some((n) => n < (c.terms.least ?? 0)) ? 'least' : 'few' };
}

// ---- The carrier's side ----
// The flights others make for this airline, one way on one day, as their cards say: [{ c, plane, leg }].
export function hiredFlights(world, save, from, to, day) {
  const id = routeId(from, to), out = []; for (const c of contractsOf(world, save)) if (!c.flies && isOn(c, id) && covers(c, day)) out.push(...hiredLegs(save, c, from, to, day)); return out;
}
export function hiredLegs(save, c, from, to, day) {
  const name = weekday(day), all = (save.living.airlines[c.other]?.planes ?? []).flatMap((plane) => (plane.legs ?? []).filter((leg) => leg.from === from && leg.to === to && leg.hired?.ref === c.ref && leg.hired.days.includes(name) && !plane.off?.some((x) => x.n === leg.n && x.day === day)).map((leg) => ({ c, plane, leg })));
  return all.slice(0, c.terms.flights);
}
// How many of its flights a week go on each route of a contract, there and back, as the operator's card says.
export const givenTo = (save, c) => c.routes.map(({ id }) => (save.living.airlines[c.other]?.planes ?? []).flatMap((p) => p.legs ?? []).reduce((sum, x) => sum + (x.hired?.ref === c.ref && routeId(x.from, x.to) === id ? x.hired.days.length : 0), 0));
// The flights others make for this airline are sold under numbers of its own: { contract: { their number: its number } }, the lowest it isn't using. Each keeps its number for as long as the contract runs.
export function numberHired(world, save) {
  const was = save.agreements.numbers ?? {}, now = {}; for (const c of contractsOf(world, save)) if (!c.flies && c.last > save.living.day && was[c.ref]) now[c.ref] = { ...was[c.ref] };
  const used = numbersTaken({ ...save, agreements: { numbers: now } }); for (const a of save.fleet) used.add(world.flying.emptyNumber + a.id - 1);
  for (const c of contractsOf(world, save)) if (!c.flies && c.last > save.living.day) for (const n of [...new Set((save.living.airlines[c.other]?.planes ?? []).flatMap((p) => (p.legs ?? []).filter((x) => x.hired?.ref === c.ref).map((x) => x.n)))].sort((a, b) => a - b)) if (!now[c.ref]?.[n]) { const next = nextNumber(world, used); used.add(next); (now[c.ref] ??= {})[n] = next; }
  return now;
}

// ---- Week by week ----
// The weeks of a contract that are over by a day: [{ week, from, until }], with week counted from 0.
export function weeksDone(c, day) { const out = []; for (let from = c.first, week = MONDAY; from + WEEK.length < day && from < c.last; from += WEEK.length, week++) out.push({ week, from, until: from + WEEK.length }); return out; }
// What was flown in one, by the operator's own flights: { flown, by }, with by for each route. Never more each way than was agreed.
export function countFlown(world, save, c, { from, until }) {
  const flights = save.flights.filter((f) => f.contract === c.ref && f.landed && f.day >= from && f.day < until), by = c.routes.map(() => 0);
  for (const side of SIDES.keys()) { let left = c.terms.flights; c.routes.forEach(({ route }, r) => { const [a, b] = SIDES[side](route), n = Math.min(left, flights.filter((f) => f.from === a && f.to === b).length); by[r] += n; left -= n; }); } return { flown: by.reduce((sum, n) => sum + n, 0), by };
}
// What the operator says it flew in a week, as { flown, by }, never more than the contract allows, or null when it doesn't add up. A card can come from a changed game.
export function saidFlown(c, said) {
  const need = 2 * c.terms.flights; if (!said) return null; if (c.routes.length === 1) { const flown = Math.min(need, said.flown); return { flown, by: [flown] }; }
  if (said.by?.length !== c.routes.length || said.by.reduce((sum, n) => sum + n, 0) !== said.flown || said.flown > need) return null; return { flown: said.flown, by: said.by };
}
export const feesFor = (c, by) => c.routes.reduce((sum, { fee }, r) => sum + by[r] * fee, 0);
// What this airline sold on others' flights on some days, whole people only: { flights, seats, people }.
export function soldForUs(save, from, until) {
  const out = { flights: 0, seats: 0, people: 0 }; for (const days of Object.values(save.agreements?.sold ?? {})) for (const [day, x] of Object.entries(days)) if (Number(day) >= from && Number(day) < until) for (const key of Object.keys(out)) out[key] += x[key]; return { ...out, people: Math.round(out.people) };
}

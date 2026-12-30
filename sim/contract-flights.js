// Flights one player's airline makes for another's, under a signed contract (sim/agreements.js). The operator flies them and is paid for each one. The carrier sells their seats, with fares of its own.
// In the operator's game such a flight is one with contract: the ref of the contract, and no seats to sell. Its card says which flights of its week they are, as hired on a leg, and that is where the carrier's game finds them.
// The first flights each way of every week, Monday to Sunday by the date they leave, are the contract's, up to the number agreed. More than that are the operator's own.
import { DAY, WEEK, localAt, momentOf, mondayOf, weekday } from './clock.js';
import { airportOf, routeId } from './demand.js';
import { craftOf, typeOf } from './fleet.js';
import { nextNumber, numbersTaken } from './timetable.js';
import { carrierOf, counted, operatorOf, spanOf } from './agreements.js';

const kept = new WeakMap(), MONDAY = 0;
export const dayAt = (world, ms) => localAt(ms, world.agreements.zone).day;
// Every contract of this airline that counts: { a, ref, terms, flies, other, first, last }. first is its first day and last the one after its last. One that never starts isn't here.
export function contractsOf(world, save) {
  const list = save?.agreements?.list, me = save?.living?.me; if (!list?.length || !me) return []; if (kept.get(list)?.me === me) return kept.get(list).all;
  const all = counted(world, list).map((a) => { const { ends } = spanOf(world, a), flies = operatorOf(a) === me; return { a, ref: a.ref, terms: a.terms, flies, other: flies ? carrierOf(a) : operatorOf(a), id: routeId(...a.terms.route), first: a.terms.starts, last: dayAt(world, ends) }; }).filter((c) => c.last > c.first);
  kept.set(list, { me, all }); return all;
}
export const covers = (c, day) => day >= c.first && day < c.last;
export const waysOf = ({ terms: { route: [a, b] } }) => [[a, b], [b, a]];
// Whether an aircraft is the kind that was agreed, and a flight leaves inside the hours that were.
export const suits = (world, { terms }, plane) => !plane.freighter && typeOf(world, plane) === terms.type && craftOf(world, plane).seats >= terms.seats;
export const inHours = ({ terms }, minutes) => minutes >= terms.opens * 60 && minutes <= terms.shuts * 60;
const leaves = (leg, day) => leg.times?.[day] ?? leg.at;
// Which flights of a week are the contract's, one way: the first ones that suit, no more than were agreed. weeks is [{ plane, legs }]. Each is { plane, n, i }, with i for the weekday. isIn leaves some out, and fewer is how many of the number are used up.
function chosen(world, c, [from, to], weeks, isIn = () => true, fewer = 0) {
  return weeks.filter(({ plane }) => suits(world, c, plane)).flatMap(({ plane, legs, ...week }) => legs.filter((x) => x.from === from && x.to === to).flatMap((x) => x.days.map((d) => ({ plane, n: x.n, i: WEEK.indexOf(d), at: leaves(x, d), week }))))
    .filter((f) => inHours(c, f.at) && isIn(f)).sort((p, q) => p.i - q.i || p.at - q.at || p.n - q.n).slice(0, Math.max(0, c.terms.flights - fewer));
}
// The contract flights of a normal week: Map of "aircraft number weekday" > contract. on asks for one day's contracts only, otherwise every one that isn't over counts, so that a week can be planned before it starts.
export const keyOf = (aircraft, n, day) => `${aircraft} ${n} ${day}`;
export function normalWeek(world, save, weeks, { on, from = on } = {}) {
  const out = new Map(); for (const c of contractsOf(world, save)) if (c.flies && (on === undefined ? !(c.last <= from) : covers(c, on))) for (const way of waysOf(c)) for (const f of chosen(world, c, way, weeks)) out.set(keyOf(f.plane.id, f.n, WEEK[f.i]), c); return out;
}
export const weeksOf = (save) => save.timetables.flatMap((t) => { const plane = save.fleet.find((p) => p.id === t.aircraft); return plane ? [{ plane, legs: t.legs }] : []; });
// The contract one flight still to leave is flown under, or null. Flights that have left use up the number too, whatever week they were planned in.
export function contractFor(world, save, { aircraft, n, from, to, day }) {
  for (const c of contractsOf(world, save)) if (c.flies && c.id === routeId(from, to) && covers(c, day)) {
    const monday = mondayOf(day), gone = save.flights.filter((f) => f.contract === c.ref && f.left && f.from === from && mondayOf(f.day) === monday), known = new Set(gone.map((f) => `${f.number} ${f.day}`)), { zone } = airportOf(world, from), all = [...save.timetables, ...save.queued];
    const weeks = all.flatMap((t) => { const plane = save.fleet.find((p) => p.id === t.aircraft); return plane ? [{ plane, legs: t.legs, since: t.since, ends: t.cut && save.queued.includes(t) ? Infinity : save.queued.find((q) => q.aircraft === t.aircraft)?.cut ?? Infinity }] : []; });
    const isIn = (f) => { const at = momentOf(monday + f.i, f.at, zone); return at >= f.week.since && at < f.week.ends && covers(c, monday + f.i) && at > save.advancedTo - DAY && !known.has(`${f.n} ${monday + f.i}`) && !save.flights.some((x) => x.left && x.number === f.n && x.day === monday + f.i); };
    if (chosen(world, c, [from, to], weeks, isIn, gone.length).some((f) => f.plane.id === aircraft && f.n === n && monday + f.i === day)) return c;
  }
  return null;
}
// How many flights a week a plan gives a contract, each way, and why there aren't more: { ways: [n, n], need, kind }, where kind is 'type', 'hours', 'few' or null.
export function plannedFor(world, save, c) {
  const weeks = weeksOf(save), ways = waysOf(c).map((way) => chosen(world, c, way, weeks).length), need = c.terms.flights, there = weeks.filter(({ legs }) => legs.some((x) => x.days.length && routeId(x.from, x.to) === c.id));
  return { ways, need, kind: ways.every((n) => n >= need) ? null : there.length && !there.some(({ plane }) => suits(world, c, plane)) ? 'type' : there.some(({ plane, legs }) => suits(world, c, plane) && legs.some((x) => routeId(x.from, x.to) === c.id && x.days.some((d) => !inHours(c, leaves(x, d))))) ? 'hours' : 'few' };
}

// ---- The carrier's side ----
// The flights others make for this airline, one way on one day, as their cards say: [{ c, plane, leg }].
export function hiredFlights(world, save, from, to, day) {
  const id = routeId(from, to), out = []; for (const c of contractsOf(world, save)) if (!c.flies && c.id === id && covers(c, day)) out.push(...hiredLegs(save, c, from, day)); return out;
}
export function hiredLegs(save, c, from, day) {
  const name = weekday(day), all = (save.living.airlines[c.other]?.planes ?? []).flatMap((plane) => (plane.legs ?? []).filter((leg) => leg.from === from && leg.hired?.ref === c.ref && leg.hired.days.includes(name) && !plane.off?.some((x) => x.n === leg.n && x.day === day)).map((leg) => ({ c, plane, leg })));
  return all.slice(0, c.terms.flights);
}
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
// What was flown in one, by the operator's own flights: never more each way than was agreed.
export function countFlown(world, save, c, { from, until }) {
  const flights = save.flights.filter((f) => f.contract === c.ref && f.landed && f.day >= from && f.day < until), ways = waysOf(c).map(([a]) => Math.min(c.terms.flights, flights.filter((f) => f.from === a).length)); return ways[0] + ways[1];
}
// What this airline sold on others' flights on some days, whole people only: { flights, seats, people }.
export function soldForUs(save, from, until) {
  const out = { flights: 0, seats: 0, people: 0 }; for (const days of Object.values(save.agreements?.sold ?? {})) for (const [day, x] of Object.entries(days)) if (Number(day) >= from && Number(day) < until) for (const key of Object.keys(out)) out[key] += x[key]; return { ...out, people: Math.round(out.people) };
}

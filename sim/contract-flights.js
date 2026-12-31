// Flights one player's airline makes for another's, under a signed contract (sim/agreements.js). The operator flies them and is paid for each one. The carrier sells their seats, with fares of its own.
// In the operator's game such a flight is one with contract: the ref of the contract, and no seats to sell. Its card says which flights of its week they are, as hired on a leg, and that is where the carrier's game finds them.
// The first flights each way of every week, Monday to Sunday by the date they leave, are the contract's, up to the number agreed. More than that are the operator's own.
// A contract can be for a network of routes. Then the number is for all of them together, and the operator chooses how many go where, except that each route's least flights are kept for it.
// An open contract names airports instead: any route from them that isn't too long counts, once it is flown by an aircraft of a size that was agreed.
import { DAY, MINUTE, WEEK, localAt, momentOf, mondayOf, weekday } from './clock.js';
import { airportOf, routeId } from './demand.js';
import { craftOf, typeOf } from './fleet.js';
import { nextNumber, numbersTaken } from './timetable.js';
import { carrierOf, counted, isAnyRoute, openFee, operatorOf, routesOf, spanOf, takesRoute } from './agreements.js';

const kept = new WeakMap(), MONDAY = 0;
export const dayAt = (world, ms) => localAt(ms, world.agreements.zone).day;
// Every contract of this airline that counts: { a, ref, terms, routes, flies, other, first, last }. routes is [{ id, route, fee }], and id the first one's. For an open contract, which has open set, routes are the ones flown now, without a fee, and takes says whether a route is one it allows. first is its first day and last the one after its last. One that never starts isn't here.
export function contractsOf(world, save) {
  const list = save?.agreements?.list, me = save?.living?.me; if (!list?.length || !me) return []; if (kept.get(list)?.me === me) return kept.get(list).all.map((c) => (c.open ? withRoutes(save, c) : c));
  const all = counted(world, list).map((a) => { const { ends } = spanOf(world, a), open = isAnyRoute(a.terms), routes = open ? [] : routesOf(a.terms).map((x) => ({ ...x, id: routeId(...x.route) })), flies = operatorOf(a) === me; return { a, ref: a.ref, terms: a.terms, flies, other: flies ? carrierOf(a) : operatorOf(a), routes, id: routes[0]?.id ?? null, ...(open && { open, takes: remembered((id) => takesRoute(world, a.terms, id)) }), first: a.terms.starts, last: dayAt(world, ends) }; }).filter((c) => c.last > c.first);
  kept.set(list, { me, all }); return all.map((c) => (c.open ? withRoutes(save, c) : c));
}
function remembered(find) { const known = new Map(); return (id) => { if (!known.has(id)) known.set(id, find(id)); return known.get(id); }; }
// What an aircraft of the operator flies for others by its card on a day. next is on the card when that changes: [{ day, part, legs }], each from a Monday until the one after it, and legs are what it flies until the first. part is a week in which one plan takes over from another, so it isn't a normal week, and whole leaves those out.
export const legsFrom = ({ legs = [], next = [] }, day, whole = false) => next.findLast((x) => x.day <= day && !(whole && x.part))?.legs ?? legs;
const under = (save, c, legsOf) => (save.living.airlines[c.other]?.planes ?? []).flatMap((plane) => legsOf(plane).filter((x) => x.hired?.ref === c.ref).map((leg) => ({ plane, leg })));
// Everything it flies under a contract, now or later.
const legsUnder = (save, c) => under(save, c, ({ legs = [], next = [] }) => [...legs, ...next.flatMap((x) => x.legs)]);
// The routes of an open contract are looked up only when somebody asks: the operator's own week, or what its card says.
const withRoutes = (save, c) => ({ ...c, get routes() { const ids = new Set((c.flies ? [...save.timetables, ...(save.queued ?? [])].flatMap((t) => t.legs) : legsUnder(save, c).map((x) => x.leg)).filter((x) => x.days.length).map((x) => routeId(x.from, x.to)).filter(c.takes)); return [...ids].sort().map((id) => { const [a, b] = id.split('-'); return { id, route: sideOf(c, a, b) ? [b, a] : [a, b] }; }); } });
export const covers = (c, day) => day >= c.first && day < c.last;
export const waysOf = ({ routes }) => routes.flatMap(({ route: [a, b] }) => [[a, b], [b, a]]);
export const isOn = (c, id) => (c.open ? c.takes(id) : c.routes.some((x) => x.id === id));
// What a flight between two airports pays. An open contract goes by the type of aircraft too.
export const feeFor = (world, c, from, to, type) => (c.open ? openFee(world, c.terms, routeId(from, to), type) : c.routes.find((x) => x.id === routeId(from, to))?.fee ?? 0);
// Out and back are counted apart, over all the routes.
const SIDES = [(route) => route, ([a, b]) => [b, a]], sideOf = (c, from, to) => (c.open ? outOrBack(c, from, to) : SIDES.findIndex((way) => c.routes.some((x) => way(x.route)[0] === from && way(x.route)[1] === to)));
// Out is away from one of the airports named. Between two of them it is the way the route is called.
function outOrBack({ takes, terms: { airports } }, from, to) { const id = routeId(from, to); return !takes(id) ? -1 : airports.includes(from) && airports.includes(to) ? Number(id.split('-')[0] !== from) : Number(!airports.includes(from)); }
// Whether an aircraft is the kind that was agreed, and a flight leaves inside the hours that were.
export function suits(world, { open, terms }, plane) { if (plane.freighter) return false; const { seats } = craftOf(world, plane); return seats >= terms.seats && (open ? seats <= terms.upTo : typeOf(world, plane) === terms.type); }
export const inHours = ({ terms }, minutes) => minutes >= terms.opens * 60 && minutes <= terms.shuts * 60;
const leaves = (leg, day) => leg.times?.[day] ?? leg.at;
// Which flights of a week are the contract's, out or back: each route's least first, then the earliest of all the others, no more than were agreed. weeks is [{ plane, legs }]. Each is { plane, n, i, r, from }, with i for the weekday and r for which route.
// isIn leaves some out, and gone is how many of each route are used up already. A route without its least leaves those places empty, so flights on another one can't stand in for them.
function chosen(world, c, side, weeks, isIn = () => true, gone = c.routes.map(() => 0)) {
  const { routes } = c, least = c.terms.least ?? 0, owed = gone.map((n) => Math.max(0, least - n)), taken = routes.map(() => 0), add = (list) => list.reduce((sum, n) => sum + n, 0);
  const all = weeks.filter(({ plane }) => suits(world, c, plane)).flatMap(({ plane, legs, ...week }) => legs.flatMap((x) => { const r = routes.findIndex(({ route }) => { const [from, to] = SIDES[side](route); return x.from === from && x.to === to; }); return r < 0 ? [] : x.days.map((d) => ({ plane, n: x.n, i: WEEK.indexOf(d), at: leaves(x, d), r, from: x.from, to: x.to, legs, week })); }))
    .filter((f) => inHours(c, f.at) && isIn(f)).sort((p, q) => p.i - q.i || p.at - q.at || p.n - q.n);
  const kept = new Set(all.filter((f) => taken[f.r]++ < owed[f.r])); return [...kept, ...all.filter((f) => !kept.has(f)).slice(0, Math.max(0, c.terms.flights - add(gone) - add(owed)))];
}
// The contract flights of a normal week: Map of "aircraft number weekday" > contract. on asks for one day's contracts only, otherwise every one that isn't over counts, so that a week can be planned before it starts.
export const keyOf = (aircraft, n, day) => `${aircraft} ${n} ${day}`;
export function normalWeek(world, save, weeks, { on, from = on } = {}) {
  const out = new Map(); for (const c of contractsOf(world, save)) if (c.flies && (on === undefined ? !(c.last <= from) : covers(c, on))) for (const side of SIDES.keys()) for (const f of chosen(world, c, side, weeks)) out.set(keyOf(f.plane.id, f.n, WEEK[f.i]), c); return out;
}
export const weeksOf = (save) => save.timetables.flatMap((t) => { const plane = save.fleet.find((p) => p.id === t.aircraft); return plane ? [{ plane, legs: t.legs }] : []; });
// Every week there is to fly, the ones that wait for their date too. since is when its flights begin, cut the date it waited for, and ends when the aircraft's next one takes over.
const datedWeeks = (save) => { const queued = save.queued ?? []; return [...save.timetables, ...queued].flatMap((t) => { const plane = save.fleet.find((p) => p.id === t.aircraft), waits = queued.includes(t); return plane ? [{ plane, legs: t.legs, since: t.since, cut: waits ? t.cut : -Infinity, ends: waits ? Infinity : queued.find((q) => q.aircraft === t.aircraft)?.cut ?? Infinity }] : []; }); };
const weeksAt = (save, at) => datedWeeks(save).filter((x) => x.cut <= at && at < x.ends);
// One week of a contract by its dates, one way: gone are the flights that have left, which use up the number whatever plan they were in, and picked the ones still to go.
function datedWeek(world, save, c, side, monday) {
  const gone = save.flights.filter((f) => f.contract === c.ref && f.left && sideOf(c, f.from, f.to) === side && mondayOf(f.day) === monday), known = new Set(gone.map((f) => `${f.number} ${f.day}`));
  const isIn = (f) => { const at = momentOf(monday + f.i, f.at, airportOf(world, f.from).zone); return at >= f.week.since && at < f.week.ends && at > save.advancedTo - DAY && !known.has(`${f.n} ${monday + f.i}`) && !save.flights.some((x) => x.left && x.number === f.n && x.day === monday + f.i); };
  return { gone, picked: chosen(world, c, side, datedWeeks(save), isIn, c.open ? [gone.length] : c.routes.map(({ id }) => gone.filter((f) => routeId(f.from, f.to) === id).length)) };
}
// What the contract flights will be when a week with a start date takes over: [{ day, part, flights }], each from a Monday. Any aircraft's can change, because the contract takes the first ones of a week.
// flights are { ref, aircraft, n, from, to, i, at, legs }, with at and no legs for one that has left. The week around a change goes by its dates, and the one after it is a normal week again.
export function laterWeeks(world, save) {
  const mine = contractsOf(world, save).filter((c) => c.flies); if (!mine.length) return []; const { zone } = airportOf(world, save.airline.home), dayOf = (ms) => localAt(ms, zone).day, since = mondayOf(save.living.day - 1);
  // The clocks of two places can be a day apart, so the days beside a change count too.
  const mixed = new Set(datedWeeks(save).flatMap((x) => [x.since, x.cut]).filter(Number.isFinite).flatMap((ms) => [dayOf(ms) - 1, dayOf(ms), dayOf(ms) + 1]).map(mondayOf).filter((day) => day >= since)), days = [...new Set([...mixed].flatMap((day) => [day, day + WEEK.length]))].sort((a, b) => a - b);
  return days.map((day) => { const part = mixed.has(day), weeks = part ? null : weeksAt(save, momentOf(day, 0, zone)), told = (c, f) => ({ ref: c.ref, aircraft: f.plane.id, n: f.n, from: f.from, to: f.to, i: f.i, legs: f.legs });
    return { day, part, flights: mine.filter((c) => c.last > day).flatMap((c) => [...SIDES.keys()].flatMap((side) => { if (!part) return chosen(world, c, side, weeks).map((f) => told(c, f)); const { gone, picked } = datedWeek(world, save, c, side, day); return [...gone.map((f) => ({ ref: c.ref, aircraft: f.aircraft, n: f.number, from: f.from, to: f.to, i: f.day - day, at: localAt(f.plannedLeavesAt, airportOf(world, f.from).zone).minutes, mins: Math.round((f.plannedLandsAt - f.plannedLeavesAt) / MINUTE) })), ...picked.map((f) => told(c, f))]; })) }; });
}
// The contract one flight still to leave is flown under, or null.
export function contractFor(world, save, { aircraft, n, from, to, day }) {
  for (const c of contractsOf(world, save)) if (c.flies && isOn(c, routeId(from, to)) && covers(c, day)) {
    const monday = mondayOf(day); if (datedWeek(world, save, c, sideOf(c, from, to), monday).picked.some((f) => f.plane.id === aircraft && f.n === n && monday + f.i === day)) return c;
  }
  return null;
}
// How many flights a week a plan gives a contract, each way, and why there aren't more: { ways: [n, n], routes: [[n, n]], need, kind }, where routes is the same for each route, and kind is 'type', 'hours', 'least' (a route of a network has fewer than it always gets), 'few' or null.
export function plannedFor(world, save, c, weeks = weeksOf(save)) {
  const found = [...SIDES.keys()].map((side) => chosen(world, c, side, weeks)), ways = found.map((x) => x.length), routes = c.routes.map((_, r) => found.map((x) => x.filter((f) => f.r === r).length)), need = c.terms.flights, there = weeks.filter(({ legs }) => legs.some((x) => x.days.length && isOn(c, routeId(x.from, x.to))));
  return { ways, routes, need, kind: ways.every((n) => n >= need) ? null : there.length && !there.some(({ plane }) => suits(world, c, plane)) ? 'type' : there.some(({ plane, legs }) => suits(world, c, plane) && legs.some((x) => isOn(c, routeId(x.from, x.to)) && x.days.some((d) => !inHours(c, leaves(x, d))))) ? 'hours' : routes.flat().some((n) => n < (c.terms.least ?? 0)) ? 'least' : 'few' };
}
// The same now, and from each date on which a week that waits changes it: [{ at, ...plannedFor }]. The first has no at.
export function plansFor(world, save, c) {
  const cuts = [...new Set((save.queued ?? []).map((q) => q.cut))].filter((at) => dayAt(world, at) < c.last).sort((a, b) => a - b), same = (a, b) => JSON.stringify([a.routes, a.kind]) === JSON.stringify([b.routes, b.kind]);
  return cuts.reduce((list, at) => { const plan = { at, ...plannedFor(world, save, c, weeksAt(save, at)) }; return same(plan, list.at(-1)) ? list : [...list, plan]; }, [plannedFor(world, save, c)]);
}
// The first of those plans with too few flights, or undefined. One that another has replaced by the contract's first day doesn't matter.
export const shortOf = (world, plans, c) => plans.find((x, i) => x.kind && !(plans[i + 1] && dayAt(world, plans[i + 1].at) <= c.first));

// ---- The carrier's side ----
// The flights others make for this airline, one way on one day, as their cards say: [{ c, plane, leg }].
export function hiredFlights(world, save, from, to, day, usual) {
  const id = routeId(from, to), out = []; for (const c of contractsOf(world, save)) if (!c.flies && isOn(c, id) && covers(c, day)) out.push(...hiredLegs(save, c, from, to, day, usual)); return out;
}
// usual is for the figures of a normal week, which go by what flies now, whatever the date. A flight that is only missing because another plan takes over still counts there.
export function hiredLegs(save, c, from, to, day, usual = false) {
  const name = weekday(day), all = under(save, c, (plane) => (usual ? legsFrom(plane, save.living.day, true) : legsFrom(plane, day))).filter(({ plane, leg }) => leg.from === from && leg.to === to && leg.hired.days.includes(name) && ((usual && plane.next?.some((x) => x.day <= day)) || !plane.off?.some((x) => x.n === leg.n && x.day === day))).map((x) => ({ c, ...x }));
  return all.slice(0, c.terms.flights);
}
// Every way that somebody flies for this airline on some day from one until another, as "MEL-SYD".
export const hiredWays = (world, save, from, until) => [...new Set(contractsOf(world, save).filter((c) => !c.flies && c.first < until && c.last > from).flatMap((c) => waysOf(c).map((way) => way.join('-'))))];
// What each route's flights for this airline look like now, by route, so that a change on the operator's card can be seen. People change planes between them and the airline's own flights, so those then sell again.
export function hiredLook(world, save) {
  const out = new Map(); for (const c of contractsOf(world, save)) if (!c.flies) for (const plane of save.living.airlines[c.other]?.planes ?? []) for (const { day, legs } of [{ legs: plane.legs ?? [] }, ...(plane.next ?? [])]) for (const leg of legs) if (leg.hired?.ref === c.ref) { const id = routeId(leg.from, leg.to), all = out.get(id) ?? []; all.push([c.ref, plane.type, plane.cabin, leg, plane.off?.filter((x) => x.n === leg.n) ?? [], ...(day === undefined ? [] : [day])]); out.set(id, all); }
  return new Map([...out].map(([id, all]) => [id, JSON.stringify(all)]));
}
// How many of its flights a week go on each route of a contract, there and back, as the operator's card says. givenLater is the same from each day on which that changes: [{ day, routes }].
export const givenTo = (save, c, day = save.living.day) => c.routes.map(({ id }) => under(save, c, (plane) => legsFrom(plane, day, true)).reduce((sum, { leg: x }) => sum + (routeId(x.from, x.to) === id ? x.hired.days.length : 0), 0));
export const givenLater = (save, c) => [...new Set((save.living.airlines[c.other]?.planes ?? []).flatMap((p) => (p.next ?? []).filter((x) => !x.part && x.day > save.living.day && x.day < c.last).map((x) => x.day)))].sort((a, b) => a - b).map((day) => ({ day: Math.max(day, c.first), routes: givenTo(save, c, day) }));
// The kinds of aircraft that fly under a contract, now or in a week that waits for its date, on one of its routes or on all of them.
export function typesUnder(world, save, c, id) {
  if (!c.open) return [c.terms.type]; const on = (x) => (id ? routeId(x.from, x.to) === id : c.takes(routeId(x.from, x.to)));
  const planes = c.flies ? datedWeeks(save).filter(({ plane, legs }) => suits(world, c, plane) && legs.some((x) => x.days.length && on(x))).map((x) => x.plane) : legsUnder(save, c).filter((x) => on(x.leg)).map((x) => x.plane); return [...new Set(planes.map((p) => typeOf(world, p)))];
}
// The flights others make for this airline are sold under numbers of its own: { contract: { their number: its number } }, the lowest it isn't using. Each keeps its number for as long as the contract runs.
export function numberHired(world, save) {
  const was = save.agreements.numbers ?? {}, now = {}; for (const c of contractsOf(world, save)) if (!c.flies && c.last > save.living.day && was[c.ref]) now[c.ref] = { ...was[c.ref] };
  const used = numbersTaken({ ...save, agreements: { numbers: now } }); for (const a of save.fleet) used.add(world.flying.emptyNumber + a.id - 1);
  for (const c of contractsOf(world, save)) if (!c.flies && c.last > save.living.day) for (const n of [...new Set(legsUnder(save, c).map((x) => x.leg.n))].sort((a, b) => a - b)) if (!now[c.ref]?.[n]) { const next = nextNumber(world, used); used.add(next); (now[c.ref] ??= {})[n] = next; }
  return now;
}

// ---- Week by week ----
// The weeks of a contract that are over by a day: [{ week, from, until }], with week counted from 0.
export function weeksDone(c, day) { const out = []; for (let from = c.first, week = MONDAY; from + WEEK.length < day && from < c.last; from += WEEK.length, week++) out.push({ week, from, until: from + WEEK.length }); return out; }
// What was flown in one, by the operator's own flights: { flown, by }, with by for each route, or { flown, made } for an open contract, with made as [[route, type, flights]]. Never more each way than was agreed.
export function countFlown(world, save, c, { from, until }) {
  const flights = save.flights.filter((f) => f.contract === c.ref && f.landed && f.day >= from && f.day < until); if (c.open) { const made = new Map(); for (const f of flights) { const key = `${routeId(f.from, f.to)} ${f.type}`; made.set(key, (made.get(key) ?? 0) + 1); } return { flown: flights.length, made: [...made].sort(([p], [q]) => (p < q ? -1 : 1)).map(([key, n]) => [...key.split(' '), n]) }; }
  const by = c.routes.map(() => 0);
  for (const side of SIDES.keys()) { let left = c.terms.flights; c.routes.forEach(({ route }, r) => { const [a, b] = SIDES[side](route), n = Math.min(left, flights.filter((f) => f.from === a && f.to === b).length); by[r] += n; left -= n; }); } return { flown: by.reduce((sum, n) => sum + n, 0), by };
}
// What the operator says it flew in a week, as { flown, by }, never more than the contract allows, or null when it doesn't add up. A card can come from a changed game.
export function saidFlown(world, c, said) {
  const need = 2 * c.terms.flights; if (!said) return null; if (c.open) return said.flown <= need && (said.made ?? []).reduce((sum, [,, n]) => sum + n, 0) === said.flown && (said.made ?? []).every(([id, type]) => c.takes(id) && world.aircraftTypes.types.find((t) => t.id === type)?.typicalSeats <= world.partnerships.regional.oursMostSeats) ? { flown: said.flown, made: said.made ?? [] } : null; if (c.routes.length === 1) { const flown = Math.min(need, said.flown); return { flown, by: [flown] }; }
  if (said.by?.length !== c.routes.length || said.by.reduce((sum, n) => sum + n, 0) !== said.flown || said.flown > need) return null; return { flown: said.flown, by: said.by };
}
// Whether something is one line of made, by its shape only.
export const isMade = (x) => { if (!Array.isArray(x)) return false; const [id, type, n, ...more] = x; return typeof id === 'string' && typeof type === 'string' && Number.isInteger(n) && n >= 0 && !more.length; };
export const feesFor = (world, c, { by, made }) => (c.open ? made.reduce((sum, [id, type, n]) => sum + n * openFee(world, c.terms, id, type), 0) : c.routes.reduce((sum, { fee }, r) => sum + by[r] * fee, 0));
// What this airline sold on others' flights on some days, whole people only: { flights, seats, people }.
export function soldForUs(save, from, until) {
  const out = { flights: 0, seats: 0, people: 0 }; for (const days of Object.values(save.agreements?.sold ?? {})) for (const [day, x] of Object.entries(days)) if (Number(day) >= from && Number(day) < until) for (const key of Object.keys(out)) out[key] += x[key]; return { ...out, people: Math.round(out.people) };
}

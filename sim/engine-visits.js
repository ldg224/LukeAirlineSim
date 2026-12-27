// Engines going to the workshop and coming back, spare and hired sets, and what the player does with sets of their own. The aircraft never waits: its engines are changed overnight.
// An aircraft's record in save.maintenance.planes keeps set, the engines on it now. out is its own set while that is in the workshop and another flies in its place: { set, backAt, spare }. visit is the night the engines are changed, and bare is when it was stripped.
// save.maintenance.engines is Engine Storage: the sets the player owns that aren't on an aircraft.
import { DAY, HOUR } from './clock.js';
import { craftOf, typeOf } from './fleet.js';
import { ageOfSet, bodyOfType, engineMake, familyOf, firstSet, fitsOn, isReady, lifeOf, usedOf } from './engines.js';
import { forSale, marketOf, setWorth, stateOf, yearMs } from './aircraft-market.js';
import { ENGINES, enginePrice, hourlyUpkeep, recordOf, stayOf, workOf } from './maintenance.js';
import { soldUntil, stopsOf, weekOf } from './systems/maintenance.js';

const rulesOf = (world) => world.maintenance.engines;
export const spareSets = (save) => save.maintenance.engines;
// What the workshop and the hire come to for one visit. Both are already paid, a little with each flight.
export function visitCost(world, plane) {
  const { life, upkeepShare, hireShare } = rulesOf(world), all = hourlyUpkeep(world, craftOf(world, plane)) * life[bodyOfType(world, typeOf(world, plane))] * upkeepShare; return { all, hire: Math.round(all * hireShare) };
}
// The spare that would fly instead: one of the same make, with the most time left before its own visit.
export function spareFor(world, save, plane, at) {
  const { lookFrom } = rulesOf(world).visit, make = engineMake(world, plane); return spareSets(save).filter((s) => s.make === make && fitsOn(world, s, plane) && isReady(s, at) && usedOf(world, s, at) < lookFrom).sort((a, b) => usedOf(world, a, at) - usedOf(world, b, at) || a.id - b.id)[0] ?? null;
}
export const hiredNow = (save, make) => Object.values(save.maintenance.planes).filter((r) => r.set?.hired && r.set.make === make).length;
// About when an aircraft's own engines go to the workshop, by the hours of its week. Infinity while they are there, and for one that doesn't fly.
export function engineDue(world, save, plane, at, week = weekOf(world, save, plane, at)) {
  const r = recordOf(save, plane), { set } = r; if (!set || r.out) return Infinity; const left = Math.max(0, lifeOf(world, set.type, ageOfSet(world, set, at)) - set.since); return left ? (week.hours ? at + (left / (week.hours / world.leases.rentEveryDays)) * DAY : Infinity) : at;
}

// The time an aircraft stands still, less what other work takes of it.
export const lessWork = (stops, job) => (job ? stops.flatMap((s) => (job.startsAt >= s.until || job.until <= s.from ? [s] : [{ ...s, until: job.startsAt }, { ...s, from: job.until }].filter((x) => x.until > x.from))) : stops);
// The night an aircraft's engines are changed, or null if it is too early to say. The last night long enough before they are due, or the first one after they are back. With none, it is after the last flight on sale, so nobody's booking is lost.
function planVisit(world, save, plane, at) {
  const { visit } = rulesOf(world), r = recordOf(save, plane), back = r.out, ahead = visit.aheadDays * DAY, long = visit.changeHours * HOUR; if (!r.set || (back ? back.backAt > at + ahead : usedOf(world, r.set, at) < visit.lookFrom)) return null;
  const from = back ? Math.max(at, back.backAt) : at, due = back ? from : engineDue(world, save, plane, at), stay = stayOf(world, r); if (due > at + ahead) return null;
  // A medium or big check close by: both are done in one stay.
  if (!back && stay && stay.startsAt > at && stay.startsAt <= due + ahead) { const { name, iata, startsAt, until, resumesAt } = stay; return { kind: ENGINES, withCheck: true, name, iata, startsAt, until, resumesAt }; }
  const sold = soldUntil(world, save, at), last = Math.max(sold, due) + world.maintenance.planDays * DAY + 2 * long, stops = lessWork(stopsOf(world, save, plane, at, last, null), r.job).map((s) => ({ ...s, from: Math.max(s.from, from) })), put = (s, resumesAt) => ({ kind: ENGINES, name: visit.name, iata: s.at, startsAt: s.from, until: s.from + long, resumesAt });
  const fits = stops.filter((s) => s.until - s.from >= long), night = (back ? null : fits.filter((s) => s.from <= due).at(-1)) ?? fits[0]; if (night) return put(night, night.from + long);
  const free = stops.filter((s) => s.until > s.from && s.from >= sold), after = (back ? null : free.filter((s) => s.from <= due).at(-1)) ?? free[0]; return after ? put(after, stops.find((s) => s.at === after.at && s.until >= after.from + long)?.until ?? after.from + long) : null;
}
const inTheWay = (save, plane, v) => save.flights.some((f) => f.aircraft === plane.id && !f.landed && f.plannedLeavesAt < v.until && f.plannedLandsAt > v.startsAt);
// Takes a visit that hasn't started off the plan when it no longer fits: the check it went with has moved, or there is a flight or other work in its time.
export function clearVisit(save, plane, at) {
  const r = recordOf(save, plane), v = r?.visit; if (!v || v.startsAt <= at) return;
  if (v.withCheck ? !workOf(r).some((x) => x.startsAt === v.startsAt && x.until === v.until) : inTheWay(save, plane, v) || workOf(r).some((x) => x.startsAt < v.until && x.until > v.startsAt)) delete r.visit;
}
export function bookVisit(world, save, plane, at) {
  const r = recordOf(save, plane); clearVisit(save, plane, at); if (r.bare || (r.visit && (r.visit.withCheck || r.out || r.visit.startsAt <= at || !stayOf(world, r)))) return;
  // One that has its own night moves into the stay of a big or medium check, if that is close enough.
  const visit = planVisit(world, save, plane, at); if (visit && (!r.visit || visit.withCheck)) r.visit = visit;
}

const store = (save, set, more = {}) => { const { hired: _, readyAt: __, ...kept } = set, mine = save.maintenance; if (kept.id === undefined) kept.id = mine.nextId++; mine.engines = [...mine.engines, { ...kept, ...more }]; }, unstore = (save, set) => { save.maintenance.engines = save.maintenance.engines.filter((s) => s !== set); }, onto = ({ readyAt: _, was: __, ...set }) => set;
// Changes the engines once the night is over. Hiring is already paid for with each flight: a spare of the player's own gives that back, and a third set of a make hired at once costs more.
export function finishVisit(world, save, plane, at, out) {
  const { visit: rules, usualYears } = rulesOf(world), mine = save.maintenance, r = recordOf(save, plane), v = r.visit, { registration } = plane; delete r.visit; let cost = 0;
  if (r.out) { if (r.out.spare) store(save, r.set, { was: registration }); r.set = onto(r.out.set); delete r.out; return; }
  const { hire } = visitCost(world, plane), sent = { ...r.set, since: 0 }, backAt = v.startsAt + rules.days * DAY, spare = backAt <= v.until + DAY ? null : spareFor(world, save, plane, at); let how = 'spare';
  if (backAt <= v.until + DAY) { r.set = sent; cost = -hire; how = 'check'; }
  else if (spare) { unstore(save, spare); r.set = { ...onto(spare), first: false }; cost = -hire; if (plane.bought) store(save, { ...sent, first: false }, { readyAt: backAt, was: registration }); else r.out = { set: sent, backAt, spare: true }; }
  else { cost = hiredNow(save, sent.make) >= rules.cheapHires ? Math.round(hire * (rules.dearTimes - 1)) : 0; how = 'hired'; r.set = { type: sent.type, make: sent.make, built: Math.round(at - usualYears * yearMs(world)), hours: 0, since: 0, first: false, hired: true }; r.out = { set: sent, backAt }; }
  mine.log = [{ at: v.until, paidAt: at, aircraft: plane.id, registration, kind: ENGINES, name: rules.name, cost }, ...mine.log].slice(0, world.maintenance.keepLog);
  if (cost < 0) out.receive('maintenance', -cost, { aircraft: plane.id }); out.tell('engines-away', { registration, until: backAt, how, cost });
}
// An aircraft that leaves takes its own engines with it. A spare that was filling in goes back to storage.
export function keepSpare(world, save, r, registration, at) { if (r?.out?.spare) store(save, r.set, { was: registration, readyAt: at + rulesOf(world).swapHours * HOUR }); }

// What the player does. Why nothing can be done to an aircraft's engines now, or null.
export function cantTouch(world, save, plane, now) {
  const r = recordOf(save, plane); return !plane.bought ? 'leased' : forSale(save, plane.id) ? 'auction' : r.out ? 'away' : plane.readyAt > now || [r.job, r.visit].some((j) => j && j.startsAt <= now && j.until > now) ? 'busy' : null;
}
export const hasWeek = (save, plane) => [...save.timetables, ...save.queued].some((t) => t.aircraft === plane.id && t.legs.length);
// Takes the engines off an aircraft the player owns and has no week for. Flights already sold still go first. It stays where it is, with nothing falling due, until engines go back on.
export function strip(world, save, out, planeId, now) {
  const plane = save.fleet.find((a) => a.id === planeId), mine = save.maintenance, r = recordOf(save, plane), why = r.bare ? 'bare' : cantTouch(world, save, plane, now) ?? (hasWeek(save, plane) ? 'week' : null); if (why) return { problem: { kind: why } };
  const from = Math.max(now, ...save.flights.filter((f) => f.aircraft === planeId && !f.landed).map((f) => f.landsAt)), readyAt = from + rulesOf(world).swapHours * HOUR; store(save, { ...r.set, first: false }, { readyAt, was: plane.registration });
  r.set = null; r.bare = from; r.job = null; delete r.stay; delete r.visit; mine.spares = mine.spares.filter((s) => s.aircraft !== planeId); note(world, plane, { at: now, kind: 'stripped' }); return { readyAt };
}
const note = (world, plane, entry) => { plane.log = [entry, ...(plane.log ?? [])].slice(0, world.fleetWork.keepLog); };
// Puts a set on, and the one that was there into storage. The time an aircraft stood without engines doesn't count towards its checks.
function putOn(world, save, plane, set, from) {
  const r = recordOf(save, plane), readyAt = Math.max(plane.readyAt ?? 0, from + rulesOf(world).swapHours * HOUR); if (r.set) store(save, { ...r.set, first: false }, { readyAt, was: plane.registration });
  if (r.bare) { const stood = Math.max(0, from - r.bare); for (const x of [r.small, r.medium, r.inspect]) if (x) x.at += stood; plane.checkedAt = stateOf(world, plane, from).checkedAt + stood; delete r.bare; }
  r.set = { ...onto(set), first: false }; delete r.visit; if (plane.engines) plane.engines = set.make; plane.readyAt = readyAt; return readyAt;
}
const freeFrom = (save, plane, now) => save.flights.find((f) => f.aircraft === plane.id && f.known && !f.landed)?.landsAt ?? now;
export function fitSet(world, save, out, planeId, setId, now) {
  const plane = save.fleet.find((a) => a.id === planeId), set = spareSets(save).find((s) => s.id === setId), why = cantTouch(world, save, plane, now) ?? (!set || !fitsOn(world, set, plane) ? 'gone' : !isReady(set, now) ? 'coming' : null); if (why) return { problem: { kind: why } };
  unstore(save, set); const readyAt = putOn(world, save, plane, set, freeFrom(save, plane, now)); note(world, plane, { at: now, kind: 'engines-on', years: Math.floor(ageOfSet(world, set, now)) }); return { readyAt };
}
// Another make of engine: a stored set of it if there is one, or else a new one.
export const storedMake = (world, save, plane, make, now) => spareSets(save).filter((s) => s.make === make && fitsOn(world, s, plane) && isReady(s, now)).sort((a, b) => usedOf(world, a, now) - usedOf(world, b, now) || a.id - b.id)[0] ?? null;
export function swapEngines(world, save, out, planeId, make, now) {
  const plane = save.fleet.find((a) => a.id === planeId), type = typeOf(world, plane), why = cantTouch(world, save, plane, now); if (why) return { problem: { kind: why } }; if (!marketOf(world, type).engines.includes(make) || make === plane.engines) return { problem: { kind: 'make' } };
  const stored = storedMake(world, save, plane, make, now), cost = stored ? 0 : enginePrice(world, type); if (!out.canPay(cost)) return { problem: { kind: 'cash', short: cost - save.cash } };
  if (stored) unstore(save, stored); putOn(world, save, plane, stored ?? { type, make, built: now, hours: 0, since: 0 }, freeFrom(save, plane, now)); out.pay('maintenance', cost, { aircraft: plane.id }); return { cost };
}
// Every kind of set that fits something the player has: { type, make, price }, one for each family and make.
export function setsToBuy(world, save) {
  const all = new Map(); for (const plane of save.fleet) { const type = typeOf(world, plane); for (const make of marketOf(world, type).engines) { const key = `${familyOf(world, type)}|${make}`; if (!all.has(key)) all.set(key, { type, make, family: familyOf(world, type), price: enginePrice(world, type) }); } } return [...all.values()];
}
export function buySet(world, save, out, { type, make }, now) {
  const found = setsToBuy(world, save).find((x) => x.type === type && x.make === make); if (!found) return { problem: { kind: 'gone' } }; if (!out.canPay(found.price)) return { problem: { kind: 'cash', short: found.price - save.cash } };
  const readyAt = now + rulesOf(world).arrivesDays * DAY; store(save, { type, make, built: now, hours: 0, since: 0, first: false }, { readyAt }); out.pay('maintenance', found.price, { engines: make }); return { readyAt };
}
export const setPays = (world, set, at) => Math.round(setWorth(world, set.type, ageOfSet(world, set, at)) * rulesOf(world).sellShare);
export function sellSet(world, save, out, id, now) { const set = spareSets(save).find((s) => s.id === id); if (!set || !isReady(set, now)) return { problem: { kind: 'gone' } }; unstore(save, set); out.receive('maintenance', setPays(world, set, now), { family: familyOf(world, set.type) }); return {}; }

// Brings an older save forward: every aircraft gets the engines it must have had, and stored sets from before they had an age count as new.
export function fillEngines(world, save, at) {
  const mine = save.maintenance; mine.nextId ??= 1;
  mine.engines = mine.engines.flatMap(({ family, make, count, ...set }) => (count === undefined ? [{ ...set, make }] : Array.from({ length: count }, () => ({ id: mine.nextId++, type: [...save.fleet.map((a) => typeOf(world, a)), ...world.aircraftTypes.types.map((t) => t.id)].find((t) => familyOf(world, t) === family && marketOf(world, t).engines.includes(make)), make, built: at, hours: 0, since: 0, first: false })))).filter((s) => s.type);
  for (const plane of save.fleet) { const r = mine.planes[plane.id]; if (r && r.set === undefined) mine.planes[plane.id] = { ...r, set: firstSet(world, save, plane, stateOf(world, plane, at).built, at) }; }
}
export const isUsableSet = (world, set) => (set.count === undefined ? world.aircraftTypes.types.some((t) => t.id === set.type) && [set.built, set.hours, set.since].every(Number.isFinite) : Number.isInteger(set.count)) && typeof set.make === 'string';

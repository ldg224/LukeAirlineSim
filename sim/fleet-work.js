// Running the aircraft you have: which are free and when, longer leases, empty flights, new engines, winglets and tanks, and what each one is called.
import { DAY, HOUR, MINUTE } from './clock.js';
import { airportOf } from './demand.js';
import { fuelFor } from './ground.js';
import { isPromised } from './aircraft-deals.js';
import { forSale, leaseEnd, rentOf, stateOf, usedTerms, valueOf, yearMs } from './aircraft-market.js';
import { inOldPaint, paint, typeOf } from './fleet.js';
import { equipmentFor, equipmentOf, equipmentPrice, isUsableEquipment } from './equipment.js';
import { checkRegistration } from './systems/orders.js';
import { cantTouch, storedMake, swapEngines } from './engine-visits.js';
import { enginePrice, makesFor, workOf } from './maintenance.js';

const flownBy = (save, plane) => save.flights.filter((f) => f.aircraft === plane.id && !f.landed);
const note = (world, plane, entry) => { plane.log = [entry, ...(plane.log ?? [])].slice(0, world.fleetWork.keepLog); };

// Where an aircraft stands: working if it has a week to fly, or else free now, soon or later, with the time and place.
export function availabilityOf(world, save, plane, now) {
  const left = flownBy(save, plane).sort((a, b) => a.leavesAt - b.leavesAt), last = left.at(-1), care = save.maintenance?.planes[plane.id], work = [care?.job, care?.visit], at = last?.to ?? plane.at;
  if (save.timetables.some((t) => t.aircraft === plane.id && t.legs.some((x) => x.days.length))) return { state: 'working', at, freeAt: null };
  const freeAt = Math.max(now, last?.landsAt ?? 0, plane.readyAt ?? 0, ...work.map((job) => (job && job.startsAt <= now ? job.until : 0)));
  return { state: care?.bare ? 'bare' : freeAt <= now ? 'now' : freeAt <= now + world.fleetWork.soonDays * DAY ? 'soon' : 'later', at, freeAt };
}

// Is it on its way somewhere empty? That lasts from when it first leaves until it gets there, with any landings for fuel on the way.
export function isFerrying(save, planeId) {
  const list = save.flights.filter((f) => f.aircraft === planeId).sort((a, b) => a.leavesAt - b.leavesAt), i = list.findIndex((f) => !f.landed), empty = (f) => Boolean(f) && !f.seats && !f.freight && !f.contract;
  return empty(list[i]) && (Boolean(list[i].left) || empty(list[i - 1]));
}

// A longer lease: the new end, rent and deposit, all worked out before it is signed.
export function longerLease(world, plane, years, now) {
  const type = typeOf(world, plane), state = stateOf(world, plane, now), value = valueOf(world, type, state.years, state.condition), term = usedTerms(world, { weekly: rentOf(world, type, value, state.years) }).find((t) => t.years === years);
  const from = Math.max(now, leaseEnd(world, plane)), until = Math.round(from + years * yearMs(world)), deposit = Math.max(plane.deposit, term.deposit);
  return { years, until, weekly: term.weekly, deposit, due: deposit - plane.deposit, tooLong: until > now + world.fleetWork.mostYearsAhead * yearMs(world) };
}
export function extendLease(world, save, out, planeId, years, now) {
  const plane = save.fleet.find((a) => a.id === planeId); if (plane.bought || plane.lease?.yearly || plane.lease?.deal) return { problem: { kind: 'owned' } };
  const next = longerLease(world, plane, years, now); if (next.tooLong) return { problem: { kind: 'long' } }; if (next.due && !out.canPay(next.due)) return { problem: { kind: 'cash', short: next.due - save.cash } };
  const lessor = plane.lease?.lessor ?? world.orders.lessors[world.leases.offers.findIndex((o) => o.id === plane.offer)];
  plane.lease = { ...plane.lease, until: next.until, years, lessor }; plane.weekly = next.weekly; plane.deposit = next.deposit; note(world, plane, { at: now, kind: 'extended', until: next.until, weekly: next.weekly }); out.pay('deposits', next.due, { aircraft: plane.id }); return next;
}

// Painting an aircraft that still wears its old colours, with nothing else being done to it. It starts once the aircraft is down.
export function paintJob(world, save, plane, now) {
  const last = save.flights.find((f) => f.aircraft === plane.id && f.known && !f.landed), startsAt = last?.landsAt ?? now, readyAt = startsAt + world.market.repaint.minutes * MINUTE, care = save.maintenance?.planes[plane.id];
  const why = !inOldPaint(plane) ? 'same' : forSale(save, plane.id) || plane.goesBack ? 'leaving' : plane.readyAt > now || [...workOf(care), care?.visit].some((job) => job && job.startsAt < readyAt && job.until > startsAt) ? 'busy' : null;
  return { startsAt, readyAt, why, lost: save.flights.filter((f) => f.aircraft === plane.id && f.seats && !f.known && f.plannedLeavesAt >= startsAt && readyAt > f.plannedLeavesAt + world.flying.cancelled.afterMinutes * MINUTE) };
}
export function paintNow(world, save, out, planeId, now) {
  const plane = save.fleet.find((a) => a.id === planeId), job = paintJob(world, save, plane, now); if (job.why) return { problem: { kind: job.why } };
  plane.toPaint = { startsAt: job.startsAt, wears: plane.wears, ...(plane.wearsDesign !== undefined && { wearsDesign: plane.wearsDesign }) }; paint(plane); plane.readyAt = plane.painting = job.readyAt; note(world, plane, { at: now, kind: 'painted' }); out.chosen(); return { job };
}

// Until the painting starts it can be called off, and the aircraft keeps the paint it came in.
export const paintWaits = (plane, now) => plane.toPaint?.startsAt > now && plane.painting === plane.readyAt;
export function stopPainting(save, out, planeId, now) {
  const plane = save.fleet.find((a) => a.id === planeId); if (!paintWaits(plane, now)) return { problem: { kind: 'started' } };
  const { startsAt: _, ...was } = plane.toPaint; Object.assign(plane, was); delete plane.toPaint; delete plane.painting; plane.readyAt = now; plane.log = plane.log?.filter((x, i, all) => i !== all.findIndex((y) => y.kind === 'painted')); out.chosen(); return {};
}

// Flies an aircraft with no week to another airport, empty.
export function ferry(world, save, out, planeId, to, now) {
  const plane = save.fleet.find((a) => a.id === planeId); if (isPromised(save, plane)) return { problem: { kind: 'promised' } }; if (save.maintenance.planes[planeId]?.bare) return { problem: { kind: 'bare' } }; if (availabilityOf(world, save, plane, now).state === 'working') return { problem: { kind: 'week' } };
  const flight = out.fly(plane.id, to, Math.max(now + world.flying.noticeMinutes * 60 * 1000, plane.readyAt ?? 0)); if (!flight) return { problem: { kind: 'reach' } };
  const cost = Math.round(flight.cost); if (!out.canPay(cost)) return { problem: { kind: 'cash', short: cost - save.cash } }; return { flight, cost };
}

// Engines, winglets and tanks in one visit. ask is { engines, winglets, tanks }. The longest job decides how long it takes.
export function refitQuote(world, save, plane, ask, now) {
  const type = typeOf(world, plane), was = equipmentOf(plane), more = equipmentPrice(world, type, was, ask), swap = ask.engines !== plane.engines && ask.engines !== undefined, stored = swap && Boolean(storedMake(world, save, plane, ask.engines, now));
  const engines = swap && !stored ? enginePrice(world, type) : 0, hours = Math.max(more.hours, swap ? world.maintenance.engines.swapHours : 0), known = save.flights.find((f) => f.aircraft === plane.id && f.known && !f.landed), startsAt = known?.landsAt ?? now, cost = more.cost + engines;
  const stop = plane.lease?.deal ? 'leased' : forSale(save, plane.id) ? 'auction' : swap ? cantTouch(world, save, plane, now) : plane.readyAt > now ? 'busy' : null, why = !hours ? 'same' : stop ?? (cost && cost > save.cash ? 'cash' : null);
  return { swap, stored, engines, equipment: more.cost, cost, hours, readyAt: startsAt + hours * HOUR, why };
}
export function refit(world, save, out, planeId, ask, now) {
  const plane = save.fleet.find((a) => a.id === planeId), type = typeOf(world, plane); if (!isUsableEquipment(world, type, ask) || (ask.winglets === false && plane.winglets)) return { problem: { kind: 'type' } };
  const quote = refitQuote(world, save, plane, ask, now); if (quote.why) return { problem: { kind: quote.why, short: quote.cost - save.cash } };
  if (quote.swap) { const done = swapEngines(world, save, out, planeId, ask.engines, now); if (done.problem) return done; }
  const was = equipmentOf(plane); plane.winglets = ask.winglets; plane.tanks = ask.tanks; plane.readyAt = quote.readyAt; note(world, plane, { at: now, kind: 'refitted', engines: quote.swap ? ask.engines : null, winglets: ask.winglets && !was.winglets, tanks: ask.tanks - was.tanks, cost: quote.cost });
  out.pay('refits', quote.equipment, { aircraft: plane.id, work: 'equipment' }); return quote;
}
export const canRefit = (world, plane) => { const { winglets, tanks } = equipmentFor(world, typeOf(world, plane)); return Boolean(winglets || tanks || makesFor(world, plane).length > 1); };

// A new registration, checked like a first one.
export function rename(world, save, planeId, letters, now) {
  const plane = save.fleet.find((a) => a.id === planeId), prefix = world.registrations.prefixes[airportOf(world, save.airline.home).country], next = prefix + letters; if (next === plane.registration) return {};
  const text = checkRegistration(world, save, letters); if (text) return { problem: { kind: 'letters', text } };
  note(world, plane, { at: now, kind: 'renamed', was: plane.registration, next }); plane.registration = next; return {};
}
// Fleet numbers, such as T7-01. Several aircraft get one each, counting up past any already used.
export function numbersFor(world, save, ids, start, from) {
  const used = new Set(save.fleet.filter((a) => !ids.includes(a.id)).map((a) => a.number)), { numberDigits, numberMax } = world.fleetWork; let n = from;
  return ids.map(() => { let text; do { text = `${start}${String(n).padStart(numberDigits, '0')}`; n += 1; } while (used.has(text)); return text.length > numberMax ? null : text; });
}
export function setNumbers(world, save, ids, start, from) {
  const list = numbersFor(world, save, ids, start, from); if (list.includes(null)) return { problem: { kind: 'length' } };
  ids.forEach((id, i) => { save.fleet.find((a) => a.id === id).number = list[i]; }); return { list };
}
export function setNumber(world, save, id, text) {
  const next = text.trim(); if (next.length > world.fleetWork.numberMax) return { problem: { kind: 'length' } }; if (next && save.fleet.some((a) => a.id !== id && a.number === next)) return { problem: { kind: 'used' } };
  const plane = save.fleet.find((a) => a.id === id); if (next) plane.number = next; else delete plane.number; return {};
}

// Everything that has happened to one aircraft that is worth remembering, newest first, with the money.
export function historyOf(world, save, plane) {
  const list = [...(plane.log ?? [])];
  for (const x of save.maintenance?.log ?? []) if (x.aircraft === plane.id) list.push({ at: x.at, kind: 'work', check: x.kind, name: x.name, cost: x.cost });
  for (const x of save.ledger) if (x.aircraft === plane.id && (x.kind === 'deposit' || x.bill === 'deposits')) list.push({ at: x.at, kind: 'deposit', cost: -x.amount }); else if (x.aircraft === plane.id && x.bill === 'refits' && x.work !== 'equipment') list.push({ at: x.at, kind: 'cabin', cost: -x.amount });
  if (plane.past) { list.push({ at: plane.built, kind: 'built' }); for (const x of plane.past) list.push({ at: x.until, kind: 'before', airline: x.airline }); }
  list.push({ at: plane.leasedAt, kind: 'joined', bought: Boolean(plane.bought), cost: plane.bought?.price ?? 0 });
  const rent = save.ledger.filter((x) => x.aircraft === plane.id && x.bill === 'leases' && x.kind === 'bill'); return { list: list.sort((a, b) => b.at - a.at), rent: { weeks: rent.length, paid: rent.reduce((n, x) => n - x.amount, 0) } };
}
// Can this aircraft fly between two airports, with this equipment? It says how long it takes, what it burns and what stops it.
export function routeCheck(world, craft, trip) {
  const fuelKg = fuelFor(world, craft, trip.km);
  const short = [trip.from, trip.to].find((a) => !a.runways.some((r) => r.lengthM >= craft.runwayM)) ?? null;
  return { km: trip.km, spareKm: craft.rangeKm - trip.km, short, can: trip.km <= craft.rangeKm && !short, ms: trip.ms, fuelKg, eachKg: fuelKg / craft.seats };
}

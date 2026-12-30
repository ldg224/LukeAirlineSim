// Seats, and the cabins fitted to aircraft. What this can plug into is listed at the top of sim/systems.js.
import { forSale } from '../aircraft-market.js';
import { careOf, cleaned, cleaningCost, cleaningOn, feelAgain, flown, hasNoSeats, isUsableCare, isWornOut, startRecord } from '../cabin-care.js';
import { cameOf, craftOf, paint, typeOf } from '../fleet.js';
import { quoteFitting, quoteNewSeats, storeAfter, sellStored, resaleOf, stripped, wearAfter } from '../fitting.js';

// The save keeps store: the seats in storage, as [{ seat, count, wear, from }], favourites: the seats with a heart, by id, and planes: how clean each aircraft is and how worn its seats are (sim/cabin-care.js). Each aircraft keeps its own copy of the cabin fitted to it, so changing a design never changes an aircraft that has it.
export const seats = {
  data: ['refits', 'cabin-care', 'equipment', 'fleet-work', 'freighters'],
  // An airline from before cabins got dirty starts as clean and as worn as today's figures go by, so its flights earn what they did.
  fill: (world, save, mine) => ({ favourites: [], planes: Object.fromEntries(save.fleet.map((plane) => [plane.id, startRecord(world, plane.id)])), ...mine, store: (mine?.store ?? []).map((s) => ({ wear: world.cabinCare.start.stored, ...s })) }),
  usable: ({ cabin }, mine) => Array.isArray(mine.store) && mine.store.every((s) => cabin.seats.some((x) => x.id === s.seat) && Number.isInteger(s.count) && s.count > 0 && (s.wear === undefined || (s.wear >= 0 && s.wear <= 1))) && Object.values(mine.planes ?? {}).every(isUsableCare) && (!mine.favourites || (Array.isArray(mine.favourites) && mine.favourites.every((id) => typeof id === 'string'))),
  problems: ({ cabinCare }, save, { aircraft, legs }) => (legs.length && hasNoSeats(save, aircraft) ? [{ title: cabinCare.noSeats, text: 'This aircraft has no seats. Fit a cabin from its own page first.' }] : []),
  holds: ({ refits, market, cabinCare }, save, plane, flight) => (flight.seats && flight.leavesAt > save.seats?.planes?.[plane.id]?.bare ? { cancel: cabinCare.noSeats } : plane.readyAt > flight.leavesAt ? { until: plane.readyAt, why: plane.painting === plane.readyAt ? market.repaint.why : refits.why } : null),
  landed(world, save, flight) { const plane = flight.seats && save.fleet.find((a) => a.id === flight.aircraft); if (plane) flown(world, save, plane, flight); },
  // Usual cleaning is in what a flight costs already, so only the difference is added.
  costs(world, save, { craft, from, to, hours, empty }) { const level = empty || craft.freight ? null : cleaningOn(world, save, from, to); return level?.aSeat ? { upkeep: cleaningCost(world, level, craft.seats, hours) } : {}; },
  daily(world, save, at, out) { save.seats ??= seats.fill(world, save); for (const plane of save.fleet) if (feelAgain(world, careOf(world, save, plane, at))) { const routes = new Set(save.flights.filter((f) => f.aircraft === plane.id && f.seats && !f.left).map((f) => f.route)); if (routes.size) out.resell(...routes); } },
  changed(world, save, { kind, aircraft }, out) {
    save.seats ??= seats.fill(world, save); if (kind === 'aircraft-left') delete save.seats.planes[aircraft?.id ?? aircraft]; if (kind !== 'aircraft-joined') return;
    const plane = save.fleet.find((a) => a.id === aircraft.id); if (plane) { careOf(world, save, plane, out.at); delete plane.seatWear; }
  },
  notices(world, save) { const worn = save.fleet.filter((a) => !a.freighter && isWornOut(save.seats?.planes?.[a.id])); return !worn.length ? [] : [{ title: worn.length > 1 ? `${worn.length} Aircraft Have Worn-Out Seats` : `${worn[0].registration} Has Worn-Out Seats`, text: 'Passengers mark them down and pay less. New seats are fitted from the Cabin tab.', page: worn.length > 1 ? 'aircraft' : `aircraft/${worn[0].id}/cabin` }]; },
};

// What fitting a design to an aircraft would take, or why it can't be done now. An aircraft that is flying or boarding goes in as soon as it lands.
// fresh puts new seats in the cabin it has, which freshCabin gives.
export const freshCabin = (world, plane) => { const came = cameOf(world, plane); return plane.cabin ?? (came ? { ...came, aircraft: typeOf(world, plane) } : null); };
export function fittingFor(world, save, plane, design, now, fresh = false) {
  const quote = design ? quoteFitting(world, save.seats.store, plane.cabin ?? null, design, cameOf(world, plane), { fresh, bare: hasNoSeats(save, plane.id) }) : quoteNewSeats(world, craftOf(world, plane)), last = save.flights.find((f) => f.aircraft === plane.id && f.known && !f.landed) ?? null, startsAt = last?.landsAt ?? now;
  const why = plane.lease?.deal ? 'rented' : forSale(save, plane.id) ? 'selling' : (design && design.aircraft !== typeOf(world, plane)) || plane.freighter ? 'type' : quote.plan.problems.length ? 'fits' : quote.same ? 'same' : plane.readyAt > now ? 'busy' : quote.total > save.cash ? 'cash' : null;
  return { ...quote, why, last, startsAt, readyAt: startsAt + quote.ms };
}
// For ctx.act('seats', ...): pays, swaps the seats and keeps the aircraft on the ground until the work is done.
export function fitCabin(world, save, out, planeId, design, now, fresh = false) {
  const plane = save.fleet.find((a) => a.id === planeId), job = fittingFor(world, save, plane, design, now, fresh); if (job.why) return { problem: { kind: job.why } };
  const { wear } = careOf(world, save, plane, now), then = wearAfter(save.seats.store, job, wear); save.seats.store = storeAfter(save.seats.store, job, { wear, from: plane.registration }); const r = cleaned(save, plane.id, then); feelAgain(world, r); delete r.bare; if (!fresh) delete r.missing; plane.readyAt = job.readyAt; if (design) { plane.cabin = structuredClone(design); delete plane.cabin.id; } paint(plane);
  out.pay('refits', job.total, { aircraft: plane.id }); out.chosen(); return { job };
}
// What taking seats out would mean, every one or those of one class, or why it can't be done now. The seats a leased aircraft came with belong to its owner.
// Taking every seat out is only for an aircraft with nothing to fly. With one class gone it goes on flying, and whoever had booked those seats is looked after.
export function takingFor(world, save, plane, kind, now) {
  if (!plane.cabin || plane.freighter || plane.lease?.deal) return { why: plane.freighter ? 'type' : 'leased' };
  const quote = stripped(world, plane.cabin, kind), mine = (x) => x.aircraft === plane.id, last = save.flights.find((f) => mine(f) && f.known && !f.landed) ?? null, startsAt = last?.landsAt ?? now, works = [...save.timetables, ...save.queued].some((t) => mine(t) && t.legs.length) || save.flights.some((f) => mine(f) && f.seats && !f.landed);
  const why = hasNoSeats(save, plane.id) ? 'bare' : !quote.count ? 'none' : forSale(save, plane.id) ? 'selling' : plane.goesBack ? 'leaving' : plane.readyAt > now ? 'busy' : !quote.rest && works ? 'week' : quote.total > save.cash ? 'cash' : null;
  return { ...quote, why, last, startsAt, readyAt: startsAt + quote.ms, worth: quote.out.reduce((sum, s) => sum + resaleOf(world, s.seat, s.count, save.seats.planes[plane.id]?.wear), 0) };
}
export function takeSeats(world, save, out, planeId, kind, now) {
  const plane = save.fleet.find((a) => a.id === planeId), job = takingFor(world, save, plane, kind, now); if (job.why) return { problem: { kind: job.why } };
  const r = careOf(world, save, plane, now), { wear } = r, from = plane.registration; save.seats.store = storeAfter(save.seats.store, job, { wear, from }); r.missing = [...(r.missing ?? []), ...job.out.map((s) => ({ ...s, wear }))];
  // The layout stays, so that the same cabin can be put back.
  if (job.rest) plane.cabin = { ...structuredClone(job.rest), name: `${job.rest.name}, Without ${world.cabin.classes.find((c) => c.id === kind).name}` }; else r.bare = now; plane.readyAt = job.readyAt; out.pay('refits', job.total, { aircraft: plane.id }); out.chosen(); return { job };
}
export function sellSeats(world, save, out, seat, count) {
  const { wear } = save.seats.store.find((s) => s.seat === seat) ?? {}, store = sellStored(save.seats.store, seat, count); if (!store) return { problem: { kind: 'count' } };
  save.seats.store = store; const amount = resaleOf(world, seat, count, wear); out.receive('seats', amount, { seat, count }); return { amount };
}
// Puts a heart on a seat, or takes it off.
export const favour = (mine, seat) => { mine.favourites = mine.favourites.includes(seat) ? mine.favourites.filter((id) => id !== seat) : [...mine.favourites, seat]; };

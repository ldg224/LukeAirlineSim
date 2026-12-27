// Seats, and the cabins fitted to aircraft. What this can plug into is listed at the top of sim/systems.js.
import { careOf, cleaned, cleaningCost, cleaningOn, feelAgain, flown, isUsableCare, isWornOut, startRecord } from '../cabin-care.js';
import { cameOf, paint, typeOf } from '../fleet.js';
import { quoteFitting, storeAfter, sellStored, resaleOf, wearAfter } from '../fitting.js';

// The save keeps store: the seats in storage, as [{ seat, count, wear, from }], favourites: the seats with a heart, by id, and planes: how clean each aircraft is and how worn its seats are (sim/cabin-care.js). Each aircraft keeps its own copy of the cabin fitted to it, so changing a design never changes an aircraft that has it.
export const seats = {
  data: ['refits', 'cabin-care', 'equipment', 'fleet-work', 'freighters'],
  // An airline from before cabins got dirty starts as clean and as worn as today's figures go by, so its flights earn what they did.
  fill: (world, save, mine) => ({ favourites: [], planes: Object.fromEntries(save.fleet.map((plane) => [plane.id, startRecord(world)])), ...mine, store: (mine?.store ?? []).map((s) => ({ wear: world.cabinCare.start.wear, ...s })) }),
  usable: ({ cabin }, mine) => Array.isArray(mine.store) && mine.store.every((s) => cabin.seats.some((x) => x.id === s.seat) && Number.isInteger(s.count) && s.count > 0 && (s.wear === undefined || (s.wear >= 0 && s.wear <= 1))) && Object.values(mine.planes ?? {}).every(isUsableCare) && (!mine.favourites || (Array.isArray(mine.favourites) && mine.favourites.every((id) => typeof id === 'string'))),
  holds: ({ refits, market }, save, plane, flight) => (plane.readyAt > flight.leavesAt ? { until: plane.readyAt, why: plane.painting === plane.readyAt ? market.repaint.why : refits.why } : null),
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
// fresh puts new seats in the cabin it has.
export function fittingFor(world, save, plane, design, now, fresh = false) {
  const quote = quoteFitting(world, save.seats.store, plane.cabin ?? null, design, cameOf(world, plane), fresh), last = save.flights.find((f) => f.aircraft === plane.id && f.known && !f.landed) ?? null, startsAt = last?.landsAt ?? now;
  const why = design.aircraft !== typeOf(world, plane) || plane.freighter ? 'type' : quote.plan.problems.length ? 'fits' : quote.same ? 'same' : plane.readyAt > now ? 'busy' : quote.total > save.cash ? 'cash' : null;
  return { ...quote, why, last, startsAt, readyAt: startsAt + quote.ms };
}
// For ctx.act('seats', ...): pays, swaps the seats and keeps the aircraft on the ground until the work is done.
export function fitCabin(world, save, out, planeId, design, now, fresh = false) {
  const plane = save.fleet.find((a) => a.id === planeId), job = fittingFor(world, save, plane, design, now, fresh); if (job.why) return { problem: { kind: job.why } };
  const { wear } = careOf(world, save, plane, now), then = wearAfter(save.seats.store, job, wear); save.seats.store = storeAfter(save.seats.store, job, { wear, from: plane.registration }); feelAgain(world, cleaned(save, plane.id, then)); plane.cabin = structuredClone(design); plane.readyAt = job.readyAt; delete plane.cabin.id; paint(plane);
  out.pay('refits', job.total, { aircraft: plane.id }); out.chosen(); return { job };
}
export function sellSeats(world, save, out, seat, count) {
  const { wear } = save.seats.store.find((s) => s.seat === seat) ?? {}, store = sellStored(save.seats.store, seat, count); if (!store) return { problem: { kind: 'count' } };
  save.seats.store = store; const amount = resaleOf(world, seat, count, wear); out.receive('seats', amount, { seat, count }); return { amount };
}
// Puts a heart on a seat, or takes it off.
export const favour = (mine, seat) => { mine.favourites = mine.favourites.includes(seat) ? mine.favourites.filter((id) => id !== seat) : [...mine.favourites, seat]; };

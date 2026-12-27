// Seats, and the cabins fitted to aircraft. What this can plug into is listed at the top of sim/systems.js.
import { cameOf, paint, typeOf } from '../fleet.js';
import { quoteFitting, storeAfter, sellStored, resaleOf } from '../fitting.js';

// The save keeps store: the seats in storage, as [{ seat, count }], and favourites: the seats with a heart, by id. Each aircraft keeps its own copy of the cabin fitted to it, so changing a design never changes an aircraft that has it.
export const seats = {
  data: ['refits', 'equipment', 'fleet-work', 'freighters'],
  fill: (world, save, mine) => ({ store: [], favourites: [], ...mine }),
  usable: ({ cabin }, mine) => Array.isArray(mine.store) && mine.store.every((s) => cabin.seats.some((x) => x.id === s.seat) && Number.isInteger(s.count) && s.count > 0) && (!mine.favourites || (Array.isArray(mine.favourites) && mine.favourites.every((id) => typeof id === 'string'))),
  holds: ({ refits, market }, save, plane, flight) => (plane.readyAt > flight.leavesAt ? { until: plane.readyAt, why: plane.painting === plane.readyAt ? market.repaint.why : refits.why } : null),
};

// What fitting a design to an aircraft would take, or why it can't be done now. An aircraft that is flying or boarding goes in as soon as it lands.
export function fittingFor(world, save, plane, design, now) {
  const quote = quoteFitting(world, save.seats.store, plane.cabin ?? null, design, cameOf(world, plane)), last = save.flights.find((f) => f.aircraft === plane.id && f.known && !f.landed) ?? null, startsAt = last?.landsAt ?? now;
  const why = design.aircraft !== typeOf(world, plane) || plane.freighter ? 'type' : quote.plan.problems.length ? 'fits' : quote.same ? 'same' : plane.readyAt > now ? 'busy' : quote.total > save.cash ? 'cash' : null;
  return { ...quote, why, last, startsAt, readyAt: startsAt + quote.ms };
}
// For ctx.act('seats', ...): pays, swaps the seats and keeps the aircraft on the ground until the work is done.
export function fitCabin(world, save, out, planeId, design, now) {
  const plane = save.fleet.find((a) => a.id === planeId), job = fittingFor(world, save, plane, design, now); if (job.why) return { problem: { kind: job.why } };
  save.seats.store = storeAfter(save.seats.store, job); plane.cabin = structuredClone(design); plane.readyAt = job.readyAt; delete plane.cabin.id; paint(plane);
  out.pay('refits', job.total, { aircraft: plane.id }); out.chosen(); return { job };
}
export function sellSeats(world, save, out, seat, count) {
  const store = sellStored(save.seats.store, seat, count); if (!store) return { problem: { kind: 'count' } };
  save.seats.store = store; const amount = resaleOf(world, seat, count); out.receive('seats', amount, { seat, count }); return { amount };
}
// Puts a heart on a seat, or takes it off.
export const favour = (mine, seat) => { mine.favourites = mine.favourites.includes(seat) ? mine.favourites.filter((id) => id !== seat) : [...mine.favourites, seat]; };

// Turning an aircraft the player owns into a freighter. The room, weight, price and hours of each type are in data/freighters.json.
// A converted aircraft keeps freighter: { at, price } for good. It has no cabin, and every flight it makes from then on carries freight only.
import { forSale } from './aircraft-market.js';
import { HOUR } from './clock.js';
import { typeOf } from './fleet.js';
import { careOf, hasNoSeats } from './cabin-care.js';
import { storeAfter, stripped } from './fitting.js';
import { availabilityOf } from './fleet-work.js';

export const freighterOf = (world, type) => world.freighters.types[type] ?? null;

// What it would take, or why it can't be done now. Nothing at all while converting isn't offered. An aircraft with a week or a flight still to come has to finish those first.
export function conversionFor(world, save, plane, now) {
  const facts = freighterOf(world, typeOf(world, plane)); if (!world.freighters.offered || !facts || plane.freighter) return null;
  const { state } = availabilityOf(world, save, plane, now), left = save.flights.some((f) => f.aircraft === plane.id && !f.landed), job = save.maintenance?.planes[plane.id]?.job;
  const why = !plane.bought ? 'leased' : forSale(save, plane.id) ? 'auction' : state === 'working' ? 'week' : left ? 'flights' : plane.readyAt > now || (job && job.startsAt < now + facts.hours * HOUR) ? 'busy' : facts.price > save.cash ? 'cash' : null;
  return { ...facts, stored: plane.cabin && !hasNoSeats(save, plane.id) ? stripped(world, plane.cabin).out : [], readyAt: now + facts.hours * HOUR, short: Math.max(0, facts.price - save.cash), why };
}
export function convert(world, save, out, planeId, now) {
  const plane = save.fleet.find((a) => a.id === planeId), job = conversionFor(world, save, plane, now); if (!job) return { problem: { kind: 'type' } }; if (job.why) return { problem: { kind: job.why, short: job.short } };
  if (plane.cabin && !hasNoSeats(save, plane.id)) save.seats.store = storeAfter(save.seats.store, stripped(world, plane.cabin), { wear: careOf(world, save, plane, now).wear, from: plane.registration });
  if (save.seats.planes[plane.id]) { delete save.seats.planes[plane.id].bare; delete save.seats.planes[plane.id].missing; } delete plane.cabin; delete plane.came; plane.freighter = { at: now, price: job.price }; plane.readyAt = job.readyAt;
  plane.log = [{ at: now, kind: 'converted', cost: job.price }, ...(plane.log ?? [])].slice(0, world.fleetWork.keepLog); out.pay('refits', job.price, { aircraft: plane.id, work: 'equipment' }); return job;
}

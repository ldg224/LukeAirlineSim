// Aircraft on order, leases, and aircraft bought and sold. What this can plug into is listed at the top of sim/systems.js.
import { isUsableEquipment } from '../equipment.js';
import { airportOf } from '../demand.js';
import { find } from '../cabin.js';
import { deliveriesOf, leaseEnd, leavingOf, levelNow, newQuote, stillMade, usedOn, usedTerms, yearMs } from '../aircraft-market.js';
import { checkLetters, craftOf, suggestLetters, typeFacts } from '../fleet.js';
import { fullestRange } from '../range.js';
import { isLiving } from '../living.js';
import { isPromised, rentedUnder } from '../aircraft-deals.js';
import { letGo } from './market.js';
import { fitCabin, fittingFor } from './seats.js';
const DAY = 24 * 60 * 60 * 1000;

// The save keeps waiting: new aircraft not handed over yet, line: when each type's maker catches up, and taken: used listings that are gone.
// An aircraft from here has its own type, built, checkedAt, hours, cycles and engines, and either lease { until, years, lessor } or bought { price }.
export const orders = {
  data: ['orders', 'aircraft-market'],
  fill: (world, save, mine) => ({ waiting: [], line: {}, taken: [], nextId: 1, ...mine }),
  usable: (world, mine, save) => ['waiting', 'taken'].every((key) => mine[key] === undefined || Array.isArray(mine[key])) && (mine.waiting ?? []).every((w) => world.aircraftTypes.types.some((t) => t.id === w.type) && [w.dueAt, w.weekly, w.deposit].every(Number.isFinite) && typeof w.registration === 'string' && w.cabin?.aircraft === w.type && isUsableEquipment(world, w.type, w)),
  daily(world, save, at, out) {
    const mine = (save.orders ??= orders.fill(world, save));
    for (const plane of save.fleet) {
      if (plane.bought || plane.lease?.yearly || rentedUnder(plane)) continue;
      const until = leaseEnd(world, plane), days = (until - at) / DAY, { endingDays } = world.orders, about = { aircraft: plane.id, registration: plane.registration, until };
      if (days <= endingDays && days > endingDays - 1) out.tell('lease-ending', about);
      if (days <= 0 && days > -1) out.tell('lease-over', about);
    }
    // A listing that has run out can't come back, so it needn't be remembered.
    const today = Math.floor(at / DAY); if (mine.taken.length && today % world.orders.used.listedDays[1] === 0) { const now = new Set(usedOn(world, { ...save, orders: { ...mine, taken: [] } }, at).map((x) => x.id)); mine.taken = mine.taken.filter((id) => now.has(id)); }
  },
  notices: (world, save, now) => save.fleet.filter((p) => !p.bought && !p.lease?.yearly && !rentedUnder(p) && leaseEnd(world, p) <= now).map((p) => ({ title: 'Lease Over', text: `The lease on ${p.registration} has ended. You can keep it from week to week, or hand it back for nothing.`, page: `aircraft/${p.id}` })),
  // What the airline owns outright, for its accounts.
  owns: (world, save) => save.fleet.filter((a) => a.bought).map((a) => ({ bill: 'aircraft-bought', cost: a.bought.price, at: a.leasedAt, kind: 'aircraft', name: a.registration, aircraft: a.id })),
  tells: {
    delivered: (world, save, note) => ({ title: 'Aircraft Delivered', text: `${note.registration}, your new ${typeFacts(world, note.type).name}, is waiting at ${airportOf(world, save.airline.home).city}.`, page: `aircraft/${note.aircraft}` }),
    'lease-ending': (world, save, note, fmt) => ({ title: 'Lease Ending Soon', text: `The lease on ${note.registration} ends on ${fmt.date(note.until, airportOf(world, save.airline.home).zone)}. After that you can keep it from week to week or hand it back for nothing.`, page: `aircraft/${note.aircraft}` }),
    'lease-over': (world, save, note) => ({ title: 'Lease Over', text: `The lease on ${note.registration} has ended. The rent stays the same until you hand it back.`, page: `aircraft/${note.aircraft}` }),
  },
};

const join = (save, plane) => { const joined = { id: save.nextAircraftId++, ...plane }; save.fleet = [...save.fleet, joined]; return joined; };
// A new aircraft arrives at home at its time.
function handOver(world, save, { id: _, dueAt: __, orderedAt: ___, years, yearly, ...w }, at) {
  return join(save, { ...w, leasedAt: at, built: at, checkedAt: at, hours: 0, cycles: 0, at: save.airline.home, ...(w.bought ? {} : { lease: { until: Math.round(at + years * yearMs(world)), years, ...(yearly ? { yearly } : {}), lessor: w.lessor } }) });
}
// One that was on order comes, whatever time of day it is, and the player is told. Gives the aircraft it is now.
export function arrive(world, save, w, out) {
  save.orders.waiting = save.orders.waiting.filter((x) => x !== w); const plane = handOver(world, save, w, out.at);
  out.tell('delivered', { aircraft: plane.id, registration: plane.registration, type: plane.type }); return plane;
}

const prefixOf = (world, save) => world.registrations.prefixes[airportOf(world, save.airline.home).country];
// Every registration that is used or promised.
const lettersTaken = (save) => [...save.fleet, ...save.orders.waiting];
export const checkRegistration = (world, save, letters) => checkLetters(letters, prefixOf(world, save), world.registrations, lettersTaken(save));
export const nextLetters = (world, save) => suggestLetters(save.airline.icao, prefixOf(world, save), world.registrations, lettersTaken(save));

// For ctx.act('orders', ...). ask is { type, count, finance, years, design, engines, letters, winglets, tanks }. More than one aircraft get the next letters along.
export function orderNew(world, save, out, ask, now) {
  const { type, count, finance, years, design, engines, letters, winglets, tanks } = ask, facts = find(world.aircraftTypes.types, type), rules = world.orders, prefix = prefixOf(world, save), living = isLiving(save);
  if (!stillMade(facts) || !Number.isInteger(count) || count < 1 || count > rules.mostAtOnce || design?.aircraft !== type || !isUsableEquipment(world, type, { winglets, tanks }) || (finance === 'lease' && !living && !rules.leaseNew.years.includes(years))) return { problem: { kind: 'order' } };
  const quote = newQuote(world, { ...ask, level: levelNow(world, save) }, save.seats.store); if (!out.canPay(quote.dueNow)) return { problem: { kind: 'cash', short: quote.dueNow - save.cash } };
  const wrong = checkRegistration(world, save, letters); if (wrong) return { problem: { kind: 'letters', text: wrong } };
  const { days, line } = deliveriesOf(world, save, type, count, now), { id: _, ...cabin } = structuredClone(design), made = []; save.seats.store = quote.leaves; save.orders.line = { ...save.orders.line, [type]: line };
  days.forEach((dueAt, i) => {
    const mine = i ? suggestLetters(letters, prefix, world.registrations, lettersTaken(save)) : letters, order = { id: save.orders.nextId++, type, engines, registration: prefix + mine, cabin: structuredClone(cabin), ...(quote.cabins[i]?.wear ? { seatWear: quote.cabins[i].wear } : {}), orderedAt: now, dueAt, ...(winglets ? { winglets } : {}), ...(tanks ? { tanks } : {}), weekly: quote.weekly, deposit: quote.deposit, ...(finance === 'lease' ? { ...(living ? { years: world.market.rent.years, yearly: true } : { years }), lessor: rules.lessors[(save.orders.nextId + rules.lessors.length) % rules.lessors.length] } : { bought: { price: quote.each } }) };
    if (quote.deposit) out.pay('deposits', quote.deposit, { order: order.id }); else out.pay('aircraft-bought', quote.each, { order: order.id });
    out.pay('refits', quote.cabins[i].total, { order: order.id }); if (quote.equipment) out.pay('refits', quote.equipment, { order: order.id, work: 'equipment' });
    made.push(dueAt <= now ? handOver(world, save, order, now) : (save.orders.waiting = [...save.orders.waiting, order], order));
  });
  return { made, quote };
}
// A listing as the aircraft it would become.
export const planeFrom = (x) => ({ type: x.type, came: x.came, built: x.built, checkedAt: x.checkedAt, hours: x.hours, cycles: x.cycles, engines: x.engines, ...(x.engineBuilt ? { engineBuilt: x.engineBuilt } : {}) });
// How far a used aircraft goes, in kilometres: { now, least, mostSeats }. now is with the cabin it has, and least with the most seats its type can have, so it goes at least that far whatever cabin it gets.
export function rangesOf(world, x) { const craft = { ...craftOf(world, { ...planeFrom(x), id: x.id, ...(x.cabin ? { cabin: x.cabin } : {}) }), type: x.type }; return { now: craft.rangeKm, least: fullestRange(world, craft), mostSeats: find(world.aircraftTypes.types, x.type).mostSeats }; }
// The same listing once it is taken. A bought one brings its seats with it, and a leased one's belong to its owner.
function ownUsed(world, x, finance) { const own = planeFrom(x); if (finance === 'buy') { const { id: _, ...cabin } = structuredClone(find(world.cabin.starts, x.came)); own.cabin = cabin; } return own; }
// What another cabin would take, fitted as soon as a listing is taken: the price and time of any refit.
export const refitUsed = (world, save, x, finance, design, now) => fittingFor(world, save, ownUsed(world, x, finance), design, now);
// Leases or buys one used aircraft. ask is { id, finance, years, letters, design }. design is another cabin to fit straight away.
export function takeUsed(world, save, out, { id, finance, years, letters, design }, now) {
  const x = usedOn(world, save, now).find((u) => u.id === id); if (!x) return { problem: { kind: 'gone' } };
  const term = usedTerms(world, x).find((t) => t.years === years), wrong = checkRegistration(world, save, letters); if (wrong) return { problem: { kind: 'letters', text: wrong } }; if (finance !== 'buy' && !term) return { problem: { kind: 'order' } };
  const due = finance === 'buy' ? x.value : term.deposit, refit = design ? refitUsed(world, save, x, finance, design, now) : null, all = due + (refit?.total ?? 0); if (refit?.why && refit.why !== 'cash') return { problem: { kind: 'cabin' } }; if (!out.canPay(all)) return { problem: { kind: 'cash', short: all - save.cash } };
  const own = ownUsed(world, x, finance);
  const plane = join(save, { ...own, registration: prefixOf(world, save) + letters, leasedAt: now, at: x.at, ...(finance === 'buy' ? { weekly: 0, deposit: 0, bought: { price: x.value, engines: x.engineAdds } } : { weekly: term.weekly, deposit: term.deposit, lease: { until: Math.round(now + years * yearMs(world)), years, lessor: x.lessor } }) });
  save.orders.taken = [...save.orders.taken, x.id]; out.pay(finance === 'buy' ? 'aircraft-bought' : 'deposits', due, { aircraft: plane.id });
  if (refit) { const done = fitCabin(world, save, out, plane.id, design, now); if (done.problem) return done; }
  return { plane };
}
// Leases or buys several listings together, or none of them. They get the next free registrations.
export function takeSeveral(world, save, out, { ids, finance, years }, now) {
  if (!ids.length || ids.length > world.orders.used.mostAtOnce) return { problem: { kind: 'order' } };
  const planes = []; for (const id of ids) { const done = takeUsed(world, save, out, { id, finance, years, letters: nextLetters(world, save) }, now); if (done.problem) return done; planes.push(done.plane); }
  return { planes };
}
// Sells an aircraft you own, or hands back one you lease. Its week stops, and anyone booked on it is looked after by the shared rules.
export function giveUp(world, save, out, planeId, now) {
  const plane = save.fleet.find((a) => a.id === planeId), leaving = leavingOf(world, save, plane, now); if (rentedUnder(plane) || isPromised(save, plane)) return { problem: { kind: 'promised' } }; if (leaving.flying) return { problem: { kind: 'flying' } };
  if (leaving.amount < 0 && !out.canPay(-leaving.amount)) return { problem: { kind: 'cash', short: -leaving.amount - save.cash } };
  letGo(world, save, plane, now); save.fleet = save.fleet.filter((a) => a !== plane);
  if (leaving.kind === 'sell') out.receive('aircraft-sold', leaving.amount, { aircraft: plane.id, registration: plane.registration, cost: plane.bought.price, boughtAt: plane.leasedAt });
  else if (leaving.amount >= 0) out.receive('deposits-back', leaving.amount, { registration: plane.registration, deposit: plane.deposit }); else out.pay('leases', -leaving.amount, { registration: plane.registration, deposit: plane.deposit });
  return { leaving };
}

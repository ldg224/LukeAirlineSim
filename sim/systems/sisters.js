// The player's other airlines. Each is a whole save of its own, and never reads another's. What it knows about them is a short summary: who they are and what they fly in a usual week.
// save.sisters is { others, sent, got, next }. others is a list of { id, name, iata, icao, colour, logo, home, routes, taken, bids }, with routes explained at routesOf. An airline's id is idOf, which never changes.
// Money and aircraft are moved in three steps, each kept before the next: the giver lets go and writes it in sent, the other takes it and writes its number in got, and the giver crosses it off.
// If the game closes in between, the next opening carries on from there (app/sisters.js), so nothing is lost and nothing arrives twice. Both are brought up to the same moment first.
// What this can plug into is listed at the top of sim/systems.js.
import { forSale } from '../aircraft-market.js';
import { airportOf, routeId } from '../demand.js';
import { availabilityOf } from '../fleet-work.js';
import { craftOf } from '../fleet.js';
import { limitFor } from '../rights.js';
import { cabinFare } from '../seating.js';
import { sameWorld } from '../living.js';
import { foundAirline, startOf } from '../airline.js';
import { nextLetters } from './orders.js';

export const idOf = (save) => String(startOf(save));
const add = (list, of) => list.reduce((sum, x) => sum + of(x), 0), clamp = (n, min, max) => Math.min(max, Math.max(min, n));
// What an airline flies in a week, by route: { flights, seats, front, fares, cabins }. flights and seats are both ways together, front is the share of seats in front of Economy, fares has the usual one from each end, and cabins what each cabin it has costs.
function routesOf(world, save) {
  const out = {}, economy = world.cabin.classes.at(-1).id;
  for (const t of save.timetables) {
    const plane = save.fleet.find((a) => a.id === t.aircraft); if (!plane) continue; const craft = craftOf(world, plane); if (!craft.seats) continue; const front = add((craft.cabins ?? []).filter((c) => (c.id ?? c.class) !== economy), (c) => c.seats) / craft.seats;
    for (const leg of t.legs) {
      const id = routeId(leg.from, leg.to), route = save.routes.find((r) => r.id === id); if (!route || !leg.days.length) continue;
      const x = (out[id] ??= { flights: 0, seats: 0, front: 0, fares: Object.fromEntries(route.ends.map((end, i) => [end, route.fares[i]])), cabins: {} }), seats = leg.days.length * craft.seats; x.front = (x.front * x.seats + front * seats) / (x.seats + seats || 1); x.flights += leg.days.length; x.seats += seats;
      for (const kind of (craft.cabins ?? []).filter((c) => c.seats).map((c) => c.id ?? c.class)) x.cabins[kind] = cabinFare(world, save, id, kind, route.fares[0]);
    }
  }
  for (const x of Object.values(out)) x.front = Math.round(x.front * 100) / 100; return out;
}
export function summaryOf(world, save) {
  const { name, iata, icao, colour, logo, home } = save.airline; return { id: idOf(save), name, iata, icao, colour, ...(logo ? { logo } : {}), home, routes: routesOf(world, save), taken: [...save.orders.taken], bids: save.auctions.bids.map((b) => b.id) };
}

// How much two airlines are after the same people on a route, from leastOverlap up to 1.
export function overlapOf({ sisters: rules }, mine, theirs, from) {
  const [a, b] = [mine, theirs].map((x) => x.fares[from]), apart = Math.abs(a - b) / Math.max(a, b) / rules.fareApart + Math.abs(mine.front - theirs.front) / rules.frontApart; return clamp(1 - (1 - rules.leastOverlap) * apart, rules.leastOverlap, 1);
}
// How strongly another airline pulls people on a route, in flights a week at the usual fare.
export const pullOf = (world, theirs, from, usual) => theirs.flights * (usual / theirs.fares[from]) ** world.sisters.farePower;
// The airline as if a week that is only planned were already flown, so it is compared with the others as it would be. With one airline it is the save itself.
export const planned = (save, { aircraft, legs, fares = {} }) => (save.sisters?.others.length ? { ...save, timetables: [...save.timetables.filter((t) => t.aircraft !== aircraft), { aircraft, legs }], routes: [...save.routes.filter((r) => !fares[r.id]), ...Object.entries(fares).map(([id, x]) => ({ ...save.routes.find((r) => r.id === id), id, ...x }))] } : save);
const own = new WeakMap(); export const mineOf = (world, save) => { const key = save.timetables; if (own.get(key)?.routes !== save.routes) own.set(key, { routes: save.routes, week: routesOf(world, save) }); return own.get(key).week; };

export const sisters = {
  data: ['sisters'],
  fill: (world, save, mine) => ({ others: [], sent: [], got: {}, next: 1, ...mine }),
  usable: (world, { others = [], sent = [], got = {}, next = 1 }) => Number.isInteger(next) && Object.values(got).every(Number.isInteger) && Array.isArray(sent) && sent.every((x) => Number.isInteger(x.n) && typeof x.to === 'string' && (Number.isFinite(x.amount) || Boolean(x.moved?.plane))) && Array.isArray(others) && others.length < world.sisters.most
    && others.every((x) => ['id', 'name', 'iata', 'icao', 'home'].every((key) => typeof x[key] === 'string') && Array.isArray(x.taken) && Array.isArray(x.bids) && x.routes && Object.values(x.routes).every((y) => [y.flights, y.seats, y.front, ...Object.values(y.fares), ...Object.values(y.cabins ?? {})].every(Number.isFinite))),
  // On a route another of the player's airlines flies, its flights are rivals too, as far as they are after the same people.
  market(world, save, market, { from, to, at }) {
    if (!save.sisters?.others.length) return market; const id = routeId(from, to), there = save.sisters.others.filter((s) => s.routes[id]); if (!there.length) return market;
    const mine = mineOf(world, save)[id], usual = market.fare(airportOf(world, from), at); return { ...market, flown: true, rivalFlightsAWeek: market.rivalFlightsAWeek + add(there, ({ routes: { [id]: theirs } }) => pullOf(world, theirs, from, usual) * (mine ? overlapOf(world, mine, theirs, from) : 1)) };
  },
};

// Why this airline can't start another one, or null. count is how many the player has now.
export const cantStart = ({ sisters: rules }, save, count) => (count >= rules.most ? { kind: 'most' } : save.fleet.length < rules.needsAircraft ? { kind: 'aircraft', left: rules.needsAircraft - save.fleet.length } : save.cash < rules.leastMove ? { kind: 'cash', short: rules.leastMove - save.cash } : null);
// Can an airline from here have its home there? Only where it could fly between two airports as if it were at home.
export function mayLiveIn(world, home, iata) { const [a, b] = [home, iata].map((x) => airportOf(world, x)), { allowed, why } = limitFor(world, a.country, b, b); return allowed && (why === 'same-country' || why === 'single-market'); }

// What the airline knows about the others, brought up to date. Routes that change go back on sale. What one of them has taken from the Used Market is gone for all of them.
export function learn(save, out, others) {
  const old = save.sisters.others, same = (a, b) => JSON.stringify(a) === JSON.stringify(b), ids = new Set([...old, ...others].flatMap((x) => Object.keys(x.routes))), flown = (list, id) => list.map((x) => x.routes[id]).filter(Boolean).map(({ cabins: _, ...x }) => x);
  const touched = [...ids].filter((id) => !same(flown(old, id), flown(others, id)) && save.routes.some((r) => r.id === id)); save.sisters.others = others; save.orders.taken = [...new Set([...save.orders.taken, ...others.flatMap((x) => x.taken)])]; if (touched.length) out.resell(...touched); return {};
}
// The three steps of a move, each for ctx.act or act in sim/live.js. what is { amount } or { aircraft }, and found is what a new airline is made from, if the money starts one.
export function send(world, save, out, to, { amount, aircraft, found }, now) {
  const mine = save.sisters, note = { n: mine.next, to, at: now, ...(found ? { found } : {}) };
  if (aircraft === undefined) { if (!Number.isInteger(amount) || amount <= 0) return { problem: { kind: 'amount' } }; if (!out.canPay(amount)) return { problem: { kind: 'cash', short: amount - save.cash } }; out.pay('sister-out', amount, { sister: to }); note.amount = amount; }
  else { const done = letGo(world, save, aircraft, now); if (done.problem) return done; note.moved = done.moved; }
  mine.next += 1; mine.sent = [...mine.sent, note]; return { note };
}
export function receive(world, save, out, from, note) {
  const { got } = save.sisters; if ((got[from] ?? 0) >= note.n) return {}; got[from] = note.n;
  if (note.moved) return takeIn(world, save, note.moved); out.receive('sister-in', note.amount, { sister: from }); return {};
}
export function crossOff(save, note) { save.sisters.sent = save.sisters.sent.filter((x) => x.n !== note.n); return {}; }

// Why an aircraft can't move to another airline now, or null.
export function cantMove(world, save, id, now) {
  const plane = save.fleet.find((a) => a.id === id); if (!plane) return { kind: 'gone' }; if (forSale(save, id)) return { kind: 'selling' }; const care = save.maintenance.planes[id]; if (care?.job || care?.stay || care?.visit || care?.out) return { kind: 'check' };
  return save.timetables.some((t) => t.aircraft === id && t.legs.length) || save.queued.some((t) => t.aircraft === id && t.legs.length) || save.flights.some((f) => f.aircraft === id && !f.landed) || !['now', 'bare'].includes(availabilityOf(world, save, plane, now).state) ? { kind: 'busy' } : null;
}
// Takes an aircraft out of one airline, with everything about it that isn't in the fleet: { plane, care, log }.
function letGo(world, save, id, now) {
  const no = cantMove(world, save, id, now); if (no) return { problem: no }; const plane = save.fleet.find((a) => a.id === id), { maintenance: m } = save, care = m.planes[id], log = (m.log ?? []).filter((x) => x.aircraft === id);
  save.fleet = save.fleet.filter((a) => a !== plane); save.timetables = save.timetables.filter((t) => t.aircraft !== id); save.drafts = save.drafts.filter((d) => d.aircraft !== id); save.queued = save.queued.filter((t) => t.aircraft !== id);
  delete m.planes[id]; if (m.log) m.log = m.log.filter((x) => x.aircraft !== id); if (m.spares) m.spares = m.spares.filter((x) => (x.aircraft ?? x) !== id); return { moved: structuredClone({ plane, care, log }) };
}
// Puts it in the other. It gets that airline's next id, and a new registration only if the old one is taken there.
function takeIn(world, save, { plane: { number: _, ...plane }, care, log }) {
  const id = save.nextAircraftId++, clash = [...save.fleet, ...save.orders.waiting].some((a) => a.registration === plane.registration), prefix = world.registrations.prefixes[airportOf(world, save.airline.home).country], joined = { ...plane, id, ...(clash ? { registration: prefix + nextLetters(world, save) } : {}) };
  save.fleet = [...save.fleet, joined]; if (care) save.maintenance.planes[id] = care; if (log.length) save.maintenance.log = [...(save.maintenance.log ?? []), ...log.map((x) => ({ ...x, aircraft: id }))]; return { aircraft: joined };
}
// The new airline, from the note its money was sent with. It lives in the same world as the one that starts it, so other airlines do the same in both. The money is already in it, so the note counts as received.
export function newSister(world, parent, { n, amount, found: { at, ...input } }, version) {
  const save = { ...foundAirline(input, at, { economy: { ...world.economy, startingCash: amount }, version }), seed: parent.seed }; return { ...save, ...sameWorld(world, parent, save), sisters: { others: [], sent: [], got: { [idOf(parent)]: n }, next: 1 } };
}
// Why an airline can't be closed, or null. It has to be empty first, so nothing disappears with it.
export const cantClose = (save) => (save.fleet.length || save.orders.waiting.length ? { kind: 'aircraft' } : save.loans?.list?.length ? { kind: 'loans' } : save.cash < 0 ? { kind: 'debt' } : null);

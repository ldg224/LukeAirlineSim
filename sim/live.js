// Runs the airline forward to any moment. The same save always gives the same result, whether it is brought forward every few seconds or a month at once:
// everything is worked out from what is saved, luck comes from names, and what the player changes is saved at the moment it is changed.
import { MINUTE, DAY, WEEK, weekday, localAt, momentOf } from './clock.js';
import { chance } from './chance.js';
import { airportOf, marketFor, routeId, shareOut } from './demand.js';
import { flightCosts, salesPerPassenger, besidesTicket, airportWeekly, total } from './costs.js';
import { craftOf, plannerFor, flightsBetween, flightsOn, openFrom, settle, check, refMonday } from './timetable.js';
import { serviceOf, effectOn } from './service.js';

const plans = new WeakMap(), markets = new WeakMap();
const remember = (store, world, key, make) => { if (!store.has(world)) store.set(world, new Map()); const known = store.get(world); if (!known.has(key)) known.set(key, make()); return known.get(key); };
const inside = (store, owner, make) => { if (!store.has(owner)) store.set(owner, make()); return store.get(owner); };
// One aircraft's planner. It goes by the airline's service too, because more food takes longer to load.
export function planFor(world, plane, save) {
  const service = serviceOf(world, save), known = inside(inside(plans, world, () => new WeakMap()), service, () => new Map());
  return inside(known, plane.offer, () => { const craft = craftOf(world, plane); return plannerFor(world, craft, (a, b) => effectOn(world, { service }, craft, a, b).foodTimes); });
}
export const marketOf = (world, from, to) => remember(markets, world, routeId(from, to), () => marketFor(world, ...routeId(from, to).split('-').map((c) => airportOf(world, c))));
// The fare one way. byDay holds how many percent more or less a weekday costs than the others.
export const fareOn = (route, from, day) => { const fare = route.fares[route.ends[0] === from ? 0 : 1], more = route.byDay?.[day]; return more ? Math.round(fare * (1 + more / 100)) : fare; };
export const homeZone = (world, save) => airportOf(world, save.airline.home).zone;
export const longEnough = (airport, craft) => airport.runways.some((r) => r.lengthM >= craft.runwayM);
const planeOf = (save, id) => save.fleet.find((a) => a.id === id), windowMs = (world) => world.bookings.openDaysAhead * DAY;
const dateText = (day) => new Date(day * DAY).toISOString().slice(0, 'yyyy-mm-dd'.length);
const waiting = (f) => !f.left;

// How much of a flight's demand has turned up by a moment. It starts when the flight goes on sale, however soon it leaves.
function turnedUp({ bookings: { curve } }, f, ms) {
  const [first] = curve, hours = (1 - Math.min(1, Math.max(0, (ms - f.onSaleAt) / (f.plannedLeavesAt - f.onSaleAt)))) * first.hoursToGo, i = curve.findIndex((p) => p.hoursToGo <= hours);
  const [a, b] = [curve[Math.max(0, i - 1)], curve[i]], share = a === b ? a.share : a.share + ((b.share - a.share) * (a.hoursToGo - hours)) / (a.hoursToGo - b.hoursToGo);
  return (share - first.share) / (1 - first.share);
}
// The other way round: how many hours before it leaves a flight has sold this share of everyone who wants to go.
export function hoursLeftAt({ bookings: { curve } }, share) {
  const [first] = curve, wanted = first.share + share * (1 - first.share), i = curve.findIndex((p) => p.share >= wanted), [a, b] = [curve[Math.max(0, i - 1)], curve[Math.max(0, i)]];
  return a === b ? a.hoursToGo : a.hoursToGo - ((wanted - a.share) / (b.share - a.share)) * (a.hoursToGo - b.hoursToGo);
}
// Passengers and ticket money so far. held is what was already booked when something last changed.
export function bookedBy(world, f, ms) {
  if (!f.seats || f.left) return { sold: f.sold, sales: f.sales ?? 0 };
  const sold = Math.round(Math.min(f.seats, f.held + f.want * Math.max(0, turnedUp(world, f, ms) - turnedUp(world, f, f.since))));
  return { sold, sales: Math.round(f.heldSales + (sold - f.held) * f.each) };
}

// How many people want each of the airline's flights one way on one day, before luck. Every aircraft's timetable counts, because they share the same passengers.
function wantsOn(world, save, from, to, day) {
  const market = marketOf(world, from, to), route = save.routes.find((r) => r.id === routeId(from, to)), mine = [];
  for (const t of save.timetables) {
    if (!t.legs.some((x) => x.from === from && x.to === to)) continue;
    const plan = planFor(world, planeOf(save, t.aircraft), save);
    for (const f of flightsOn(plan, t.legs, day, day)) if (f.from === from && f.to === to && f.leavesAt >= t.since) mine.push({ n: f.n, leaves: localAt(f.leavesAt, f.zones[0]).minutes, lands: localAt(f.landsAt, f.zones[1]).minutes, fare: fareOn(route, from, weekday(day)), pay: effectOn(world, save, plan.craft, from, to).fare, seats: plan.craft.seats, hours: f.hours, at: f.leavesAt });
  }
  // Flights left over from an older timetable that day still carry people.
  for (const f of save.flights) if (f.seats && f.day === day && f.from === from && f.to === to && !mine.some((x) => x.n === f.number)) mine.push({ n: f.number, leaves: localAt(f.plannedLeavesAt, airportOf(world, from).zone).minutes, lands: localAt(f.plannedLandsAt, airportOf(world, to).zone).minutes, fare: f.fare, pay: effectOn(world, save, planFor(world, planeOf(save, f.aircraft), save).craft, from, to).fare, seats: f.seats, hours: planFor(world, planeOf(save, f.aircraft), save).trip(from, to).hours, at: f.plannedLeavesAt });
  if (!mine.length) return new Map();
  const { want } = shareOut(world, market, market.fare(airportOf(world, from), mine[0].at), weekday(day), mine);
  return new Map(mine.map((f, i) => [f.n, want[i]]));
}
function lucky(world, save, f, want) {
  const by = world.demand.flightVariationPercent / 100;
  return Math.min(f.seats, want * (1 + by * (2 * chance(`${save.seed}:${f.id}:demand`, world.chance) - 1)));
}

// Puts flights on sale that leave from one moment until another.
function putOnSale(world, save, timetable, from, until, now, held = new Map()) {
  const plane = planeOf(save, timetable.aircraft), plan = planFor(world, plane, save), made = [];
  for (const o of flightsBetween(plan, timetable.legs, Math.max(from, timetable.since), until)) {
    const id = `${o.n}-${dateText(o.day)}`, route = save.routes.find((r) => r.id === routeId(o.from, o.to)), fare = fareOn(route, o.from, weekday(o.day)), before = held.get(id), seats = plan.craft.seats;
    const kept = before ? Math.min(seats, before.sold) : 0, onSaleAt = before?.onSaleAt ?? Math.max(now, o.leavesAt - windowMs(world));
    made.push({ id, number: o.n, aircraft: plane.id, route: route.id, from: o.from, to: o.to, km: o.km, abroad: o.abroad, day: o.day, plannedLeavesAt: o.leavesAt, plannedLandsAt: o.landsAt, leavesAt: o.leavesAt, landsAt: o.landsAt, lateMinutes: 0,
      onSaleAt, fare, each: salesPerPassenger(world, plan.craft, fare), seats, sold: 0, profit: 0, held: kept, heldSales: before?.sold ? Math.round((before.sales * kept) / before.sold) : 0, since: before ? now : onSaleAt, want: 0 });
  }
  return made;
}
function setWants(world, save, flights) {
  const days = new Map();
  for (const f of flights) {
    if (!f.seats) continue;
    const key = `${f.from}-${f.to}-${f.day}`; if (!days.has(key)) days.set(key, wantsOn(world, save, f.from, f.to, f.day));
    f.want = lucky(world, save, f, days.get(key).get(f.number) ?? 0);
  }
}
const inOrder = (a, b) => a.plannedLeavesAt - b.plannedLeavesAt || a.number - b.number;

// A flight's own delay, before anything the aircraft was late for.
function ownDelay(world, save, f) {
  let at = chance(`${save.seed}:${f.id}:delay`, world.chance);
  const part = world.lateness.ownDelay.find((x) => { if (at < x.share) return true; at -= x.share; return false; }) ?? world.lateness.ownDelay[0];
  return Math.floor(part.fromMinutes + (part.toMinutes - part.fromMinutes) * chance(`${save.seed}:${f.id}:minutes`, world.chance));
}
function learnDelays(world, save, until) {
  const last = new Map();
  for (const f of [...save.flights].sort(inOrder)) {
    const before = last.get(f.aircraft); last.set(f.aircraft, f);
    if (f.known || Math.max(f.onSaleAt, f.plannedLeavesAt - world.lateness.knownMinutesBefore * MINUTE) > until) continue;
    const plan = planFor(world, planeOf(save, f.aircraft), save), trip = plan.trip(f.from, f.to), ready = before && before.to === f.from ? before.landsAt + plan.ground(before, f).minutes * MINUTE : 0;
    f.leavesAt = openFrom(world, trip, Math.max(f.plannedLeavesAt + ownDelay(world, save, f) * MINUTE, ready));
    f.landsAt = f.leavesAt + trip.ms; f.lateMinutes = Math.round((f.leavesAt - f.plannedLeavesAt) / MINUTE); f.known = true;
  }
}

function leave(world, save, f) {
  const plane = planeOf(save, f.aircraft), plan = planFor(world, plane, save), trip = plan.trip(f.from, f.to), { sold, sales } = bookedBy(world, f, f.plannedLeavesAt);
  Object.assign(f, { sold, sales, profit: Math.round(sales + sold * besidesTicket(world, effectOn(world, save, plan.craft, f.from, f.to)) - total(flightCosts(world, plan.craft, { ...trip, leavesAt: f.leavesAt }, sold))), left: true });
  // Rent and airport bills begin with the first flight and come round every week after that.
  const firstBill = (x) => { if (!x.firstFlightAt) { x.firstFlightAt = f.leavesAt; x.billAt = f.leavesAt + world.leases.rentEveryDays * DAY; } };
  firstBill(plane); if (f.seats) for (const code of [f.from, f.to]) firstBill(save.stations.find((x) => x.iata === code));
}
function land(save, f, lines) {
  f.landed = true; planeOf(save, f.aircraft).at = f.to;
  lines.push({ at: f.landsAt, kind: 'flight', amount: f.profit, flight: f.id });
  if (f.seats) { save.milestones.landed = true; if (f.abroad) save.milestones.abroad = true; }
}
function payBills(world, save, until, lines) {
  const every = world.leases.rentEveryDays * DAY;
  for (const plane of save.fleet) for (; plane.billAt <= until; plane.billAt += every) lines.push({ at: plane.billAt, kind: 'bill', bill: 'leases', amount: -plane.weekly, aircraft: plane.id });
  for (const place of save.stations) for (; place.billAt <= until; place.billAt += every) {
    // An airport is only paid for in weeks it was used.
    const used = save.flights.some((f) => f.seats && (f.from === place.iata || f.to === place.iata) && f.leavesAt <= place.billAt && f.leavesAt > place.billAt - every);
    if (used) lines.push({ at: place.billAt, kind: 'bill', bill: 'airports', amount: -airportWeekly(world, airportOf(world, place.iata)), airport: place.iata });
  }
}

// Flights from weeks ago become one line for each route and day, so the save stays small. Whole days only, so it never matters how often this runs.
function tidy(world, save, until) {
  const limit = Math.floor(until / DAY - world.flying.keepDays) * DAY, old = save.flights.filter((f) => f.landed && f.landsAt < limit), dayStart = (ms) => Math.floor(ms / DAY) * DAY;
  if (!old.length) return;
  const days = new Map(save.days.map((d) => [`${d.at}-${d.route}`, { ...d }])), sums = new Map(), rest = [];
  for (const f of old) {
    const at = dayStart(f.landsAt), route = f.route ?? 'none', key = `${at}-${route}`, d = days.get(key) ?? { at, route, flights: 0, seats: 0, sold: 0, late: 0, sales: 0, profit: 0 };
    d.flights += 1; d.seats += f.seats; d.sold += f.sold; d.sales += f.sales ?? 0; d.profit += f.profit; if (f.lateMinutes >= world.flying.lateAfterMinutes) d.late += 1;
    days.set(key, d);
  }
  for (const x of save.ledger) { if (x.kind === 'flight' && x.at < limit) { const at = x.flight ? dayStart(x.at) : x.at; sums.set(at, (sums.get(at) ?? 0) + x.amount); } else rest.push(x); }
  save.days = [...days.values()].sort((a, b) => a.at - b.at || (a.route < b.route ? -1 : 1));
  save.flights = save.flights.filter((f) => !old.includes(f));
  save.ledger = [...rest, ...[...sums].map(([at, amount]) => ({ at, kind: 'flight', amount }))].sort((a, b) => a.at - b.at || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0));
}

const copy = (save) => ({ ...save, fleet: save.fleet.map((a) => ({ ...a })), stations: save.stations.map((x) => ({ ...x })), flights: save.flights.map((f) => ({ ...f })), milestones: { ...save.milestones } });

export function advance(before, until, world) {
  if (until <= before.advancedTo) return before;
  const save = copy(before), lines = [];
  const made = save.timetables.flatMap((t) => putOnSale(world, save, t, save.advancedTo + windowMs(world), until + windowMs(world), 0)).sort(inOrder);
  setWants(world, save, made); save.flights.push(...made);
  learnDelays(world, save, until);
  save.flights.filter((f) => !f.left && f.known && f.leavesAt <= until).sort((a, b) => a.leavesAt - b.leavesAt).forEach((f) => leave(world, save, f));
  save.flights.filter((f) => f.left && !f.landed && f.landsAt <= until).sort((a, b) => a.landsAt - b.landsAt).forEach((f) => land(save, f, lines));
  payBills(world, save, until, lines);
  if (lines.length) {
    const name = (x) => `${x.kind}${x.bill ?? ''}${x.flight ?? x.airport ?? x.aircraft}`;
    save.ledger = [...save.ledger, ...lines.sort((a, b) => a.at - b.at || (name(a) < name(b) ? -1 : 1))]; save.cash += lines.reduce((sum, x) => sum + x.amount, 0);
  }
  tidy(world, save, until); save.advancedTo = until;
  return save;
}

// When a new week can begin: today's flights stay as they are, and the new times start from the first flight that leaves from where the aircraft will be.
// empty is a flight without passengers to get it there, if none of its new flights leave from where it is.
export function startOf(world, save, plane, legs, clock) {
  // A clock that has been put back can't undo flights that have already left.
  const now = Math.max(clock, save.advancedTo);
  const plan = planFor(world, plane, save), { craft } = plan, zone = homeZone(world, save), mine = save.flights.filter((f) => f.aircraft === plane.id && !f.landed).sort(inOrder), midnight = momentOf(localAt(now, zone).day + 1, 0, zone);
  const stay = mine.filter((f) => f.left || f.plannedLeavesAt < midnight), last = stay.at(-1), cut = stay.length ? midnight : now, place = last?.to ?? plane.at;
  const soonest = Math.max(now + world.flying.noticeMinutes * MINUTE, stay.length ? midnight : 0), after = (from, landed, next) => landed + plan.ground(from, next).minutes * MINUTE;
  const soon = flightsBetween(plan, legs, soonest, soonest + 2 * WEEK.length * DAY), here = soon.find((o) => o.from === place && (!last || o.leavesAt >= after(last, last.plannedLandsAt, o)));
  if (here) return { at: here.leavesAt, first: here, cut, place, empty: null };
  let problem = { problem: 'none' };
  for (const o of soon) {
    const trip = plan.trip(place, o.from), leavesAt = openFrom(world, trip, last ? Math.max(soonest, after(last, last.plannedLandsAt, { from: place, to: o.from })) : soonest);
    if (trip.km > craft.rangeKm || !longEnough(trip.to, craft)) { problem = { problem: 'range', to: o.from, km: trip.km }; continue; }
    const lands = leavesAt + trip.ms;
    if (after({ from: place, to: o.from }, lands, o) <= o.leavesAt) return { at: o.leavesAt, first: o, cut, place, empty: { from: place, to: o.from, km: trip.km, leavesAt, landsAt: lands, cost: Math.round(total(flightCosts(world, craft, { ...trip, leavesAt }, 0))) } };
  }
  return { ...problem, cut, place };
}

// Whoever has booked keeps their seat and price. Everyone else sees the fare as it is now.
function sellAgain(world, save, f, now) {
  const { sold, sales } = bookedBy(world, f, now), plan = planFor(world, planeOf(save, f.aircraft), save), fare = fareOn(save.routes.find((r) => r.id === f.route), f.from, weekday(f.day));
  Object.assign(f, { held: sold, heldSales: sales, since: Math.max(now, f.onSaleAt), fare, each: salesPerPassenger(world, plan.craft, fare) });
}

// Starts a week for one aircraft, or changes the one it has. fares are by route. People who have booked keep their seat on the same flight number that day.
export function startWeek(before, { aircraft, legs, fares }, clock, world) {
  const now = Math.max(clock, before.advancedTo);
  const save = copy(advance(before, now, world)), plane = planeOf(save, aircraft), start = legs.length ? startOf(world, save, plane, legs, now) : { cut: startOf(world, save, plane, legs, now).cut };
  if (start.problem) return { save: before, problem: start.problem };
  const going = save.flights.filter((f) => f.aircraft === aircraft && !f.left && f.plannedLeavesAt >= start.cut), held = new Map(going.map((f) => [f.id, { ...bookedBy(world, f, now), onSaleAt: f.onSaleAt }]));
  save.flights = save.flights.filter((f) => !going.includes(f));
  const priced = ({ byDay, ...r }, { byDay: days, ...x }) => ({ ...r, fares: r.ends.map((iata) => fareOn(x, iata)), ...(days && Object.keys(days).length ? { byDay: { ...days } } : {}) });
  save.routes = save.routes.map((r) => (fares[r.id] ? priced(r, fares[r.id]) : r));
  for (const x of legs) {
    const id = routeId(x.from, x.to); if (!save.routes.some((r) => r.id === id)) save.routes = [...save.routes, priced({ id, ends: fares[id].ends, openedAt: now }, fares[id])];
    for (const iata of [x.from, x.to]) if (!save.stations.some((p) => p.iata === iata)) save.stations.push({ iata, openedAt: now });
  }
  const timetable = legs.length ? { aircraft, legs: legs.map((x) => ({ ...x })), since: start.at } : null;
  save.timetables = [...save.timetables.filter((t) => t.aircraft !== aircraft), ...(timetable ? [timetable] : [])].sort((a, b) => a.aircraft - b.aircraft);
  if (start.empty) {
    const { from, to, km, leavesAt, landsAt } = start.empty, number = world.flying.emptyNumber + aircraft - 1;
    save.flights.push({ id: `${number}-${leavesAt}`, number, aircraft, from, to, km, plannedLeavesAt: leavesAt, plannedLandsAt: landsAt, leavesAt, landsAt, lateMinutes: 0, onSaleAt: now, seats: 0, sold: 0, sales: 0, profit: 0 });
  }
  const made = timetable ? putOnSale(world, save, timetable, now, now + windowMs(world), now, held) : [];
  // The airline's other flights on these routes win or lose passengers too, and new fares only count for people who haven't booked.
  const touched = new Set([...going.map((f) => f.route), ...made.map((f) => f.route), ...Object.keys(fares)]), others = save.flights.filter((f) => f.seats && waiting(f) && touched.has(f.route));
  others.forEach((f) => sellAgain(world, save, f, now)); save.flights = [...save.flights, ...made].sort(inOrder); setWants(world, save, [...others, ...made]);
  if (made.length) save.milestones.route = true;
  return { save, start };
}

// Every aircraft's week with another service. Turnarounds can get longer or shorter, so flights that wait for the aircraft move to their new times.
// problem is the first week that worked before and would not any more.
export function weeksWith(world, save, service, now) {
  const next = { ...save, service }, monday = refMonday(now), timetables = [];
  for (const t of save.timetables) {
    const plane = planeOf(save, t.aircraft), plan = planFor(world, plane, next), legs = settle(plan, t.legs, monday), [problem] = check(plan, legs, now);
    if (problem && !check(planFor(world, plane, save), t.legs, now).length) return { problem, aircraft: t.aircraft };
    timetables.push(JSON.stringify(legs) === JSON.stringify(t.legs) ? t : { ...t, legs });
  }
  return { timetables };
}
// Changes what passengers get, and any fares given with it. If a week no longer works, nothing is changed and the aircraft it happened to comes back with the reason.
export function changeService(before, service, clock, world, fares = {}) {
  const now = Math.max(clock, before.advancedTo), old = advance(before, now, world), weeks = weeksWith(world, old, service, now); if (weeks.problem) return { save: before, ...weeks };
  let save = { ...copy(old), service };
  // Plans that are not running yet move with the route, unless the player had already given them their own fare.
  const was = new Map(save.routes.map((r) => [r.id, r.fares.join()])), move = ([id, x]) => [id, fares[id] && x.fares.join() === was.get(id) ? { ...x, fares: [...fares[id].fares] } : x];
  save.drafts = save.drafts.map((d) => ({ ...d, fares: Object.fromEntries(Object.entries(d.fares).map(move)) }));
  save.routes = save.routes.map((r) => (fares[r.id] ? { ...r, fares: [...fares[r.id].fares] } : r));
  for (const week of weeks.timetables.filter((t) => !old.timetables.includes(t))) { const done = startWeek(save, { ...week, fares: {} }, now, world); if (done.problem) return { save: before, problem: { kind: 'start' }, aircraft: week.aircraft }; save = done.save; }
  const again = save.flights.filter((f) => f.seats && waiting(f)); again.forEach((f) => sellAgain(world, save, f, now)); setWants(world, save, again);
  return { save };
}

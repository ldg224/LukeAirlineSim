// Runs the airline forward to any moment. The same save always gives the same result, whether it is brought forward every few seconds or a month at once:
// everything is worked out from what is saved, luck comes from names, and what the player changes is saved at the moment it is changed.
import { MINUTE, HOUR, DAY, WEEK, weekday, localAt, momentOf } from './clock.js';
import { chance } from './chance.js';
import { canChange, holdMargin, joinUp } from './connections.js';
import { dealsFor, partnersAt, partnersOn, sharedOn } from './codeshares.js';
import { airportOf, marketFor, routeId, shareOut } from './demand.js';
import { flightMoney, airportWeekly, total } from './costs.js';
import { craftOf, craftKey, typeOf } from './fleet.js';
import { plannerFor, flightsBetween, flightsOn, openFrom, settle, check, numbersTaken, refMonday, goneWith, without } from './timetable.js';
import { doorsOn, serviceOf, effectOn } from './service.js';
import { cleaningOn } from './cabin-care.js';
import { wayThere } from './stops.js';
import { cabinsOn, seatBooked } from './seating.js';
import { foldDays } from './days.js';
import { reopened } from './open-routes.js';
import { cutShort } from './shorter.js';
import { arrive } from './systems/orders.js';
import { contractFor, feeFor, hiredFlights, hiredWays } from './contract-flights.js';
import { kindOf } from './living-costs.js';
import { flightHours } from './geo.js';
import { hasStopped, stopDay } from './range.js';
import { filledNow, isLiving, marketNow } from './living.js';
import { delayOf, ownDelay } from './on-time.js';
import { systems, having, swayOf, marketWith, fareWith, holdOn, isGrounded, billsOn } from './systems.js';

const plans = new WeakMap(), markets = new WeakMap();
const remember = (store, world, key, make) => { if (!store.has(world)) store.set(world, new Map()); const known = store.get(world); if (!known.has(key)) known.set(key, make()); return known.get(key); };
const inside = (store, owner, make) => { if (!store.has(owner)) store.set(owner, make()); return store.get(owner); };
// One aircraft's planner. It goes by the airline's service too, because more food takes longer to load, a thorough clean takes longer to do, and a second door gets people on and off sooner.
export function planFor(world, plane, save) {
  const service = serviceOf(world, save), known = inside(inside(plans, world, () => new WeakMap()), service, () => new Map());
  return inside(known, craftKey(plane), () => { const craft = craftOf(world, plane); return plannerFor(world, craft, (a, b) => effectOn(world, { service }, craft, a, b).foodTimes, (a, b) => cleaningOn(world, { service }, a, b).takes, (a, b) => doorsOn(world, { service }, craft, a, b)); });
}
export const marketOf = (world, from, to) => remember(markets, world, routeId(from, to), () => marketFor(world, ...routeId(from, to).split('-').map((c) => airportOf(world, c))));
// A route as the pages show it: who flies it and how many people travel now, where the other airlines run themselves, and today's real figures for an airline from before that.
export function marketToday(world, save, from, to) {
  const usual = marketOf(world, from, to); if (!isLiving(save)) return usual;
  return { ...marketNow(world, save, usual, { from, to }, save.living.day), source: 'living', flightsKnown: true, seatsFilled: filledNow(world, save, routeId(from, to)) };
}
// The market on a route as this airline finds it: today's figures, and whatever the other airlines have done since.
// normal asks for a usual week, without anything that only happens on some dates.
export const marketAt = (world, save, from, to, at, day, normal = false) => marketWith(world, save, marketOf(world, from, to), { from, to, at, day, normal });
// The fare one way. byDay holds how many percent more or less a weekday costs than the others.
export const fareOn = (route, from, day) => { const fare = route.fares[route.ends[0] === from ? 0 : 1], more = route.byDay?.[day]; return more ? Math.round(fare * (1 + more / 100)) : fare; };
// What a route costs both ways while it follows the airline: the usual fares, times the airline's own percent.
export const airlineFares = (world, save, ends, at) => { const { cabins } = save.pricing ?? {}, percent = cabins?.[world.cabin.classes.at(-1).id] ?? 100; return ends.map((c) => Math.round((marketOf(world, ...ends).fare(airportOf(world, c), at) * percent) / 100)); };
// The fare of one flight number on a weekday. One with a percent of its own goes by the usual fare at that moment, and the rest cost what their route does.
export function numberFare(world, save, route, from, day, n, at) {
  const own = save.pricing?.flights?.[n]?.[world.cabin.classes.at(-1).id]; return own ? fareOn({ ...route, fares: route.ends.map((c) => Math.round((marketOf(world, ...route.ends).fare(airportOf(world, c), at) * own) / 100)) }, from, day) : fareOn(route, from, day);
}
// The same for one date. day counts whole days, and is the date the flight leaves.
export const fareFor = (world, save, route, from, day, n) => fareWith(world, save, route, from, day, numberFare(world, save, route, from, weekday(day), n, day * DAY));
export const homeZone = (world, save) => airportOf(world, save.airline.home).zone;
export const longEnough = (airport, craft) => airport.runways.some((r) => r.lengthM >= craft.runwayM);
const planeOf = (save, id) => save.fleet.find((a) => a.id === id), windowMs = (world) => world.bookings.openDaysAhead * DAY;
// The next midnight at home. Days begin here, so what changes with time never depends on when the game was open.
export const nextMidnight = (world, save, ms) => { const zone = homeZone(world, save); return momentOf(localAt(ms, zone).day + 1, 0, zone); };
// The later dates a changed week can start on, after tomorrow: each midnight at home up to the one after the last flight on sale, when nobody has booked yet.
export function startDates(world, save, now) { const last = nextMidnight(world, save, save.onSaleUntil ?? now + windowMs(world)), list = []; for (let at = nextMidnight(world, save, nextMidnight(world, save, now)); at <= last; at = nextMidnight(world, save, at)) list.push(at); return list; }
export const daysSince = (world, save, ms) => { const zone = homeZone(world, save); return localAt(ms, zone).day - localAt(save.foundedAt, zone).day; };
const dateText = (day) => new Date(day * DAY).toISOString().slice(0, 'yyyy-mm-dd'.length);
const waiting = (f) => !f.left;
// True for a flight that earns its way: with seats, with freight only, or for another player's airline (sim/contract-flights.js). An empty flight, which only moves an aircraft, has none of them.
export const carries = (f) => Boolean(f.seats || f.freight || f.contract);
const onlyFreight = (save, t) => Boolean(planeOf(save, t.aircraft)?.freighter);
// A week with a start date waits in save.queued: { aircraft, legs, since, cut, fair }. fair is true when taking it back looks after whoever has booked it; one from before that rule has no fair, and stays free to take back.
// Its flights are on sale already, and the week before it is only flown until cut, a midnight at home.
const endOf = (save, week) => (save.queued.includes(week) ? Infinity : save.queued.find((q) => q.aircraft === week.aircraft)?.cut ?? Infinity);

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
  if (!f.seats || f.left) return { sold: f.sold, sales: f.sales ?? 0, by: f.by, joined: f.joined ?? 0 };
  const more = Math.max(0, turnedUp(world, f, ms) - turnedUp(world, f, f.since)), changing = (room, join = f.join) => (join ? Math.round(Math.max(0, Math.min(room, join.want * more))) : 0), all = (some) => ({ joined: (f.had ?? 0) + some }), paid = (some, join = f.join) => (some ? some * join.each : 0);
  // An aircraft with more than one cabin sells each of them on its own.
  if (f.cabins) { const n = f.cabins.map((c) => Math.round(Math.min(c.seats, c.held + c.want * more))), sum = (value) => f.cabins.reduce((all, c, i) => all + value(c, n[i]), 0), tickets = sum((c, x) => (x - c.held) * c.fare); let some = 0, theirs = 0; f.cabins.forEach((c, i) => { const join = joinIn(f.join, c, i === f.cabins.length - 1), x = changing(c.seats - n[i], join); n[i] += x; some += x; theirs += paid(x, join); }); return { sold: sum((c, x) => x), sales: Math.round(f.heldSales + tickets + theirs), by: Object.fromEntries(f.cabins.map((c, i) => [c.id, n[i]])), ...all(some) }; }
  const sold = Math.round(Math.min(f.seats, f.held + f.want * more));
  const some = changing(f.seats - sold); return { sold: sold + some, sales: Math.round(f.heldSales + (sold - f.held) * f.each + paid(some)), ...all(some) };
}

// Those changing planes in one cabin. Where join doesn't say which cabins, they are all in the last one.
const joinIn = (join, cabin, last) => (join?.by ? join.by[cabin.id] : last ? join : undefined);

// The fares on a flight: one, or one for each cabin with whoever has already booked it. Who else wants it is worked out by setWants.
function pricesOn(world, save, craft, route, fare, sold, by, n) {
  const cabins = cabinsOn(world, save, craft, route, fare, 0, n); if (cabins.length === 1) return { fare, each: cabins[0].fare, cabins: undefined };
  return { fare, each: fare, cabins: seatBooked(cabins, sold, by).map(({ id, seats, fare: price, held }) => ({ id, seats, fare: price, held, want: 0 })) };
}
// The airline's flights one way on one day, as shareOut wants them, with the market they are in: { mine, market, usual }. Every aircraft's timetable counts, because they share the same passengers.
// onDay is every flight there is that way that day. market is missing when nothing flies.
// weeks is every timetable with a flight that way, off every flight the player has cancelled, and flown gives everything a timetable flies on a day.
function dayOn(world, save, from, to, day, onDay, { weeks, off, flown }) {
  const route = save.routes.find((r) => r.id === routeId(from, to)), mine = [];
  const add = (n, plan, more) => { const { craft } = plan, sway = swayOf(world, save, { from, to, day, at: more.leavesAt, craft }); mine.push({ n, id: idOn(n, day), from, to, day, pay: effectOn(world, save, craft, from, to).fare + sway.pay, times: sway.times, cabins: cabinsOn(world, save, craft, route.id, more.fare, sway.pay, n), seats: craft.seats, ...more }); };
  for (const t of weeks) {
    const plan = planFor(world, planeOf(save, t.aircraft), save);
    for (const f of flown(t, plan, day)) if (f.from === from && f.to === to && f.leavesAt >= t.since && f.leavesAt < endOf(save, t) && !off.has(idOn(f.n, day)) && !isGrounded(world, save, planeOf(save, t.aircraft), f) && !contractFor(world, save, { aircraft: t.aircraft, ...f })) add(f.n, plan, { leaves: localAt(f.leavesAt, f.zones[0]).minutes, lands: localAt(f.landsAt, f.zones[1]).minutes, fare: fareFor(world, save, route, from, day, f.n), hours: f.hours, km: f.km, abroad: f.abroad, leavesAt: f.leavesAt, landsAt: f.landsAt });
  }
  // Flights left over from an older timetable that day still carry people.
  for (const f of onDay) if (!mine.some((x) => x.n === f.number)) { const plan = planFor(world, planeOf(save, f.aircraft), save); add(f.number, plan, { leaves: localAt(f.plannedLeavesAt, airportOf(world, from).zone).minutes, lands: localAt(f.plannedLandsAt, airportOf(world, to).zone).minutes, fare: f.fare, seats: f.seats, hours: plan.trip(from, to).hours, km: f.km, abroad: f.abroad, leavesAt: f.plannedLeavesAt, landsAt: f.plannedLandsAt }); }
  mine.push(...hiredOn(world, save, from, to, day)); return { mine, ...(mine.length && straightOn(world, save, from, to, mine[0].leavesAt, day)) };
}
// Seats on flights another player's airline makes for this one are sold beside its own, so they share the same passengers. Fares are the route's own, or a percent of the usual one where this airline doesn't fly itself.
export const hiredPercent = (save, id) => save.agreements?.fares?.[id] ?? 100;
export function hiredOn(world, save, from, to, day, at = (minutes) => momentOf(day, minutes, airportOf(world, from).zone), usual = false) {
  const id = routeId(from, to), there = airportOf(world, to), here = airportOf(world, from);
  return hiredFlights(world, save, from, to, day, usual).map(({ c, plane, leg }) => {
    const { craft } = kindOf(world, plane), leavesAt = at(leg.at), market = marketOf(world, from, to), minutes = leg.mins ?? Math.round(flightHours(market.km, craft, world.flying) * 60), landsAt = leavesAt + minutes * MINUTE, route = save.routes.find((r) => r.id === id && !r.closed && save.timetables.some((t) => t.legs.some((x) => x.days.length && routeId(x.from, x.to) === id)));
    const fare = route ? fareFor(world, save, route, from, day) : Math.round((market.fare(here, leavesAt) * hiredPercent(save, id)) / 100), sway = swayOf(world, save, { from, to, day, at: leavesAt, craft });
    return { n: `${c.ref} ${leg.n}`, number: leg.n, id: `${c.ref} ${leg.n} ${day}`, hired: c.ref, from, to, day, pay: effectOn(world, save, craft, from, to).fare + sway.pay, times: sway.times, cabins: cabinsOn(world, save, craft, id, fare, sway.pay), seats: craft.seats, leaves: leg.at, lands: localAt(landsAt, there.zone).minutes, fare, hours: minutes / 60, km: market.km, abroad: market.abroad, leavesAt, landsAt };
  });
}
// What those flights sell on one day, both ways of every route in routes, each as its two ends: [{ ref, from, to, seats, people, joined, sales }]. Luck is averaged out.
// joined are the people who change planes, to or from any other flight this airline sells. They only get what is left in the last cabin.
export function hiredSales(world, save, routes, day) {
  const book = dayBook(world, save), list = routes.flatMap((ends) => [ends, [...ends].reverse()]).flatMap(([from, to]) => book.on(from, to, day).mine.filter((x) => x.hired)), joins = joinsOn(world, save, list, book);
  return list.map((x) => {
    const by = book.want(x.from, x.to, day).get(x.n)?.by ?? {}, all = joins?.on.get(x.id), sold = x.cabins.map((c) => Math.max(0, Math.min(c.seats, by[c.id] ?? 0) - (all?.out?.[c.id] ?? 0))), changing = x.cabins.map((c, i) => { const join = joinIn(all, c, i === x.cabins.length - 1), n = join ? Math.min(join.want, c.seats - sold[i]) : 0; return { n, sales: n ? n * join.each : 0 }; }), joined = changing.reduce((sum, c) => sum + c.n, 0);
    return { ref: x.hired, from: x.from, to: x.to, seats: x.seats, people: sold.reduce((sum, n) => sum + n, joined), joined, sales: x.cabins.reduce((sum, c, i) => sum + sold[i] * c.fare + changing[i].sales, 0) };
  });
}
const straightOn = (world, save, from, to, at, day) => { const market = marketAt(world, save, from, to, at, day); return { market, usual: market.fare(airportOf(world, from), at) }; };
const idOn = (n, day) => `${n}-${dateText(day)}`, calledOff = (world, save) => new Set(save.cancelled.filter((f) => f.why === world.flying.cancelled.chosen).map((f) => f.id));

// The airline's flights and who wants them, day by day. Worked out once for each way and day, while nothing about the airline changes.
function dayBook(world, save) {
  const days = new Map(), wants = new Map(), there = new Map(), weeks = new Map(), off = calledOff(world, save); for (const f of save.flights) if (f.seats && planeOf(save, f.aircraft)) { const key = `${f.from}-${f.to}-${f.day}`; there.set(key, [...(there.get(key) ?? []), f]); }
  for (const t of [...save.timetables, ...save.queued]) if (!onlyFreight(save, t)) for (const way of new Set(t.legs.map((x) => `${x.from}-${x.to}`))) { if (!weeks.has(way)) weeks.set(way, []); weeks.get(way).push(t); }
  const once = (store, key, make) => { if (!store.has(key)) store.set(key, make()); return store.get(key); }, weekOf = new Map(), flown = (t, plan, day) => once(once(weekOf, t, () => new Map()), day, () => flightsOn(plan, t.legs, day, day));
  const on = (from, to, day) => { const key = `${from}-${to}-${day}`; return once(days, key, () => dayOn(world, save, from, to, day, there.get(key) ?? [], { weeks: weeks.get(`${from}-${to}`) ?? [], off, flown })); };
  // How many people want each flight one way on one day, before luck: { want, by } by flight number, with by for each cabin.
  const want = (from, to, day) => once(wants, `${from}-${to}-${day}`, () => { const { mine, market, usual } = on(from, to, day); if (!mine.length) return new Map(); const { want: all, by } = shareOut(world, market, usual, weekday(day), mine); return new Map(mine.map((x, i) => [x.n, { want: all[i], by: by[i] }])); });
  return { on, want };
}
// Each partner with its own flights, for sim/connections.js. Which codeshare a flight belongs to goes by the day it leaves.
export function partnersFor(world, save, shared, near) { const me = save.living?.me, ids = [...new Set(shared.map((f) => f.shared))]; return ids.map((id) => { const flights = shared.filter((f) => f.shared === id), { home } = partnersAt(world, save, flights[0].day * DAY + DAY / 2).find((p) => p.id === id); return { id, home, flights, firsts: near(flights), deal: dealsFor(world, save, id) }; }).filter((p) => p.id !== me); }
// Who changes on to these flights from the airline's others, or the other way round: { trips, on }, or null when no two flights meet. It goes by the weeks, not by what is on sale, so a flight sells the same whichever day the next one opens.
// Flights others make for this airline are its own to sell, so people change to and from those too. The ones it makes for others aren't: they have no seats here.
function joinsOn(world, save, flights, book) {
  // A trip with a partner fills the seats its flights have left, so everything those meet counts as well.
  if (!flights.length) return null; const more = save.codeshares?.list.some((c) => c.state === 'signed') ? 2 : 1, span = more * world.connections.longestHours * HOUR, times = flights.map((f) => f.plannedLeavesAt ?? f.leavesAt), [from, until] = [Math.min(...times) - 2 * span, Math.max(...times) + span], [first, last] = [Math.floor(from / DAY) - 1, Math.floor((until + span) / DAY) + 1];
  // What a hired flight sold is worked out the day after, when the flights it met may have left already.
  const past = flights.some((f) => f.hired), pairs = [...new Set([...save.timetables, ...save.queued].filter((t) => !onlyFreight(save, t)).flatMap((t) => t.legs.filter((x) => x.days.length).map((x) => `${x.from}-${x.to}`)).concat(save.flights.filter((f) => f.seats && (waiting(f) || (past && f.plannedLeavesAt >= from))).map((f) => `${f.from}-${f.to}`), hiredWays(world, save, first, last + 1)))].map((x) => x.split('-'));
  // Partners' flights count on the days they share codes, and only for people who also fly with this airline.
  const shared = []; if (save.codeshares?.list.length) for (let day = first; day <= last; day++) shared.push(...sharedOn(world, save, partnersOn(world, save, day), day));
  if (!canChange([...pairs, ...shared.map((f) => [f.from, f.to])])) return null; const all = [], near = (list) => list.filter((f) => f.leavesAt >= from && f.leavesAt <= until);
  for (let day = first; day <= last; day++) for (const [a, b] of pairs) all.push(...book.on(a, b, day).mine);
  return joinUp(world, airportOf(world, save.airline.home).country, { hold: holdMargin(world, save), flights: all, firsts: near(all), only: new Set(flights.map((f) => f.id)), partners: partnersFor(world, save, shared, near),
    straight: (a, b, first) => { const { mine, market, usual } = book.on(a, b, first.day); return market ? { mine, market, usual } : { mine, ...straightOn(world, save, a, b, first.leavesAt, first.day) }; },
    room: (f) => { const want = book.want(f.from, f.to, f.day).get(f.n), luck = f.hired ? 1 : luckOf(world, save, f); return Object.fromEntries(f.cabins.map((c) => [c.id, c.seats - Math.min(c.seats, (want?.by?.[c.id] ?? 0) * luck)])); } });
}
// The trips people make with one flight on the way, busiest first: [{ way, people }].
export const tripsWith = (world, save, f) => { const joins = joinsOn(world, save, [f], dayBook(world, save)); return (joins?.trips ?? []).filter((t) => t.way.some((x) => x.id === f.id) && t.people > 0).map(({ way, people, partner }) => ({ way, people, ...(partner && { partner }) })).sort((a, b) => b.people - a.people); };

// Luck moves every cabin of a flight up or down together, but no cabin can hold more people than it has seats.
function luckOf(world, save, f) { const by = world.demand.flightVariationPercent / 100; return 1 + by * (2 * chance(`${save.seed}:${f.id}:demand`, world.chance) - 1); }

// Puts flights on sale that leave from one moment until another.
function putOnSale(world, save, timetable, from, until, now, held = new Map()) {
  const plane = planeOf(save, timetable.aircraft), plan = planFor(world, plane, save), made = [], off = calledOff(world, save);
  for (const o of flightsBetween(plan, timetable.legs, Math.max(from, timetable.since), Math.min(until, endOf(save, timetable)))) {
    if (isGrounded(world, save, plane, o)) continue;
    const id = idOn(o.n, o.day), route = save.routes.find((r) => r.id === routeId(o.from, o.to)), hire = contractFor(world, save, { aircraft: plane.id, ...o }), fare = fareFor(world, save, route, o.from, o.day, o.n), before = held.get(id), seats = plan.craft.seats; if (off.has(id)) continue;
    const kept = before ? Math.min(seats, before.sold) : 0, onSaleAt = before?.onSaleAt ?? Math.max(now, o.leavesAt - windowMs(world));
    made.push({ id, number: o.n, aircraft: plane.id, route: route.id, from: o.from, to: o.to, km: o.km, abroad: o.abroad, day: o.day, plannedLeavesAt: o.leavesAt, plannedLandsAt: o.landsAt, leavesAt: o.leavesAt, landsAt: o.landsAt, lateMinutes: 0, ...(o.leg.pad && { pad: o.leg.pad }),
      onSaleAt, ...(plan.craft.freight ? { fare, each: fare, freight: true } : hire ? forHire(world, hire, o, plane) : pricesOn(world, save, plan.craft, route.id, fare, kept, before?.by, o.n)), seats: hire ? 0 : seats, sold: 0, profit: 0, held: hire ? 0 : kept, heldSales: before?.sold && !hire ? Math.round((before.sales * kept) / before.sold) : 0, since: before ? now : onSaleAt, want: 0, ...(before?.joined && !hire && { had: Math.min(kept, before.joined) }) });
  }
  return made;
}
// The price goes by the aircraft that was planned, also when another one steps in. An open contract is counted by its type, so the flight keeps it.
const forHire = (world, c, f, plane) => { const type = typeOf(world, plane); return { fare: feeFor(world, c, f.from, f.to, type), each: 0, contract: c.ref, ...(c.open && { type }) }; };
// Which flights still to leave are under a contract can change: one is signed, somebody gives notice, or the week is changed. Whoever had booked on a flight that becomes the carrier's keeps their seat there and is refunded here. Gives the ones that sell seats again.
function sortHired(world, save, now) {
  const back = []; if (!save.agreements?.list.length) return back;
  for (const f of save.flights) {
    const plane = planeOf(save, f.aircraft); if (f.left || f.freight || !f.route || !plane || plane.freighter) continue; const c = contractFor(world, save, { aircraft: f.instead ?? f.aircraft, n: f.number, from: f.from, to: f.to, day: f.day }); if ((c?.ref ?? null) === (f.contract ?? null)) continue;
    for (const key of ['cabins', 'join', 'had', 'by', 'contract', 'type']) delete f[key]; Object.assign(f, { held: 0, heldSales: 0, want: 0, since: Math.max(now, f.onSaleAt) });
    if (c) { Object.assign(f, forHire(world, c, f, planeOf(save, f.instead ?? f.aircraft) ?? plane), { seats: 0 }); continue; } const { craft } = planFor(world, plane, save); Object.assign(f, pricesOn(world, save, craft, f.route, fareFor(world, save, save.routes.find((r) => r.id === f.route), f.from, f.day, f.number), 0, undefined, f.number), { seats: craft.seats }); back.push(f);
  }
  return back;
}
// all is for when the airline's flights have changed: its other flights may then gain or lose people who change planes, and those go back on sale too.
function setWants(world, save, flights, now, all = false) {
  const asked = flights.filter((f) => f.seats), known = new Set(asked), others = all ? save.flights.filter((f) => f.seats && waiting(f) && !known.has(f) && planeOf(save, f.aircraft)) : [], book = dayBook(world, save); if (!asked.length && !others.length) return;
  const joins = joinsOn(world, save, [...asked, ...others], book), short = ({ want, each }) => ({ want: Number(want.toFixed(2)), each: Number(each.toFixed(2)) }), joinOf = (f) => { const x = joins?.on.get(f.id); return x && { ...short(x), ...(x.by && f.cabins && { by: Object.fromEntries(Object.entries(x.by).map(([kind, c]) => [kind, short(c)])) }), ...(x.out && { out: Object.fromEntries(Object.entries(x.out).map(([kind, n]) => [kind, Number(n.toFixed(2))])) }) }; };
  for (const f of others) { const x = joinOf(f); if (JSON.stringify(x) !== JSON.stringify(f.join)) { sellAgain(world, save, f, now); asked.push(f); } }
  for (const f of asked) {
    const luck = luckOf(world, save, f), { want = 0, by = {} } = book.want(f.from, f.to, f.day).get(f.number) ?? {}, join = joinOf(f); if (join?.want) f.join = join; else delete f.join;
    if (!f.cabins) { f.want = Math.max(0, Math.min(f.seats, want * luck) - Object.values(join?.out ?? {}).reduce((sum, n) => sum + n, 0)); continue; }
    f.cabins = f.cabins.map((c) => ({ ...c, want: Math.max(0, Math.min(c.seats, (by[c.id] ?? 0) * luck) - (join?.out?.[c.id] ?? 0)) }));
    f.want = f.cabins.reduce((sum, c) => sum + c.want, 0); if (f.want) f.each = f.cabins.reduce((sum, c) => sum + c.want * c.fare, 0) / f.want;
  }
}
const inOrder = (a, b) => a.plannedLeavesAt - b.plannedLeavesAt || a.number - b.number;

// Just before it is due out, a flight finds out if the aircraft is there, free and on time. Gives back why it can't go, if it can't.
const knownAt = (world, f) => Math.max(f.onSaleAt, f.plannedLeavesAt - world.lateness.knownMinutesBefore * MINUTE);
function learn(world, save, f, before) {
  const plane = planeOf(save, f.aircraft), plan = planFor(world, plane, save), trip = plan.trip(f.from, f.to); if ((before?.to ?? plane.at) !== f.from) return world.flying.cancelled.away;
  const own = ownDelay(world, save, plane, f); let leavesAt = openFrom(world, trip, Math.max(f.plannedLeavesAt + own * MINUTE, before ? before.landsAt + plan.ground(before, f).minutes * MINUTE : 0));
  const held = holdOn(world, save, plane, { ...f, leavesAt }); if (held?.cancel) return held.cancel;
  if (held && held.until > leavesAt) { leavesAt = openFrom(world, trip, held.until); if (leavesAt > f.plannedLeavesAt + world.flying.cancelled.afterMinutes * MINUTE) return held.why; f.why = held.why; }
  Object.assign(f, { leavesAt, landsAt: f.pad ? Math.max(f.plannedLandsAt, leavesAt + trip.ms) : leavesAt + trip.ms, lateMinutes: Math.round((leavesAt - f.plannedLeavesAt) / MINUTE), known: true, own });
  return null;
}
// Why a flight leaves later than planned: { kind, before }, or null when it doesn't, or when its aircraft or the flight before it is no longer kept. held is what its own why says, such as a fault. own is a delay of its own. inbound is an aircraft that landed late from before, and turn one that needed longer on the ground after it. shut is an airport that wasn't open yet by then.
export function lateBecause(world, save, f) {
  const plane = planeOf(save, f.aircraft); if (!f.known || !(f.lateMinutes > 0) || !plane) return null; if (f.why) return { kind: 'held', before: null };
  const own = delayOf(world, save, f); if (own === f.lateMinutes) return { kind: 'own', before: null };
  const plan = planFor(world, plane, save), list = save.flights.filter((x) => x.aircraft === f.aircraft && inOrder(x, f) < 0).sort(inOrder), before = list.at(-1) ?? null, ready = before ? before.landsAt + plan.ground(before, f).minutes * MINUTE : 0, free = Math.max(ready, f.plannedLeavesAt + own * MINUTE);
  if (openFrom(world, plan.trip(f.from, f.to), free) > free) return { kind: 'shut', before: null }; return before && { kind: before.landsAt > before.plannedLandsAt ? 'inbound' : 'turn', before };
}
// A cancelled flight isn't a flight any more, so it is kept in a list of its own. Everyone who had booked is looked after and flown by someone else.
function cancel(world, save, f, why, at) {
  const { sold } = bookedBy(world, f, at), { id, number, aircraft, route, from, to, day, seats, plannedLeavesAt, plannedLandsAt } = f, gone = { id, number, aircraft, route, from, to, day, seats, plannedLeavesAt, plannedLandsAt, at, sold, why, ...(f.instead ? { instead: f.instead } : {}) };
  save.flights = save.flights.filter((x) => x !== f); save.cancelled.push(gone);
  if (sold) enter(save, { at, kind: 'bill', bill: 'cancelled', amount: -Math.round(sold * world.flying.cancelled.perPassenger), flight: id });
  return tellAll(world, save, at, [{ kind: 'cancelled', flight: gone }]);
}
// An aircraft standing by that flies a flight its own aircraft can't, or null. Only once for each flight, so two that can't fly never hand it back and forth.
function spareFor(world, save, f, why, at) { if (f.instead) return null; for (const [id, s] of having('standIn')) { const spare = s.standIn(world, save, f, why, handFor(world, save, at, id)); if (spare) return spare; } return null; }
const enter = (save, line) => { save.ledger.push(line); save.cash += line.amount; };

function leave(world, save, f) {
  const plane = planeOf(save, f.aircraft), { craft, ...plan } = planFor(world, plane, save), { km, abroad, hours } = plan.trip(f.from, f.to), { sold, sales, by, joined } = bookedBy(world, f, f.plannedLeavesAt);
  const { made, spent } = flightMoney(world, save, { plane, craft, number: f.number, from: f.from, to: f.to, km, abroad, hours, leavesAt: f.leavesAt, fuelAt: f.leavesAt, day: f.day, by, empty: !carries(f), ...(f.contract && { contract: f.contract, fee: f.fare }) }, sold, sales);
  // What it made and cost, by name, in whole dollars. It adds up to the profit.
  const money = Object.fromEntries([...Object.entries(made), ...Object.entries(spent).map(([kind, cost]) => [kind, -cost])].map(([kind, x]) => [kind, Math.round(x)]).filter(([, x]) => x));
  Object.assign(f, { sold, sales, money, profit: Object.values(money).reduce((sum, x) => sum + x, 0), left: true }); if (f.cabins) { f.by = by; delete f.cabins; } if (joined) f.joined = joined; delete f.join; delete f.had;
  // Rent and airport bills begin with the first flight and come round every week after that.
  const firstBill = (x) => { if (!x.firstFlightAt) { x.firstFlightAt = f.leavesAt; x.billAt = f.leavesAt + world.leases.rentEveryDays * DAY; } };
  firstBill(plane); if (carries(f)) for (const code of [f.from, f.to]) firstBill(save.stations.find((x) => x.iata === code));
}
function land(world, save, f) {
  f.landed = true; planeOf(save, f.aircraft).at = f.to;
  enter(save, { at: f.landsAt, kind: 'flight', amount: f.profit, flight: f.id });
  // The books keep every day's money by its name, long after the flights themselves are gone.
  const day = localAt(f.landsAt, homeZone(world, save)).day, book = (save.books[day] = { ...save.books[day] }); for (const [kind, x] of Object.entries(f.money)) book[kind] = (book[kind] ?? 0) + x;
  if (carries(f)) { save.milestones.landed = true; if (f.abroad) save.milestones.abroad = true; }
}
function payBill(world, save, x) {
  const at = x.billAt, every = world.leases.rentEveryDays * DAY; x.billAt += every;
  // An aircraft the airline owns has no rent.
  // The rent of one that belongs to another player is booked with its lease (sim/systems/deals.js).
  if (!x.iata) { if (x.weekly && !x.lease?.deal) enter(save, { at, kind: 'bill', bill: 'leases', amount: -x.weekly, aircraft: x.id }); }
  // An airport is only paid for in weeks it was used.
  else if (save.flights.some((f) => carries(f) && (f.from === x.iata || f.to === x.iata) && f.leavesAt <= at && f.leavesAt > at - every)) enter(save, { at, kind: 'bill', bill: 'airports', amount: -airportWeekly(world, airportOf(world, x.iata)), airport: x.iata });
}

// Everything a flight that has left cost.
export const spentOn = (f) => Object.values(f.money ?? {}).reduce((sum, x) => sum - Math.min(0, x), 0);
// Flights from weeks ago become one line for each route and day, so the save stays small. Whole days only, so it never matters how often this runs.
function tidy(world, save, until) {
  const limit = Math.floor(until / DAY - world.flying.keepDays) * DAY, old = save.flights.filter((f) => f.landed && f.landsAt < limit), dayStart = (ms) => Math.floor(ms / DAY) * DAY;
  if (!old.length) return;
  const days = new Map(save.days.map((d) => [`${d.at}-${d.route}`, { ...d }])), sums = new Map(), rest = [];
  for (const f of old) {
    const at = dayStart(f.landsAt), route = f.route ?? 'none', key = `${at}-${route}`, d = days.get(key) ?? { at, route, flights: 0, seats: 0, sold: 0, late: 0, sales: 0, profit: 0, spent: 0 };
    d.flights += 1; d.seats += f.seats; d.sold += f.sold; d.sales += f.sales ?? 0; d.profit += f.profit; if (d.spent !== undefined) d.spent += spentOn(f); if (f.joined) d.joined = (d.joined ?? 0) + f.joined; if (f.lateMinutes >= world.flying.lateAfterMinutes) d.late += 1;
    days.set(key, d);
  }
  for (const x of save.ledger) { if (x.kind === 'flight' && x.at < limit) { const at = x.flight ? dayStart(x.at) : x.at; sums.set(at, (sums.get(at) ?? 0) + x.amount); } else rest.push(x); }
  save.days = [...days.values()].sort((a, b) => a.at - b.at || (a.route < b.route ? -1 : 1));
  save.flights = save.flights.filter((f) => !old.includes(f));
  save.ledger = [...rest, ...[...sums].map(([at, amount]) => ({ at, kind: 'flight', amount }))].sort((a, b) => a.at - b.at || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0));
}

const copy = (world, save) => {
  const next = { ...save, onSaleUntil: save.onSaleUntil ?? save.advancedTo + windowMs(world), fleet: structuredClone(save.fleet), stations: save.stations.map((x) => ({ ...x })), flights: save.flights.map((f) => ({ ...f })), ledger: [...save.ledger], milestones: { ...save.milestones }, notes: [...(save.notes ?? [])], cancelled: [...(save.cancelled ?? [])], queued: [...(save.queued ?? [])], books: { ...save.books } };
  for (const [id, s] of systems()) if (save[id] !== undefined) next[id] = (s.copy ?? structuredClone)(save[id]);
  return next;
};

// What a part of the airline can do when its turn comes. Listed at the top of systems.js.
function handFor(world, save, at, system) {
  const asked = { routes: new Set(), all: false, flew: false, chosen: false }, pay = (kind, sign) => (bill, amount, more) => { const whole = Math.round(amount); if (whole) enter(save, { at, kind, bill, amount: sign * whole, ...more }); };
  return { asked, at, day: daysSince(world, save, at), pay: pay('spend', -1), receive: pay('income', 1), canPay: (amount) => save.cash >= amount, resell: (...routes) => { if (routes.length) routes.forEach((r) => asked.routes.add(r)); else asked.all = true; },
    // The player chose something that takes flights or seats away, so whoever had booked them is looked after.
    chosen: () => { asked.chosen = true; },
    tell: (kind, details) => { save.nextNoteId = (save.nextNoteId ?? 0) + 1; save.notes.push({ ...details, id: save.nextNoteId, at, system, kind }); }, fly: (aircraft, to, earliest) => { const f = flyEmpty(world, save, aircraft, to, Math.max(at, earliest ?? at), at); asked.flew ||= Boolean(f); return f; } };
}
// Who has booked on the flights these aircraft still have to fly.
const bookingsOn = (world, save, mine, now) => save.flights.filter((f) => mine.has(f.aircraft) && f.seats && waiting(f)).map((f) => ({ f, ...bookedBy(world, f, now) }));
// After the player has changed what an aircraft flies: everyone who had booked and lost their seat gets one on another of the airline's flights that way that day, at the fare they paid. Whoever can't is looked after and flown by
// someone else, as when a flight is cancelled. had is from bookingsOn, before the change. Gives { lost, moved, left, cost, flights, safe }: safe is the first midnight after the last flight somebody loses a seat on.
// Only for what the player chose. Checks, faults and changes to the game itself come through layAgain and cost nothing.
function lookAfter(world, save, had, now, whyOf = () => world.flying.droppedByChange.why, perPassenger = world.flying.droppedByChange.perPassenger) {
  const flights = new Map(save.flights.map((f) => [f.id, f])), out = { lost: 0, moved: 0, left: 0, cost: 0, flights: 0, safe: null }, stranded = []; let last = 0;
  for (const was of [...had].sort((a, b) => inOrder(a.f, b.f))) {
    const f = flights.get(was.f.id), has = f ? bookedBy(world, f, now) : { sold: 0 }, lost = Math.max(0, was.sold - has.sold); if (!lost) continue;
    const each = was.sales / was.sold, short = Object.fromEntries(Object.entries(was.by ?? {}).map(([kind, n]) => [kind, Math.max(0, n - (has.by?.[kind] ?? 0))])), near = (x) => Math.abs(x.plannedLeavesAt - was.f.plannedLeavesAt); let left = lost;
    out.lost += lost; out.flights += 1; last = Math.max(last, was.f.plannedLeavesAt);
    for (const x of save.flights.filter((x) => x.seats && waiting(x) && x.id !== was.f.id && x.route === was.f.route && x.from === was.f.from && x.day === was.f.day && x.leavesAt - now >= world.flying.boardingMinutes * MINUTE && !isGrounded(world, save, planeOf(save, x.aircraft), x) && !holdOn(world, save, planeOf(save, x.aircraft), x)).sort((a, b) => near(a) - near(b) || a.number - b.number)) {
      const there = bookedBy(world, x, now), people = Math.min(left, x.seats - there.sold); if (people <= 0) continue; let some = people; const by = {};
      // Their own cabin first, then wherever there is a seat.
      for (const c of x.cabins ?? []) { const n = Math.min(some, short[c.id] ?? 0, c.seats - (there.by?.[c.id] ?? 0)); if (n > 0) { by[c.id] = n; short[c.id] -= n; some -= n; } }
      seatMore(world, x, now, { people, sales: Math.round(people * each), by }); left -= people; if (!left) break;
    }
    out.moved += lost - left; out.left += left;
    if (left) { const { id, number, aircraft, route, from, to, day, seats, plannedLeavesAt, plannedLandsAt } = was.f; stranded.push({ kind: 'cancelled', flight: { id, number, aircraft, route, from, to, day, seats, plannedLeavesAt, plannedLandsAt, at: now, sold: left, why: whyOf(was.f) } }); }
  }
  out.cost = Math.round(out.left * perPassenger); if (out.cost) enter(save, { at: now, kind: 'bill', bill: 'cancelled', amount: -out.cost }); if (last) out.safe = nextMidnight(world, save, last);
  if (stranded.length) tellAll(world, save, now, stranded); return out;
}
// Takes flights off sale for good because of something the player chose, and looks after everyone who had booked. They are listed with the cancelled flights, each with its reason. ask is as in startWeek.
function strike(world, save, list, whyOf, now, ask = false, more = []) {
  const had = list.map((f) => ({ f, ...(f.seats ? bookedBy(world, f, now) : { sold: 0 }) })), routes = new Set(list.map((f) => f.route)), reason = new Map(list.map((f) => [f.id, whyOf(f)])); save.flights = save.flights.filter((f) => !list.includes(f));
  for (const { f: { id, number, aircraft, route, from, to, day, seats, plannedLeavesAt, plannedLandsAt, instead }, sold } of had) save.cancelled.push({ id, number, aircraft, route, from, to, day, seats, plannedLeavesAt, plannedLandsAt, at: now, sold, why: reason.get(id), ...(instead && { instead }) });
  const known = new Set(list.map((f) => f.id)), dropped = lookAfter(world, save, [...had, ...more.filter((x) => !known.has(x.f.id))], now, (f) => reason.get(f.id) ?? world.flying.droppedByChange.why);
  if (ask || !list.length) return dropped; const others = save.flights.filter((f) => f.seats && waiting(f) && routes.has(f.route)); others.forEach((f) => sellAgain(world, save, f, now)); setWants(world, save, others, now, true); return dropped;
}
// Flights that stay on sale but can't wait for the work an aircraft has just been sent to: cancelled when they were due to leave, unless the player is told now.
function cantWait(world, old, save) {
  const { afterMinutes } = world.flying.cancelled, sent = new Set(save.fleet.filter((a) => a.readyAt !== planeOf(old, a.id)?.readyAt).map((a) => a.id)), held = new Map();
  for (const f of save.flights) if (sent.has(f.aircraft) && f.seats && waiting(f) && !f.known) { const hold = holdOn(world, save, planeOf(save, f.aircraft), f); if (hold?.until > f.plannedLeavesAt + afterMinutes * MINUTE) held.set(f, hold.why); }
  return held;
}
// Lets every part that has this hook have its turn, then puts flights back on sale if one of them asked.
const turns = (hook, world, save, at, ...rest) => having(hook).map(([id, s]) => { const out = handFor(world, save, at, id); s[hook](world, save, ...rest, out); return out.asked; });
function eachTurn(hook, world, save, at, ...rest) { const asked = turns(hook, world, save, at, ...rest); sellChanged(world, save, at, asked); return asked.some((x) => x.flew); }
function sellChanged(world, save, at, asked) {
  if (!asked.some((x) => x.all || x.routes.size)) return;
  const all = asked.some((x) => x.all); sortHired(world, save, at); const again = save.flights.filter((f) => f.seats && waiting(f) && (all || asked.some((x) => x.routes.has(f.route))));
  again.forEach((f) => sellAgain(world, save, f, at)); setWants(world, save, again, at, true);
}
// What one empty flight will take from the cash, worked out as it is when it leaves.
function emptyCost(world, save, plane, craft, { from, to, km, abroad, hours }, leavesAt, fuelAt) { const { made, spent } = flightMoney(world, save, { plane, craft, number: world.flying.emptyNumber + plane.id - 1, from: from.iata, to: to.iata, km, abroad, hours, leavesAt, fuelAt, by: {}, empty: true }, 0, 0); return total(spent) - total(made); }
// How an aircraft gets to another airport with nobody on board, landing for fuel where it has to: { from, to, stops, legs, leavesAt, landsAt, km, cost }, or null when there is no way. legs are its flights in order, and cost is all of them together.
// from is where it is, unless something else is asked. earliest is the soonest it can leave.
export function emptyWay(world, save, plane, to, { from = plane.at, earliest = save.advancedTo, fuelAt = save.advancedTo } = {}) {
  const plan = planFor(world, plane, save), way = wayThere(world, plan, from, to, longEnough); if (!way) return null; const legs = [];
  for (const [i, next] of way.slice(1).entries()) {
    const trip = plan.trip(way[i], next), before = legs.at(-1), leavesAt = openFrom(world, trip, before ? before.landsAt + plan.ground(before, { from: way[i], to: next }).minutes * MINUTE : earliest);
    legs.push({ from: way[i], to: next, km: trip.km, leavesAt, landsAt: leavesAt + trip.ms, cost: emptyCost(world, save, plane, plan.craft, trip, leavesAt, fuelAt) });
  }
  const sum = (key) => legs.reduce((all, x) => all + x[key], 0); return { from, to, stops: way.slice(1, -1), legs, leavesAt: legs[0].leavesAt, landsAt: legs.at(-1).landsAt, km: sum('km'), cost: Math.round(sum('cost')) };
}
// Sends one aircraft empty, after whatever it is due to fly before then. Gives back the way it takes, or nothing if it can't be flown.
function flyEmpty(world, save, aircraft, to, earliest, now) {
  const plane = planeOf(save, aircraft), plan = planFor(world, plane, save), last = save.flights.filter((f) => f.aircraft === aircraft && !f.landed && f.plannedLeavesAt < earliest).sort(inOrder).at(-1), from = last?.to ?? plane.at, [, next] = wayThere(world, plan, from, to, longEnough) ?? []; if (!next) return null;
  const way = emptyWay(world, save, plane, to, { from, earliest: Math.max(earliest, last ? last.landsAt + plan.ground(last, { from, to: next }).minutes * MINUTE : 0), fuelAt: now });
  save.flights.push(...way.legs.map((x) => emptyFlight(world, aircraft, x, now))); return way;
}
function emptyFlight(world, aircraft, { from, to, km, leavesAt, landsAt }, now) {
  const number = world.flying.emptyNumber + aircraft - 1;
  return { id: `${number}-${leavesAt}`, number, aircraft, from, to, km, plannedLeavesAt: leavesAt, plannedLandsAt: landsAt, leavesAt, landsAt, lateMinutes: 0, onSaleAt: now, seats: 0, sold: 0, sales: 0, profit: 0 };
}

// What the airline has, to see afterwards what is new and what has gone.
const outline = (save) => ({ fleet: save.fleet, routes: new Set(save.timetables.flatMap((t) => t.legs.filter((x) => x.days.length).map((x) => routeId(x.from, x.to)))) });
const tellAll = (world, save, at, news) => news.map((what) => eachTurn('changed', world, save, at, what)).some((flew) => flew);
function tellChanges(world, save, at, was) {
  const is = outline(save), missing = (a, b) => [...a].filter((x) => !b.has(x)), ids = (list) => new Set(list.map((a) => a.id)), old = ids(was.fleet), now = ids(is.fleet);
  tellAll(world, save, at, [...is.fleet.filter((a) => !old.has(a.id)).map((aircraft) => ({ kind: 'aircraft-joined', aircraft })), ...was.fleet.filter((a) => !now.has(a.id)).map((aircraft) => ({ kind: 'aircraft-left', aircraft })),
    ...missing(is.routes, was.routes).map((route) => ({ kind: 'route-opened', route })), ...missing(was.routes, is.routes).map((route) => ({ kind: 'route-closed', route }))]);
}

// Everything that happens until a moment, strictly in time order: each flight learns its delay, leaves and lands, bills fall due, and new aircraft arrive.
const STEPS = Object.fromEntries(['learn', 'leave', 'land', 'bill', 'arrive'].map((name, i) => [name, i])), soonest = (a, b) => a.at - b.at || a.step - b.step || (a.x.plannedLeavesAt ?? 0) - (b.x.plannedLeavesAt ?? 0) || (a.x.number ?? a.x.id ?? 0) - (b.x.number ?? b.x.id ?? 0) || ((a.x.iata ?? '') < (b.x.iata ?? '') ? -1 : 1);
function runUntil(world, save, until) {
  for (;;) if (!runEvents(world, save, until)) break;
  if (Math.floor(until / DAY) !== Math.floor(save.advancedTo / DAY)) { tidy(world, save, until); foldDays(world, save, until); }
  save.advancedTo = until;
}
// True if a flight was added on the way, so the list has to be made again. What has happened is marked on each flight, so nothing happens twice.
function runEvents(world, save, until) {
  const queue = [], next = (f) => (!f.known ? { at: knownAt(world, f), step: STEPS.learn, x: f } : !f.left ? { at: f.leavesAt, step: STEPS.leave, x: f } : { at: f.landsAt, step: STEPS.land, x: f }), due = (e) => e.at <= until;
  for (const f of save.flights) if (!f.landed) { const e = next(f); if (due(e)) queue.push(e); }
  for (const x of [...save.fleet, ...save.stations]) if (x.billAt <= until) queue.push({ at: x.billAt, step: STEPS.bill, x });
  for (const x of save.orders?.waiting ?? []) if (x.dueAt <= until) queue.push({ at: Math.max(x.dueAt, save.advancedTo), step: STEPS.arrive, x });
  if (!queue.length) return false;
  queue.sort(soonest); const flown = new Map(), long = save.advancedTo - world.flying.catchUpDays * DAY; for (const f of save.flights) if (!f.landed || f.landsAt > long) flown.set(f.aircraft, [...(flown.get(f.aircraft) ?? []), f]);
  for (const list of flown.values()) list.sort(inOrder);
  const again = (e) => { if (!due(e)) return; const i = queue.findIndex((q) => soonest(e, q) < 0); queue.splice(i < 0 ? queue.length : i, 0, e); };
  while (queue.length) {
    const { at, step, x } = queue.shift(); let flew = false;
    if (step === STEPS.learn) { const list = flown.get(x.aircraft), i = list.indexOf(x), why = learn(world, save, x, list[i - 1]); if (why) { const spare = spareFor(world, save, x, why, at); if (spare) { Object.assign(x, { instead: x.aircraft, aircraft: spare }); return true; } list.splice(i, 1); flew = cancel(world, save, x, why, at); } else again(next(x)); }
    else if (step === STEPS.leave) { leave(world, save, x); flew = eachTurn('left', world, save, at, x); again(next(x)); }
    else if (step === STEPS.land) { land(world, save, x); flew = eachTurn('landed', world, save, at, x); }
    else if (step === STEPS.arrive) { const aircraft = arrive(world, save, x, handFor(world, save, at, 'orders')); eachTurn('changed', world, save, at, { kind: 'aircraft-joined', aircraft }); return true; }
    else { payBill(world, save, x); if (x.billAt <= until) again({ at: x.billAt, step, x }); }
    if (flew) return true;
  }
  return false;
}
// Midnight at home. Every part has its turn, then its bills are paid, and another day of flights goes on sale.
function newDay(world, save, at) {
  const { routes } = outline(save); beginQueued(world, save, at);
  const was = { ...save, fleet: structuredClone(save.fleet) }, day = daysSince(world, save, at), asked = turns('daily', world, save, at, at);
  // An aircraft can't leave the fleet while it's in the air, so it goes back until it lands.
  for (const plane of was.fleet) if (!planeOf(save, plane.id) && save.flights.some((f) => f.aircraft === plane.id && f.left && !f.landed)) save.fleet.push(plane);
  const { stopped } = layAgain(world, was, save, at, true); sellChanged(world, save, at, asked);
  stopTooFar(world, save, at); tellChanges(world, save, at, { fleet: was.fleet, routes }); tellAll(world, save, at, stopped.filter((t) => planeOf(save, t.aircraft)).map((t) => ({ kind: 'week-stopped', aircraft: planeOf(save, t.aircraft) })));
  for (const { system, bill, amount, ...more } of billsOn(world, save, at, day)) if (Math.round(amount)) enter(save, { at, kind: 'bill', bill, amount: -Math.round(amount), ...more });
  const from = save.onSaleUntil; save.onSaleUntil = nextMidnight(world, save, at) + windowMs(world);
  const made = [...save.timetables, ...save.queued].flatMap((t) => putOnSale(world, save, t, from, save.onSaleUntil, at)).sort(inOrder); save.flights.push(...made); setWants(world, save, made, at);
  const { keepDays, keepNotes } = world.flying; save.notes = save.notes.slice(-keepNotes); save.cancelled = save.cancelled.filter((f) => f.at > at - keepDays * DAY);
}

// Flights further than their aircraft really goes stop at a midnight, from a set day on (data/range-rules.json): until then they carry on as they were. Every flight that needs them goes too, and whoever had booked is looked after for nothing.
function stopTooFar(world, save, at) {
  const { why, perPassenger } = world.rangeRules.stops; if (!hasStopped(world, localAt(at, homeZone(world, save)).day)) return;
  const gone = new Map(), left = (t) => { const plan = planFor(world, planeOf(save, t.aircraft), save); let { legs } = t; for (let x = tooFar(world, plan, legs); x; x = tooFar(world, plan, legs)) { legs = without(legs, goneWith(plan, legs, x.route, at)); gone.set(`${t.aircraft} ${x.route}`, { aircraft: t.aircraft, route: x.route, over: x.over }); } return legs === t.legs ? null : legs; };
  const weeks = [...save.timetables.map((t) => [t, left(t)]), ...save.queued.map((q) => [q, left(q)])], mine = new Set(weeks.filter(([, legs]) => legs).map(([t]) => t.aircraft)); if (!mine.size) return;
  const had = bookingsOn(world, save, mine, at), kept = new Map(had.map(({ f, ...x }) => [f.id, { ...x, onSaleAt: f.onSaleAt }])), of = (list, aircraft) => weeks.find(([t]) => t.aircraft === aircraft && list.includes(t)) ?? [], { timetables, queued } = save;
  for (const aircraft of mine) {
    const [t, legs] = of(timetables, aircraft), [q, next] = of(queued, aircraft); if (layWeek(world, save, { aircraft, legs: legs ?? t?.legs ?? [], fares: {}, atOnce: true }, at, kept).problem) layWeek(world, save, { aircraft, legs: [], fares: {}, atOnce: true }, at);
    if (q) layWeek(world, save, { aircraft, legs: next ?? q.legs, fares: {}, from: q.cut, later: true, fair: q.fair }, at, kept);
  }
  lookAfter(world, save, had, at, () => why, perPassenger); tellAll(world, save, at, [...mine].map((aircraft) => ({ kind: 'week-started', aircraft })));
  for (const x of gone.values()) { save.nextNoteId = (save.nextNoteId ?? 0) + 1; save.notes.push({ ...x, registration: planeOf(save, x.aircraft).registration, id: save.nextNoteId, at, system: 'inbox', kind: 'too-far' }); }
}

// The routes in the player's weeks that are too far for the aircraft on them, and the moment they stop, for the warnings: [{ plane, route, over, at }].
export function farFlights(world, save) {
  const day = stopDay(world); if (day === null) return []; const at = momentOf(day, 0, homeZone(world, save)), found = new Map();
  for (const t of [...save.timetables, ...save.queued]) { const plane = planeOf(save, t.aircraft), { craft } = planFor(world, plane, save); for (const x of t.legs) { const route = routeId(x.from, x.to), over = marketOf(world, x.from, x.to).km - craft.rangeKm; if (x.days.length && over > 0) found.set(`${plane.id} ${route}`, { plane, route, over, at }); } }
  return [...found.values()];
}

// Weeks that were waiting for today take over from the ones flown until now.
function beginQueued(world, save, at) {
  const due = save.queued.filter((q) => q.cut <= at); if (!due.length) return;
  save.queued = save.queued.filter((q) => !due.includes(q)); save.timetables = [...save.timetables.filter((t) => !due.some((q) => q.aircraft === t.aircraft)), ...due.filter((q) => q.legs.length).map(({ cut, fair, ...week }) => week)].sort((a, b) => a.aircraft - b.aircraft);
  tellAll(world, save, at, due.map((q) => ({ kind: 'week-started', aircraft: q.aircraft })));
}

// Bills still to come from every part of the airline, between two moments.
export function billsDue(world, save, from, until) {
  const list = []; for (let at = nextMidnight(world, save, from); at <= until; at = nextMidnight(world, save, at)) list.push(...billsOn(world, save, at, daysSince(world, save, at)).map((b) => ({ ...b, at })));
  return list;
}

function flyTo(world, save, until) {
  for (let at = nextMidnight(world, save, save.advancedTo); at <= until; at = nextMidnight(world, save, at)) { runUntil(world, save, at); newDay(world, save, at); }
  runUntil(world, save, until);
}
// A copy to carry on from. Work that a save from before has running for days is cut short first, and those aircraft fly their weeks again.
function begin(world, before) { const save = copy(world, before); if (cutShort(world, save)) layAgain(world, before, save, save.advancedTo, true); return save; }
export function advance(before, until, world) {
  if (until <= before.advancedTo) return before;
  const save = begin(world, before); flyTo(world, save, until); return save;
}
// The same as advance, a stretch of ms at a time, so whoever is waiting can be shown how far along it is. Gives the moment reached after each stretch, and the airline at the end.
export function* inSteps(before, until, world, ms) {
  if (until <= before.advancedTo) return before;
  const save = begin(world, before); while (save.advancedTo < until) { flyTo(world, save, Math.min(until, save.advancedTo + ms)); yield save.advancedTo; } return save;
}

// When a new week can begin: today's flights stay as they are, and the new times start from the first flight that leaves from where the aircraft will be.
// empty is a flight without passengers to get it there, if none of its new flights leave from where it is.
// from holds everything back until a moment, for weeks that have to change hands at the same time.
// atOnce changes today's flights too: only one in the air, or late from yesterday, still goes.
export function startOf(world, save, plane, legs, clock, from = 0, atOnce = false) {
  // A clock that has been put back can't undo flights that have already left.
  const now = Math.max(clock, save.advancedTo);
  const plan = planFor(world, plane, save), zone = homeZone(world, save), mine = save.flights.filter((f) => f.aircraft === plane.id && !f.landed).sort(inOrder), midnight = Math.max(from, atOnce ? now : momentOf(localAt(now, zone).day + 1, 0, zone));
  const stay = mine.filter((f) => f.left || f.plannedLeavesAt < midnight), last = stay.at(-1), cut = stay.length ? midnight : now, place = last?.to ?? plane.at;
  const soonest = Math.max(now + world.flying.noticeMinutes * MINUTE, stay.length ? midnight : 0, plane.readyAt ?? 0, from), after = (from, landed, next) => landed + plan.ground(from, next).minutes * MINUTE;
  const soon = flightsBetween(plan, legs, soonest, soonest + 2 * WEEK.length * DAY), here = soon.find((o) => o.from === place && (!last || o.leavesAt >= after(last, last.plannedLandsAt, o)));
  if (here) return { at: here.leavesAt, first: here, cut, place, empty: null };
  // An empty flight sells no seats, so it needs no notice: it goes as soon as the aircraft can, after the turnaround from whatever it flew last.
  const before = last ?? save.flights.filter((f) => f.aircraft === plane.id && f.landed).sort(inOrder).at(-1), free = Math.max(now, plane.readyAt ?? 0, from);
  let problem = { problem: 'none' };
  for (const o of soon) {
    const [, next] = wayThere(world, plan, place, o.from, longEnough) ?? []; if (!next) { problem = { problem: 'range', to: o.from, km: plan.trip(place, o.from).km }; continue; }
    const empty = emptyWay(world, save, plane, o.from, { from: place, earliest: before ? Math.max(free, after(before, before.landed ? before.landsAt : before.plannedLandsAt, { from: place, to: next })) : free, fuelAt: now });
    if (after(empty.legs.at(-1), empty.landsAt, o) <= o.leavesAt) return { at: o.leavesAt, first: o, cut, place, empty };
  }
  return { ...problem, cut, place };
}

// Whoever has booked keeps their seat and price. Everyone else sees the fare as it is now.
function sellAgain(world, save, f, now) {
  const { sold, sales, by, joined } = bookedBy(world, f, now), plan = planFor(world, planeOf(save, f.aircraft), save), fare = fareFor(world, save, save.routes.find((r) => r.id === f.route), f.from, f.day, f.number);
  Object.assign(f, { held: sold, heldSales: sales, since: Math.max(now, f.onSaleAt), ...pricesOn(world, save, plan.craft, f.route, fare, sold, by, f.number) }); if (joined) f.had = joined;
}
// Gives people from another flight a seat on this one, at what they paid. How many others want it stays as it was. by is who has a seat in which cabin; anyone else sits wherever there is one.
function seatMore(world, f, now, { people, sales, by }) {
  const is = bookedBy(world, f, now), held = is.sold + people, seated = Object.fromEntries((f.cabins ?? []).map((c) => [c.id, (is.by?.[c.id] ?? 0) + (by[c.id] ?? 0)]));
  Object.assign(f, { held, heldSales: is.sales + sales, since: Math.max(now, f.onSaleAt), ...(f.cabins && { cabins: seatBooked(f.cabins, held, seated) }) }); if (is.joined) f.had = is.joined;
}

// Starts a week for one aircraft, or changes the one it has. from is a midnight at home when it should wait for a date; the flights change then, but fares change now. fares are by route. People who have booked keep their seat on the same flight number that day.
// ask is for only finding out what it would do to those who booked: how many others want each flight is then left out, which is nearly all of the work with a big airline.
export function startWeek(before, week, clock, world, ask = false) {
  const now = Math.max(clock, before.advancedTo), save = copy(world, advance(before, now, world)), was = outline(save), had = bookingsOn(world, save, new Set([week.aircraft]), now);
  // Nothing new can be started while the airline owes money, but what already flies can still be changed.
  if (save.cash < 0 && week.legs.some((x) => x.days.length && !was.routes.has(routeId(x.from, x.to)))) return { save: before, problem: 'money' };
  const later = week.from > nextMidnight(world, save, now), start = layWeek(world, save, { ...week, from: later ? week.from : 0, later, fair: later, ask }, now); if (start.problem) return { save: before, ...start };
  const dropped = lookAfter(world, save, had, now);
  if (!later) tellAll(world, save, now, [{ kind: 'week-started', aircraft: week.aircraft }]);
  forgetFares(save); tellChanges(world, save, now, was); return { save, start, dropped };
}
// A flight number that is free again starts without the fare its last flight had.
function forgetFares(save) { const { flights } = save.pricing ?? {}; if (!flights || !Object.keys(flights).length) return; const taken = numbersTaken(save); save.pricing = { ...save.pricing, flights: Object.fromEntries(Object.entries(flights).filter(([n]) => taken.has(Number(n)))) }; }
// A route has a fare of its own once it costs something else than the airline's.
function priced(world, save, now, { byDay, own, ...r }, { byDay: days, ...x }) { const next = r.ends.map((iata) => fareOn(x, iata)), mine = next.join() === r.fares?.join() ? own : next.join() !== airlineFares(world, save, r.ends, now).join(); return ({ ...r, fares: next, ...(mine && { own: true }), ...(days && Object.keys(days).length ? { byDay: { ...days } } : {}) }); }
// New fares on a route, without changing anyone's week. Whoever has booked keeps the fare they paid.
export function setRouteFares(before, id, fares, clock, world) {
  const now = Math.max(clock, before.advancedTo), save = copy(world, advance(before, now, world)), was = outline(save);
  save.routes = save.routes.map((r) => (r.id === id ? priced(world, save, now, r, fares) : r));
  const others = save.flights.filter((f) => f.seats && waiting(f) && f.route === id);
  others.forEach((f) => sellAgain(world, save, f, now)); setWants(world, save, others, now, true);
  forgetFares(save); tellChanges(world, save, now, was); return { save };
}
function layWeek(world, save, { aircraft, legs, fares, from, later = false, fair = false, ask = false, atOnce = false }, now, kept = new Map()) {
  const plane = planeOf(save, aircraft), start = legs.length ? startOf(world, save, plane, legs, now, from, atOnce) : { cut: startOf(world, save, plane, legs, now, from, atOnce).cut };
  if (start.problem) return start;
  const going = save.flights.filter((f) => f.aircraft === aircraft && !f.left && f.plannedLeavesAt >= start.cut), held = new Map(going.map((f) => [f.id, { ...bookedBy(world, f, now), onSaleAt: f.onSaleAt }]));
  save.flights = save.flights.filter((f) => !going.includes(f)); for (const [id, x] of kept) if (!held.has(id)) held.set(id, x);
  save.routes = save.routes.map((r) => (fares[r.id] ? priced(world, save, now, r, fares[r.id]) : r));
  for (const x of legs) {
    const id = routeId(x.from, x.to); if (!save.routes.some((r) => r.id === id)) save.routes = [...save.routes, priced(world, save, now, { id, ends: fares[id].ends, openedAt: now }, fares[id])];
    for (const iata of [x.from, x.to]) if (!save.stations.some((p) => p.iata === iata)) save.stations.push({ iata, openedAt: now });
  }
  save.routes = reopened(save.routes, new Set(legs.map((x) => routeId(x.from, x.to))));
  save.queued = save.queued.filter((q) => q.aircraft !== aircraft);
  const cut = Math.max(start.cut, from ?? 0), timetable = legs.length || later ? { aircraft, legs: legs.map((x) => ({ ...x })), since: start.at ?? cut, ...(later && { cut, ...(fair && { fair }) }) } : null;
  if (later) save.queued.push(timetable); else save.timetables = [...save.timetables.filter((t) => t.aircraft !== aircraft), ...(timetable ? [timetable] : [])].sort((a, b) => a.aircraft - b.aircraft);
  if (start.empty) save.flights.push(...start.empty.legs.map((x) => emptyFlight(world, aircraft, x, now)));
  const made = timetable ? putOnSale(world, save, timetable, now, save.onSaleUntil, now, held) : [];
  // The airline's other flights on these routes win or lose passengers too, and new fares only count for people who haven't booked.
  const touched = new Set([...going.map((f) => f.route), ...made.map((f) => f.route), ...Object.keys(fares)]), others = save.flights.filter((f) => f.seats && waiting(f) && touched.has(f.route));
  others.forEach((f) => sellAgain(world, save, f, now)); save.flights = [...save.flights, ...made].sort(inOrder); others.push(...sortHired(world, save, now).filter((f) => !others.includes(f) && !made.includes(f))); if (!ask) setWants(world, save, [...others, ...made], now, true);
  if (made.length) save.milestones.route = true;
  return start;
}

// The flights that go with one the player cancels: it and the ones after it, until the aircraft is back where it started. Null while the way back isn't on sale yet.
export function goesWith(save, id) {
  const f = save.flights.find((x) => x.id === id); if (!f || f.left) return null; const list = save.flights.filter((x) => x.aircraft === f.aircraft && !x.left).sort(inOrder), rest = list.slice(list.indexOf(f)), end = rest.findIndex((x) => x.to === f.from); return end < 0 ? null : rest.slice(0, end + 1);
}
// Cancels one flight and the ones that go with it. Everyone who had booked is looked after, as with any other cancelled flight, and it stays cancelled when the week changes.
export function callOff(before, id, clock, world, ask = false) {
  const now = Math.max(clock, before.advancedTo), save = copy(world, advance(before, now, world)), list = goesWith(save, id); if (!list) return { save: before, problem: 'back' };
  if (list[0].leavesAt - now < world.flying.boardingMinutes * MINUTE) return { save: before, problem: 'boarding' };
  return { save, dropped: strike(world, save, list, () => world.flying.cancelled.chosen, now, ask), flights: list.length };
}

// Takes back a week that waits for its date, and puts the one flown now on sale again.
function dropQueued(world, save, aircraft, now, ask = false) { save.queued = save.queued.filter((q) => q.aircraft !== aircraft); const t = save.timetables.find((x) => x.aircraft === aircraft); return layWeek(world, save, { aircraft, legs: t?.legs ?? [], fares: {}, ask }, now); }
export function cancelQueued(before, aircraft, clock, world, ask = false) {
  const now = Math.max(clock, before.advancedTo), save = copy(world, advance(before, now, world)); const waits = save.queued.find((q) => q.aircraft === aircraft); if (!waits) return { save: before, problem: 'gone' };
  const had = waits.fair ? bookingsOn(world, save, new Set([aircraft]), now) : [], done = dropQueued(world, save, aircraft, now, ask); return done.problem ? { save: before, ...done } : { save, dropped: lookAfter(world, save, had, now) };
}
// What starting a week would do to people who have booked on this aircraft, as lookAfter tells it, before it is done.
export function upsetBy(before, week, clock, world) { const done = startWeek(before, week, clock, world, true); return done.problem ? { lost: 0, moved: 0, left: 0, cost: 0, flights: 0, safe: null, problem: done.problem } : done.dropped; }

// Gives several aircraft new weeks at once, such as two that swap. Whoever has booked keeps their seat on the same flight number, whichever aircraft flies it.
// dropped is what happened to those who had booked and lost their seat (see lookAfter).
export function layWeeks(before, weeks, clock, world) {
  const now = Math.max(clock, before.advancedTo), save = copy(world, advance(before, now, world)), was = outline(save), mine = new Set(weeks.map((w) => w.aircraft)), starts = new Map(), had = bookingsOn(world, save, mine, now);
  const kept = new Map(had.map(({ f, ...x }) => [f.id, { ...x, onSaleAt: f.onSaleAt }]));
  const at = weeks[0].from ?? 0, later = at > nextMidnight(world, save, now); for (const { aircraft } of weeks) layWeek(world, save, { aircraft, legs: [], fares: {}, ...(later && { from: at, later, fair: true }) }, now);
  for (const week of weeks) { if (later && !week.legs.length) continue; const start = layWeek(world, save, { ...week, later, fair: later }, now, kept); if (start.problem) return { save: before, ...start, aircraft: week.aircraft }; if (week.legs.length) starts.set(week.aircraft, start.at); }
  const dropped = lookAfter(world, save, had, now);
  if (!later) tellAll(world, save, now, weeks.map((w) => ({ kind: 'week-started', aircraft: w.aircraft, swapped: true })));
  tellChanges(world, save, now, was); return { save, starts, dropped };
}

// Takes a route out of every week, the ones that wait for their date too, and marks it closed. cut gives what is left of a week's legs (sim/close-route.js). Today's flights still go, and whoever had booked on a later one is looked after.
export function closeWeeks(before, id, cut, clock, world) {
  const now = Math.max(clock, before.advancedTo), save = copy(world, advance(before, now, world)), was = outline(save), left = (t) => { const legs = cut(t); return legs === t.legs ? null : legs; };
  const running = save.timetables.map((t) => [t, left(t)]), queued = save.queued.map((q) => [q, left(q)]), mine = new Set([...running, ...queued].filter(([, legs]) => legs).map(([t]) => t.aircraft)), had = bookingsOn(world, save, mine, now), kept = new Map(had.map(({ f, ...x }) => [f.id, { ...x, onSaleAt: f.onSaleAt }]));
  for (const aircraft of mine) {
    const [t, legs] = running.find(([x]) => x.aircraft === aircraft) ?? [], [q, next] = queued.find(([x]) => x.aircraft === aircraft) ?? [];
    const done = layWeek(world, save, { aircraft, legs: legs ?? t?.legs ?? [], fares: {} }, now, kept); if (done.problem) return { save: before, ...done, aircraft };
    if (q) { const then = layWeek(world, save, { aircraft, legs: next ?? q.legs, fares: {}, from: q.cut, later: true, fair: q.fair }, now, kept); if (then.problem) return { save: before, ...then, aircraft }; }
  }
  save.drafts = save.drafts.filter((d) => !d.legs.some((x) => routeId(x.from, x.to) === id)); save.opened = (save.opened ?? []).filter((x) => x !== id); save.routes = save.routes.map((r) => (r.id === id ? { ...r, closed: now } : r));
  const { closed: why, closedPerPassenger } = world.flying.droppedByChange, dropped = lookAfter(world, save, had, now, () => why, closedPerPassenger); tellAll(world, save, now, [...mine].map((aircraft) => ({ kind: 'week-started', aircraft })));
  forgetFares(save); tellChanges(world, save, now, was); return { save, dropped };
}

// The first leg this aircraft can't reach, as weekProblems tells it (sim/routes.js). Losing extra fuel tanks makes a week that was fine too far, and so does a cabin with more seats.
function tooFar(world, { craft }, legs) { const x = legs.find((l) => l.days.length && marketOf(world, l.from, l.to).km > craft.rangeKm); return x ? { kind: 'range', route: routeId(x.from, x.to), over: marketOf(world, x.from, x.to).km - craft.rangeKm } : null; }
// What a change to an aircraft spoils about its week. A week that was already too far before the change is left as it is.
const spoilt = (world, plan, was, legs, before, now) => (!tooFar(world, was, before) && tooFar(world, plan, legs)) || check(plan, legs, now)[0];

// Every aircraft's week in next, a changed copy of the airline. Turnarounds can get longer or shorter, so flights that wait for the aircraft move to their new times.
// problem is the first week that worked before and would not any more. again is the weeks that have to be put on sale anew.
export function weeksWith(world, save, next, now, force = false) {
  const monday = refMonday(now), timetables = [], again = [], stopped = [];
  for (const t of save.timetables) {
    const plane = planeOf(next, t.aircraft), old = planeOf(save, t.aircraft); if (!plane) { stopped.push(t); continue; }
    const plan = planFor(world, plane, next), was = planFor(world, old, save); if (plan === was && plane.readyAt === old.readyAt) { timetables.push(t); continue; }
    const legs = settle(plan, t.legs, monday), problem = spoilt(world, plan, was, legs, t.legs, now);
    if (problem && (problem.kind === 'range' || !check(was, t.legs, now).length)) { if (force) { stopped.push(t); continue; } return { problem, aircraft: t.aircraft }; }
    const moved = JSON.stringify(legs) !== JSON.stringify(t.legs), week = moved ? { ...t, legs } : t; timetables.push(week); if (moved || craftKey(plane) !== craftKey(old) || plane.readyAt !== old.readyAt) again.push(week);
  }
  return { timetables, again, stopped };
}
// Puts right the weeks of every aircraft that something was changed about. force stops a week that can't be flown any more, for when nobody is there to ask.
function layAgain(world, old, save, now, force = false) {
  const weeks = weeksWith(world, old, save, now, force); if (weeks.problem) return weeks;
  const gone = new Set(save.fleet.map((a) => a.id)); if (save.flights.some((f) => !gone.has(f.aircraft) && f.left && !f.landed)) return { problem: { kind: 'flying' } };
  save.flights = save.flights.filter((f) => f.left || gone.has(f.aircraft)); save.timetables = save.timetables.filter((t) => gone.has(t.aircraft)); const later = save.queued.filter((q) => gone.has(q.aircraft)), kept = new Map(save.flights.filter((f) => f.seats && waiting(f) && later.some((q) => q.aircraft === f.aircraft)).map((f) => [f.id, { ...bookedBy(world, f, now), onSaleAt: f.onSaleAt }])); save.queued = later;
  for (const t of weeks.stopped) if (gone.has(t.aircraft)) layWeek(world, save, { aircraft: t.aircraft, legs: [], fares: {} }, now);
  for (const week of weeks.again) if (layWeek(world, save, { ...week, fares: {} }, now, kept).problem) { if (!force) return { problem: { kind: 'start' }, aircraft: week.aircraft }; layWeek(world, save, { aircraft: week.aircraft, legs: [], fares: {} }, now); weeks.stopped.push(week); }
  // A week that waits for its date is put back after the one before it, with any new turnaround times. One that can't be flown any more is taken back.
  for (const q of later) {
    const plane = planeOf(save, q.aircraft), was = planeOf(old, q.aircraft), plan = planFor(world, plane, save); if (save.queued.includes(q) && plan === planFor(world, was, old) && plane.readyAt === was.readyAt) continue;
    const legs = settle(plan, q.legs, refMonday(now)), problem = spoilt(world, plan, planFor(world, was, old), legs, q.legs, now); if (!problem && !layWeek(world, save, { aircraft: q.aircraft, legs, fares: {}, from: q.cut, later: true, fair: q.fair }, now, kept).problem) continue;
    if (!force) return { problem: problem ?? { kind: 'start' }, aircraft: q.aircraft }; dropQueued(world, save, q.aircraft, now);
  }
  return weeks;
}
// The one way a page changes a part of the airline. change gets that part, the airline and what it can do, and may give back { problem } to change nothing.
export function act(before, clock, world, system, change) {
  const now = Math.max(clock, before.advancedTo), old = advance(before, now, world), save = copy(world, old), out = handFor(world, save, now, system), answer = change(save[system], save, out);
  if (answer?.problem) return { save: before, ...answer };
  const weeks = layAgain(world, old, save, now); if (weeks.problem) return { save: before, problem: weeks.problem, aircraft: weeks.aircraft };
  let dropped = null; if (out.asked.chosen) { const held = cantWait(world, old, save); dropped = strike(world, save, [...held.keys()], (f) => held.get(f), now, false, bookingsOn(world, old, new Set(old.fleet.map((a) => a.id)), now)); }
  sellChanged(world, save, now, [out.asked]); tellChanges(world, save, now, outline(old));
  return { save, answer, ...(dropped && { dropped }) };
}
// Changes what passengers get, and any fares given with it. If a week no longer works, nothing is changed and the aircraft it happened to comes back with the reason.
export function changeService(before, service, clock, world, fares = {}) {
  const now = Math.max(clock, before.advancedTo), old = advance(before, now, world), save = { ...copy(world, old), service };
  // Plans that are not running yet move with the route, unless the player had already given them their own fare.
  const was = new Map(save.routes.map((r) => [r.id, r.fares.join()])), move = ([id, x]) => [id, fares[id] && x.fares.join() === was.get(id) ? { ...x, fares: [...fares[id].fares] } : x];
  save.drafts = save.drafts.map((d) => ({ ...d, fares: Object.fromEntries(Object.entries(d.fares).map(move)) }));
  save.routes = save.routes.map((r) => (fares[r.id] ? { ...r, fares: [...fares[r.id].fares], own: true } : r));
  const weeks = layAgain(world, old, save, now); if (weeks.problem) return { save: before, problem: weeks.problem, aircraft: weeks.aircraft };
  sellChanged(world, save, now, [{ all: true }]);
  return { save };
}

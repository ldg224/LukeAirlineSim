// The airline's network as a whole: the airports it serves, its flight numbers, every single flight, and what one is likely to make.
import { MINUTE, HOUR, DAY, WEEK, localAt, mondayOf, weekday } from './clock.js';
import { freightOn } from './cargo.js';
import { gatePlan } from './gates.js';
import { loadLimit } from './payload.js';
import { crewOn, pilotsOn } from './personnel.js';
import { cabinsOn } from './seating.js';
import { effectOn, usualTimes } from './service.js';
import { swaysOf } from './systems.js';
import { airportOf, landingAppeal, leavingAppeal, routeId } from './demand.js';
import { airportWeekly, flightMoney } from './costs.js';
import { advance, bookedBy, carries, marketAt, marketToday, planFor } from './live.js';
import { flownRoutes } from './routes.js';
import { numbered, numbersSold, numbersTaken, flightsOn, partnerOf, refMonday } from './timetable.js';

const add = (list, of) => list.reduce((sum, x) => sum + of(x), 0);
const planeOf = (save, id) => save.fleet.find((a) => a.id === id);

// The airports the airline flies to and the routes between them, busiest first.
export function networkOf(save) {
  const routes = flownRoutes(save).sort((a, b) => b.flights - a.flights), airports = new Map();
  for (const { route, flights } of routes) route.ends.forEach((iata, i) => {
    const a = airports.get(iata) ?? { iata, flights: 0, routes: [] };
    a.flights += flights; a.routes.push({ route, flights, to: route.ends[1 - i] }); airports.set(iata, a);
  });
  return { routes, flights: add(routes, (r) => r.flights), airports: [...airports.values()].sort((a, b) => b.flights - a.flights || b.routes.length - a.routes.length || (a.iata < b.iata ? -1 : 1)) };
}

// The lines on the Dashboard's map, each pair of airports once: the routes in the week, flights still to come that carry something, and whatever is in the air. An empty flight to get an aircraft somewhere has a line only while it flies.
export function linesOn(save, now) {
  const pairs = [...flownRoutes(save).map((x) => x.route.ends), ...save.flights.filter((f) => f.landsAt > now && (carries(f) || f.leavesAt <= now)).map((f) => [f.from, f.to])];
  return [...new Map(pairs.map((ends) => [routeId(...ends), [...ends].sort()])).values()];
}

// Every flight number in use, with its local times in a normal week.
export function numbersOf(world, save, now) {
  const monday = refMonday(now);
  return save.timetables.flatMap((t) => {
    const plane = planeOf(save, t.aircraft), plan = planFor(world, plane, save), week = flightsOn(plan, t.legs, monday, monday + WEEK.length - 1);
    return t.legs.filter((leg) => leg.days.length).map((leg) => {
      const f = week.find((x) => x.n === leg.n), { minutes, km } = plan.trip(leg.from, leg.to), [leaves, lands] = [localAt(f.leavesAt, f.zones[0]), localAt(f.landsAt, f.zones[1])];
      return { n: leg.n, leg, plane, from: leg.from, to: leg.to, route: routeId(leg.from, leg.to), days: leg.days, minutes, km, leaves: leaves.minutes, lands: lands.minutes, nextDay: lands.day - leaves.day };
    });
  }).sort((a, b) => a.n - b.n);
}
// The same, with every other flight that holds a number: those waiting to start have starts, the moment they do, and those in a week the player hasn't started have draft, that week. A number is listed once, as it flies now if it does.
export function everyNumber(world, save, now) {
  const list = numbersOf(world, save, now), seen = new Set(list.map((x) => x.n)), add = (weeks, more) => { for (const t of weeks) if (planeOf(save, t.aircraft)) for (const x of numbersOf(world, { ...save, timetables: [t] }, now)) if (!seen.has(x.n)) { seen.add(x.n); list.push({ ...x, ...more(t) }); } };
  add(save.queued ?? [], (t) => ({ starts: t.since })); add(save.drafts, (t) => ({ draft: t })); return list.sort((a, b) => a.n - b.n);
}
// Which flight has a number, and where: { leg, aircraft, starts }, with starts false in a week the player hasn't started, or null.
export function holderOf(save, n) {
  const find = (weeks, starts) => { for (const t of weeks) { const leg = t.legs.find((x) => x.n === n); if (leg) return { leg, aircraft: t.aircraft, starts }; } return null; };
  return find(save.timetables, true) ?? find(save.queued ?? [], true) ?? find(save.drafts, false);
}

// Flights that leave on one local day at home, first to last. Cancelled ones are in the list too.
export const flightsOnDay = (save, day, zone) => [...save.flights, ...save.cancelled].filter((f) => localAt(f.plannedLeavesAt, zone).day === day).sort((a, b) => a.plannedLeavesAt - b.plannedLeavesAt || a.number - b.number);
export const flightById = (save, id) => save.flights.find((f) => f.id === id) ?? save.cancelled.find((f) => f.id === id);
export const isCancelled = (f) => f.at !== undefined;
export function stateOf(world, f, now) {
  if (isCancelled(f)) return 'cancelled';
  return f.landsAt <= now ? 'landed' : f.leavesAt <= now ? 'air' : f.leavesAt - now < world.flying.boardingMinutes * MINUTE ? 'boarding' : 'planned';
}
export const isLate = (world, f) => !isCancelled(f) && f.lateMinutes >= world.flying.lateAfterMinutes;

// Passengers and money for one flight: what really happened once it has left, and until then what is likely if bookings go on as usual.
export function outlook(world, save, f) {
  if (isCancelled(f)) return { sold: 0, sales: 0, money: {}, profit: 0, sure: true };
  if (f.left) return { sold: f.sold, sales: f.sales, money: f.money ?? {}, profit: f.profit, sure: true };
  const { sold, sales, by } = bookedBy(world, f, f.plannedLeavesAt), money = moneyWith(world, save, f, sold, sales, by);
  return { sold, sales, money, profit: add(Object.values(money), (x) => x), sure: false };
}
function moneyWith(world, save, f, sold, sales, by) {
  const plane = planeOf(save, f.aircraft), { craft, ...plan } = planFor(world, plane, save), { km, abroad, hours } = plan.trip(f.from, f.to);
  const { made, spent } = flightMoney(world, save, { plane, craft, number: f.number, from: f.from, to: f.to, km, abroad, hours, leavesAt: f.leavesAt, day: f.day, by, empty: !carries(f), ...(f.contract && { contract: f.contract }) }, sold, sales);
  return Object.fromEntries([...Object.entries(made), ...Object.entries(spent).map(([kind, cost]) => [kind, -cost])].map(([kind, x]) => [kind, Math.round(x)]).filter(([, x]) => x));
}

// This flight's part of the weekly bills: rent by the hours the aircraft flies, and each airport's bill by the flights that use it.
export function sharesOf(world, save, f) {
  const plane = planeOf(save, f.aircraft); if (!plane || !carries(f)) return { leases: 0, airports: 0 };
  const plan = planFor(world, plane, save), legs = save.timetables.find((t) => t.aircraft === plane.id)?.legs ?? [], hours = add(legs, (x) => x.days.length * plan.trip(x.from, x.to).hours), all = save.timetables.flatMap((t) => t.legs);
  const using = (iata) => add(all.filter((x) => x.from === iata || x.to === iata), (x) => x.days.length), airport = (iata) => (using(iata) ? airportWeekly(world, airportOf(world, iata)) / using(iata) : 0);
  return { leases: hours ? Math.round((plane.weekly * plan.trip(f.from, f.to).hours) / hours) : 0, airports: Math.round(airport(f.from) + airport(f.to)) };
}
// How full a flight has to be to pay for itself, its part of the weekly bills included. null when it can't, however full it is.
export function breakEven(world, save, f) {
  if (!f.seats || !planeOf(save, f.aircraft)) return null;
  const { sold, sales } = outlook(world, save, f), each = sold ? sales / sold : f.each ?? 0, profit = (people) => add(Object.values(moneyWith(world, save, f, people, people * each)), (x) => x), shares = sharesOf(world, save, f), empty = profit(0) - shares.leases - shares.airports, perHead = (profit(f.seats) - profit(0)) / f.seats;
  const share = perHead > 0 ? -empty / perHead / f.seats : Infinity; return share <= 1 ? Math.max(0, share) : null;
}

// What about a flight is worth a look, most serious first.
export function flagsOf(world, save, f, now) {
  if (isCancelled(f)) return ['cancelled'];
  const { emptyBelow, soldOutHours } = world.flying.attention, list = []; if (isLate(world, f)) list.push('late'); if (f.freight && outlook(world, save, f).profit < 0) list.push('loss'); if (!f.seats) return list;
  const { sold, profit } = outlook(world, save, f), booked = bookedBy(world, f, now).sold;
  if (profit < 0) list.push('loss');
  if (sold / f.seats < emptyBelow) list.push('quiet');
  if (!f.left && booked >= f.seats && f.leavesAt - now > soldOutHours * HOUR) list.push('sold-out');
  return list;
}

// How a flight sold, from the day it went on sale until it left, as [moment, share of the seats].
export function sellingOf(world, f, points) {
  // Once it has left, the way it sold is worked out again, and ends at the number who really flew.
  const open = { ...f, left: false }, end = f.left ? f.sold : f.seats; return Array.from({ length: points + 1 }, (_, i) => [f.onSaleAt + ((f.plannedLeavesAt - f.onSaleAt) * i) / points, i]).map(([ms, i]) => [ms, (f.left && i === points ? end : Math.min(end, bookedBy(world, open, ms).sold)) / f.seats]);
}

// The flights its aircraft makes just before and after, with the time on the ground between them.
export function besideOf(world, save, f) {
  const plane = planeOf(save, f.aircraft); if (!plane) return { before: null, after: null };
  const list = save.flights.filter((x) => x.aircraft === f.aircraft).sort((a, b) => a.plannedLeavesAt - b.plannedLeavesAt), i = list.indexOf(f), plan = planFor(world, plane, save);
  const ground = (a, b) => (a && b && a.to === b.from ? { needs: plan.ground(a, b).minutes, planned: Math.round((b.plannedLeavesAt - a.plannedLandsAt) / MINUTE) } : null);
  return { before: list[i - 1] ?? null, after: list[i + 1] ?? null, groundBefore: ground(list[i - 1], f), groundAfter: ground(f, list[i + 1]) };
}

// How some of the airline's flights have done, from the ones that have landed and are still kept.
export function resultsOf(world, flights) {
  const list = flights.filter((f) => f.landed), seats = add(list, (f) => f.seats);
  return { flights: list.length, seats, sold: add(list, (f) => f.sold), load: seats ? add(list, (f) => f.sold) / seats : null, onTime: list.length ? list.filter((f) => !isLate(world, f)).length / list.length : null, profit: add(list, (f) => f.profit), sales: add(list, (f) => f.sales ?? 0) };
}

// Every flight has a number of its own. The one the other way that belongs with it, or undefined. Flights that have landed keep the number they flew with.
export const otherWay = (legs, n) => { const leg = legs.find((x) => x.n === n); return leg && partnerOf(legs, leg)?.n; };
export const emptyNumbers = (world, save) => save.fleet.map((a) => world.flying.emptyNumber + a.id - 1);
export const inRange = (world, n) => Number.isInteger(n) && n >= world.flying.numbers.lowest && n <= world.flying.numbers.highest;
// A date can hold a number only once, so one that has already flown or been cancelled on a day can't go to another flight still to leave that day.
const idWith = (f, names) => f.id.replace(String(f.number), String(names.get(f.number) ?? f.number));
const hasFlown = (save, names) => { const done = new Set([...save.flights.filter((f) => f.landed), ...(save.cancelled ?? [])].map((f) => f.id)); return save.flights.some((f) => !f.landed && names.get(f.number) !== undefined && names.get(f.number) !== f.number && done.has(idWith(f, names))); };
export const numberProblem = (world, save, n, wanted) => numbersFrom(world, save, [n], wanted).problem;
// The numbers a new flight on one route can't have while an aircraft's week is planned. again is its own flights on this route that the plan no longer has, whose numbers it can have back.
export function numbersFor(world, save, draft, route) {
  const taken = numbersTaken({ timetables: save.timetables.filter((t) => t.aircraft !== draft.aircraft), drafts: save.drafts.filter((d) => d.aircraft !== draft.aircraft), queued: save.queued }, draft), legs = save.timetables.find((t) => t.aircraft === draft.aircraft)?.legs ?? [], again = legs.filter((x) => !taken.has(x.n) && routeId(x.from, x.to) === route);
  for (const x of legs) if (!again.includes(x)) taken.add(x.n); for (const n of [...emptyNumbers(world, save), ...numbersSold(save)]) taken.add(n);
  return { taken, again };
}
// Why a new flight can't have a number, or null: { why: 'range' }, { why: 'empty' } for the numbers of empty flights, { why: 'sold' } for a flight others make for this airline, or { why: 'used', n, leg } with the flight that has it.
export function newNumberProblem(world, save, draft, { taken }, n) {
  if (!inRange(world, n)) return { why: 'range' }; if (!taken.has(n)) return null; if (numbersSold(save).includes(n)) return { why: 'sold' };
  const leg = [draft, ...save.timetables, ...save.drafts, ...(save.queued ?? [])].flatMap((t) => t.legs).find((x) => x.n === n); return leg ? { why: 'used', n, leg } : { why: 'empty' };
}
// The new numbers of several flights, one after the other from the number wanted. The numbers they give up can be used again among themselves.
export function numbersFrom(world, save, list, wanted) {
  const names = new Map([...list].sort((a, b) => a - b).map((n, i) => [n, wanted + i])), next = [...names.values()], empties = emptyNumbers(world, save), used = numbersTaken(save); if (!next.every((n) => inRange(world, n))) return { problem: 'range' };
  return next.some((x) => empties.includes(x)) ? { problem: 'empty' } : next.some((x) => numbersSold(save).includes(x)) ? { problem: 'sold' } : next.some((x) => used.has(x) && !names.has(x)) ? { problem: 'used' } : hasFlown(save, names) ? { problem: 'flown' } : { names, problem: null };
}
export const renumber = (before, n, wanted, clock, world) => renumberAll(before, [n], wanted, clock, world);
export function renumberAll(before, list, wanted, clock, world) {
  const { names, problem } = numbersFrom(world, before, list, wanted); if (problem) return { save: before, problem };
  const save = { ...advance(before, Math.max(clock, before.advancedTo), world) }, now = (x) => names.get(x) ?? x, week = (t) => ({ ...t, legs: numbered(t.legs, now) });
  save.timetables = save.timetables.map(week); save.drafts = save.drafts.map(week); save.queued = (save.queued ?? []).map(week);
  if (save.pricing?.flights) save.pricing = { ...save.pricing, flights: Object.fromEntries(Object.entries(save.pricing.flights).map(([x, own]) => [now(Number(x)), own])) };
  const chosen = (f) => f.why === world.flying.cancelled.chosen && f.plannedLeavesAt > save.advancedTo; save.cancelled = save.cancelled.map((f) => (chosen(f) && names.has(f.number) ? { ...f, number: now(f.number), id: idWith(f, names) } : f));
  save.flights = save.flights.map((f) => (f.landed || !names.has(f.number) ? f : { ...f, number: now(f.number), id: idWith(f, names) }));
  return { save, names };
}

// Why people choose one flight, each reason as how many times likelier it makes them: its times, its fare, its service, how fast it is, and what every other part of the airline adds. day is how many fly on that date beside a usual one.
export function appealOf(world, save, f) {
  const plane = planeOf(save, f.aircraft); if (!plane || !f.seats) return null; const { craft, ...plan } = planFor(world, plane, save), { appeal, demand } = world, market = marketToday(world, save, f.from, f.to), on = marketAt(world, save, f.from, f.to, f.plannedLeavesAt, f.day), a = airportOf(world, f.from), usual = market.fare(a, f.plannedLeavesAt), at = (ms, iata) => localAt(ms, airportOf(world, iata).zone).minutes;
  const worth = (pay, power = appeal.farePower) => (f.fare / Math.max(f.fare - pay, f.fare * demand.leastFeltShare)) ** power, cost = (price, normal, power) => (normal / price) ** power, reasons = [
    { id: 'leaves', times: leavingAppeal(world, at(f.plannedLeavesAt, f.from)) / demand.rivals.usualTimes }, { id: 'lands', times: landingAppeal(world, at(f.plannedLandsAt, f.to)) }, { id: 'fare', times: cost(f.fare, usual, appeal.farePower) }, { id: 'service', times: worth(effectOn(world, save, craft, f.from, f.to).fare) },
    ...(market.rivalFlightsAWeek ? [{ id: 'speed', times: Math.min(1, market.rivalHours / plan.trip(f.from, f.to).hours) ** appeal.travelTimePower }] : []), ...swaysOf(world, save, { from: f.from, to: f.to, day: f.day, at: f.plannedLeavesAt, craft }).map((x) => ({ id: x.id, times: x.times * worth(x.pay) }))];
  const last = world.cabin.classes.at(-1).id, sold = outlook(world, save, f), by = (f.left ? f.by : bookedBy(world, f, f.plannedLeavesAt).by) ?? { [last]: sold.sold }, now = (f.left ? f.by : bookedBy(world, f, save.advancedTo).by) ?? { [last]: f.left ? f.sold : bookedBy(world, f, save.advancedTo).sold };
  const cabins = cabinsOn(world, save, craft, f.route, f.fare, 0, f.number).map((c) => { const normal = usual * usualTimes(world, c.id, f.from, f.to); return { id: c.id, seats: c.seats, fare: c.fare, usual: Math.round(normal), times: cost(c.fare, normal, world.cabinFares.classes[c.id].power), booked: now[c.id] ?? 0, likely: by[c.id] ?? 0 }; });
  return { reasons, cabins, all: reasons.reduce((x, r) => x * r.times, 1), day: (on.peopleAWeek / market.peopleAWeek) * demand.weekdayTimes[weekday(f.day)] };
}
// What it carries, in kilograms, beside the most it can lift over that distance. waiting is the freight that wanted to come and doesn't fit.
export function loadOf(world, save, f) {
  const plane = planeOf(save, f.aircraft); if (!plane || !carries(f)) return null; const { craft, ...plan } = planFor(world, plane, save), { km } = plan.trip(f.from, f.to), { personKg, bagsPerPerson, bagKg } = world.cargo, { sold } = outlook(world, save, f), freight = freightOn(world, save, { craft, from: f.from, to: f.to, km, day: f.day, number: f.number }, sold);
  return { people: sold * personKg, bags: sold * bagsPerPerson * bagKg, freight: freight.kg, waiting: Math.max(0, freight.asked - freight.kg), room: freight.room, most: loadLimit(world, craft, km) };
}
// Who flies it, and the gate it uses at each end. A gate is null where the airport's gates aren't known or none was free.
export function crewAndGates(world, save, f) {
  const plane = planeOf(save, f.aircraft); if (!plane) return null; const { craft, ...plan } = planFor(world, plane, save), monday = mondayOf(f.day) * DAY, dayAt = (ms, iata) => weekday(localAt(ms, airportOf(world, iata).zone).day), stops = (iata) => gatePlan(world, save, iata, monday);
  const from = stops(f.from).find((t) => t.next === f.number && dayAt(t.leavesAt, f.from) === dayAt(f.plannedLeavesAt, f.from)), to = stops(f.to).find((t) => t.n === f.number && dayAt(t.landsAt, f.to) === dayAt(f.plannedLandsAt, f.to));
  return { pilots: pilotsOn(world, plan.trip(f.from, f.to).hours), crew: f.seats || f.contract ? crewOn(world, craft, { save, from: f.from, to: f.to }) : 0, from: from?.gate ?? null, to: to?.gate ?? null };
}

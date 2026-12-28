// Routes and flights the simple way: open a route, then add one flight there and back at a time.
// A trip is { ends: [out from, out to], aircraft, out, back, at, days, turn, padOut, padBack, replaces }:
// out and back are the flight numbers, at the departure in local minutes, turn the minutes on the ground beyond what the work needs,
// pad the extra minutes on each flight, and replaces { out, back } the flights this one takes the place of.
import { WEEK } from './clock.js';
import { routeId } from './demand.js';
import { reopened } from './open-routes.js';
import { planFor } from './live.js';
import { settle, newLeg, setDays, partnerOf, refMonday } from './timetable.js';
import { routeChecks, weekProblems, forecast, weekProfit } from './routes.js';

// A route is open once it has been flown, or once the player has paid to open it, until the player closes it.
export const isOpen = (save, id) => save.routes.some((r) => r.id === id && !r.closed) || Boolean(save.opened?.includes(id));
export const openingFee = (world, save, id) => (isOpen(save, id) ? 0 : world.flying.routeFee);
export function openRoute(world, save, a, b, now) {
  const id = routeId(a, b); if (isOpen(save, id)) return { save };
  const fee = world.flying.routeFee; if (save.cash < fee) return { save, problem: 'money' };
  return { save: { ...save, cash: save.cash - fee, opened: [...(save.opened ?? []), id], routes: reopened(save.routes, new Set([id])), ledger: [...save.ledger, { at: now, kind: 'bill', bill: 'route-opening', amount: -fee }] } };
}

// The player's aircraft that could ever fly between two airports: allowed, in range and with runways long enough.
export const planesFor = (world, save, a, b) => save.fleet.filter((plane) => { const c = routeChecks(world, save, planFor(world, plane, save).craft, a, b); return c.rights.ok && c.range.ok && c.runway.ok; });

// The week an aircraft is to fly: the one waiting for its date if there is one, else the one running.
export const weekFor = (save, aircraft) => (save.queued?.find((q) => q.aircraft === aircraft) ?? save.timetables.find((t) => t.aircraft === aircraft))?.legs ?? [];

// Every flight there and back on a route, one line for each pair: { aircraft, out, back }. A flight with no partner stands alone.
export function flightsOnRoute(save, id) {
  const list = [];
  for (const { id: aircraft } of save.fleet) {
    const legs = weekFor(save, aircraft), done = new Set();
    for (const leg of legs) {
      if (done.has(leg) || routeId(leg.from, leg.to) !== id) continue;
      const other = partnerOf(legs, leg), [out, back] = other && other.follows !== leg.n && leg.follows === other.n ? [other, leg] : [leg, other];
      done.add(out); if (back) done.add(back); list.push({ aircraft, out, back });
    }
  }
  return list.sort((x, y) => x.out.at - y.out.at || x.out.n - y.out.n);
}

// The aircraft's week with the trip in it, in place of whatever it replaces.
export function legsWith(world, save, trip, now) {
  const plane = save.fleet.find((a) => a.id === trip.aircraft), plan = planFor(world, plane, save), [from, to] = trip.ends, gone = new Set([trip.replaces?.out, trip.replaces?.back]);
  const out = newLeg(trip.out, from, to, { at: trip.at, extra: trip.turn, with: trip.back, ...(trip.padOut && { pad: trip.padOut }) });
  const back = newLeg(trip.back, to, from, { extra: world.flying.fill.extraMinutes, with: trip.out, follows: trip.out, ...(trip.padBack && { pad: trip.padBack }) });
  const all = settle(plan, [...weekFor(save, trip.aircraft).filter((x) => !gone.has(x.n)), out, back], refMonday(now));
  return setDays(all, all.find((x) => x.n === trip.out), [...trip.days]);
}

// The fares a route has now, or the usual ones it would start with.
export const faresFor = (save, id, usual) => { const r = save.routes.find((x) => x.id === id); return r ? { ends: r.ends, fares: r.fares, ...(r.byDay && { byDay: r.byDay }) } : usual; };

// The save as it would be with the trip flying, to work out what it would earn. usual is the fares of a route not flown yet.
export function saveWith(world, save, trip, usual, now) {
  const id = routeId(...trip.ends), legs = legsWith(world, save, trip, now);
  const routes = save.routes.some((r) => r.id === id) ? save.routes : [...save.routes, { id, ...usual, openedAt: now }];
  return { legs, save: { ...save, routes, timetables: [...save.timetables.filter((t) => t.aircraft !== trip.aircraft), { aircraft: trip.aircraft, legs, since: now }] } };
}

// What stops the trip on each day, so those days can be shown as taken: { Tue: problem }.
export function blockedDays(world, save, trip, now) {
  const blocked = {};
  for (const day of WEEK) {
    const legs = legsWith(world, save, { ...trip, days: [day] }, now), [problem] = weekProblems(world, save, { aircraft: trip.aircraft, legs }, now);
    if (problem) blocked[day] = problem;
  }
  return blocked;
}

// The whole answer for a trip with its aircraft chosen: the week it makes, what is wrong with it, and the money.
// week and before are the airline's profit in a normal week with the trip and as it is now; route is the forecast for the route.
export function planTrip(world, save, trip, usual, now) {
  const next = saveWith(world, save, trip, usual, now), id = routeId(...trip.ends), flying = trip.days.length > 0;
  const problems = flying ? weekProblems(world, save, { aircraft: trip.aircraft, legs: next.legs }, now) : [];
  const fares = { [id]: faresFor(save, id, usual) };
  return { legs: next.legs, problems, fares, before: weekProfit(world, save, now), week: weekProfit(world, next.save, now), route: forecast(world, save, { aircraft: trip.aircraft, legs: next.legs, fares }, id, now) };
}

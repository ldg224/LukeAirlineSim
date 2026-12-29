// Opening a route, who can fly it and what flies on it. Where a new flight fits in an aircraft's week is in sim/placing.js.
import { routeId } from './demand.js';
import { reopened } from './open-routes.js';
import { planFor } from './live.js';
import { partnerOf } from './timetable.js';
import { routeChecks } from './routes.js';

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

// The week a player has planned for an aircraft with nothing to fly, and hasn't started, or null.
export const savedWeek = (save, aircraft) => (weekFor(save, aircraft).length ? null : save.drafts.find((d) => d.aircraft === aircraft && d.legs.some((x) => x.days.length)) ?? null);

// Every flight there and back on a route, one line for each pair: { aircraft, out, back }. A flight with no partner stands alone.
export const flightsOnRoute = (save, id) => linesOn(save, id, (aircraft) => weekFor(save, aircraft));
// The same, in weeks that haven't started.
export const savedOnRoute = (save, id) => linesOn(save, id, (aircraft) => savedWeek(save, aircraft)?.legs.filter((x) => x.days.length) ?? []);
function linesOn(save, id, legsFor) {
  const list = [];
  for (const { id: aircraft } of save.fleet) {
    const legs = legsFor(aircraft), done = new Set();
    for (const leg of legs) {
      if (done.has(leg) || routeId(leg.from, leg.to) !== id) continue;
      const other = partnerOf(legs, leg), [out, back] = other && other.follows !== leg.n && leg.follows === other.n ? [other, leg] : [leg, other];
      done.add(out); if (back) done.add(back); list.push({ aircraft, out, back });
    }
  }
  return list.sort((x, y) => x.out.at - y.out.at || x.out.n - y.out.n);
}

// The fares a route has now, or the usual ones it would start with.
export const faresFor = (save, id, usual) => { const r = save.routes.find((x) => x.id === id); return r ? { ends: r.ends, fares: r.fares, ...(r.byDay && { byDay: r.byDay }) } : usual; };

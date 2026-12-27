// Choosing the night for a check, what a check takes out of the week, aircraft standing by as spares, and what keeping an aircraft costs next to restoring or replacing it.
import { hasNoSeats } from './cabin-care.js';
import { DAY, HOUR, MINUTE, localAt } from './clock.js';
import { find } from './cabin.js';
import { airportOf } from './demand.js';
import { cameOf, craftOf, typeOf } from './fleet.js';
import { conditionOf, leavingOf, levelNow, marketOf, newQuote, stateOf, valueOf, yearMs } from './aircraft-market.js';
import { bookedBy, planFor } from './live.js';
import { flightsBetween } from './timetable.js';
import { barredBy, goesLike, needsBay, workOf, kindsOf, hangarOf, shopsOf, bodyOf, checkCost, dueAt, familyOfType, faultChance, healthOf, hoursFor, placesFor, recordOf, ruleOf } from './maintenance.js';
import { soldUntil, stopsOf, weekOf } from './systems/maintenance.js';

const without = (save, plane) => ({ ...save, maintenance: { ...save.maintenance, planes: { ...save.maintenance.planes, [plane.id]: { ...recordOf(save, plane), job: null } } } });
// Why another night can't be chosen for a small check, or null. Flights already left out for it can't be put back on sale. A medium or big check is on the hangar calendar (sim/hangars.js).
export function stuck(world, save, plane, now) { const { job } = recordOf(save, plane); return !job ? null : job.startsAt <= now || job.kind === 'repair' || needsBay(world, job.kind) ? 'started' : job.resumesAt > job.until && job.startsAt < soldUntil(world, save, now) ? 'held' : null; }

// The flights in an aircraft's week that a check leaves no time for. They are never put on sale, so nobody's booking is lost.
export function flightsOut(world, save, plane, job) {
  const t = save.timetables.find((x) => x.aircraft === plane.id); if (!job || !t?.legs.length) return [];
  return flightsBetween(planFor(world, plane, save), t.legs, Math.max(job.startsAt, t.since), job.resumesAt).filter((f) => f.leavesAt >= job.startsAt && f.leavesAt < job.resumesAt);
}
// Every night one check could be done, soonest first: the best place that night, the flights it takes out, and whether it is after the check is due. only keeps to one place.
export function nightsFor(world, save, plane, kind, now, only = null) {
  const seen = without(save, plane), rules = world.maintenance, zone = airportOf(world, save.airline.home).zone, sold = soldUntil(world, save, now), due = dueAt(world, save, plane, kind, now, weekOf(world, save, plane, now)), quick = ruleOf(world, save, 'prefer', plane).id === 'quick';
  const long = hoursFor(world, save, plane, kind) * (rules.callOut.takes[kind] ?? 1) * HOUR, stops = stopsOf(world, seen, plane, now, sold + rules.planDays * DAY + 2 * long), nights = new Map();
  for (const s of stops) {
    for (const p of placesFor(world, seen, plane, kind, s.at, s.from)) {
      const fits = s.from + p.ms <= s.until; if (!p.free || (only && p.id !== only) || (!fits && s.from < sold)) continue;
      const until = s.from + p.ms, job = { kind, place: p.id, name: p.name, iata: p.iata, cost: p.cost, startsAt: s.from, until, resumesAt: fits ? until : stops.find((x) => x.at === s.at && x.until >= until)?.until ?? until }, day = localAt(s.from, zone).day, was = nights.get(day), barred = barredBy(world, seen, plane, kind, s.at, p);
      const better = !was || Number(fits) - Number(was.fits) || Number(Boolean(was.barred)) - Number(Boolean(barred)) || (quick ? was.job.until - was.job.startsAt - p.ms || was.job.cost - p.cost : was.job.cost - p.cost || was.job.until - was.job.startsAt - p.ms); if (better === true || better > 0) nights.set(day, { day, job, fits, barred, late: s.from > due });
    }
  }
  // Only a check too long for any gap has to take flights out.
  const all = [...nights.values()], list = (all.some((n) => n.fits) ? all.filter((n) => n.fits) : all).sort((a, b) => a.job.startsAt - b.job.startsAt).slice(0, rules.nightsShown).map((n) => ({ ...n, out: n.fits ? [] : flightsOut(world, save, plane, n.job) }));
  const score = (n) => [Number(Boolean(n.barred)), Number(n.late), n.out.length, n.job.cost], before = (a, b) => { const x = score(a), y = score(b), i = x.findIndex((v, k) => v !== y[k]); return i >= 0 && x[i] < y[i]; }, best = list.reduce((a, b) => (!a || before(b, a) ? b : a), null);
  return list.map((n) => ({ ...n, best: n === best }));
}
// Books a small check for one night, or moves the one that is booked. The others are booked on the hangar calendar (sim/hangars.js).
export function bookNight(world, save, planeId, { kind, day, only = null }, now) {
  const plane = save.fleet.find((a) => a.id === planeId), why = needsBay(world, kind) ? 'bay' : stuck(world, save, plane, now); if (why) return { problem: { kind: why } };
  const night = nightsFor(world, save, plane, kind, now, only).find((n) => n.day === day); if (!night) return { problem: { kind: 'full' } }; recordOf(save, plane).job = night.job; return { job: night.job };
}

// Takes a check that hasn't started off the plan. One that is due is booked again at midnight.
export function dropCheck(world, save, planeId, now) { const plane = save.fleet.find((a) => a.id === planeId), why = stuck(world, save, plane, now); if (why) return { problem: { kind: why } }; recordOf(save, plane).job = null; return {}; }

// Every bay the player's aircraft use between two times, with what is in it. Their own and rented bays are always listed, even empty. bay is null at a place where none is held, one line for each aircraft there at once.
export function baysBetween(world, save, from, until) {
  const mine = save.maintenance, jobs = save.fleet.flatMap((plane) => workOf(mine.planes[plane.id]).map((job) => ({ plane, job }))).filter(({ job }) => job.startsAt < until && job.until > from).sort((a, b) => a.job.startsAt - b.job.startsAt || a.plane.id - b.plane.id);
  const held = [...mine.hangars.map((h) => ({ place: `hangar-${h.id}`, name: hangarOf(world, h).name, iata: h.iata, kind: 'own', bays: h.bays, readyAt: h.readyAt })), ...mine.contracts.map((c) => { const w = shopsOf(world).find((x) => x.id === c.shop); return { place: w.id, name: w.name, iata: w.iata, kind: w.airline ? 'rented' : 'reserved', bays: c.bays, readyAt: 0 }; })];
  const rows = held.flatMap(({ bays, ...x }) => Array.from({ length: bays }, (_, i) => ({ ...x, bay: i + 1, jobs: [] }))), clear = (row, job) => row.jobs.every((x) => x.job.until <= job.startsAt || x.job.startsAt >= job.until);
  for (const x of jobs) { let row = rows.find((r) => r.place === x.job.place && r.iata === x.job.iata && clear(r, x.job)); if (!row) { row = { place: x.job.place, name: shopsOf(world).find((w) => w.id === x.job.place)?.name ?? x.job.name, iata: x.job.iata, kind: 'open', bay: null, readyAt: 0, jobs: [] }; rows.push(row); } row.jobs.push(x); }
  return rows;
}

// Spares: aircraft with no week, waiting at one airport to fly for another that breaks down.
export const spareOf = (save, id) => save.maintenance.spares.find((s) => s.aircraft === id) ?? null;
export function setSpare(save, planeId, iata) {
  const mine = save.maintenance; if (iata && save.timetables.some((t) => t.aircraft === planeId && t.legs.length)) return { problem: { kind: 'week' } }; if (iata && mine.planes[planeId]?.bare) return { problem: { kind: 'bare' } };
  mine.spares = [...mine.spares.filter((s) => s.aircraft !== planeId), ...(iata ? [{ aircraft: planeId, iata }] : [])]; return {};
}
// Would this rule let one aircraft fly for another?
export function mayCover(world, save, spare, plane) {
  const rule = ruleOf(world, save, 'cover', plane).id, a = typeOf(world, spare), b = typeOf(world, plane); if (spare.id === plane.id || rule === 'none') return false;
  return rule === 'body' ? bodyOf(world, spare) === bodyOf(world, plane) : rule === 'family' ? familyOfType(world, a) === familyOfType(world, b) : a === b;
}
// The spare that can take a flight its own aircraft can't fly, or null. It has to be there in time, reach the other end and seat everybody.
export function coverFor(world, save, flight, at) {
  const plane = save.fleet.find((a) => a.id === flight.aircraft), latest = flight.plannedLeavesAt + world.flying.cancelled.afterMinutes * MINUTE, { sold } = bookedBy(world, flight, flight.plannedLeavesAt); if (!plane || !flight.seats || flight.instead) return null;
  for (const { aircraft } of save.maintenance.spares) {
    const spare = save.fleet.find((a) => a.id === aircraft); if (!spare || hasNoSeats(save, spare.id) || !mayCover(world, save, spare, plane)) continue;
    const last = save.flights.filter((f) => f.aircraft === aircraft && !f.landed).sort((a, b) => a.plannedLeavesAt - b.plannedLeavesAt).at(-1), craft = craftOf(world, spare), work = workOf(recordOf(save, spare)), ready = Math.max(at, last ? last.landsAt + world.flying.boardingMinutes * MINUTE : 0, spare.readyAt ?? 0);
    if ((last?.to ?? spare.at) !== flight.from || ready > latest || craft.freight || craft.seats < sold || craft.rangeKm < flight.km || [...work, recordOf(save, spare)?.visit].some((j) => j && j.startsAt < flight.plannedLandsAt && j.until > flight.plannedLeavesAt)) continue;
    if ([flight.from, flight.to].every((iata) => airportOf(world, iata).runways.some((r) => r.lengthM >= craft.runwayM))) return spare;
  }
  return null;
}

// What a month of its week does to an aircraft, with no check in it: the condition it loses, and how many of its flights a fault would delay.
export function monthOf(world, save, plane, now) {
  const { monthDays } = world.maintenance, week = weekOf(world, save, plane, now), weeks = monthDays / world.leases.rentEveryDays, r = recordOf(save, plane), planes = { ...save.maintenance.planes, [plane.id]: { ...r, hours: r.hours + week.hours * weeks, cycles: r.cycles + week.cycles * weeks } };
  const health = healthOf(world, save, plane, now), later = healthOf(world, { ...save, maintenance: { ...save.maintenance, planes } }, plane, now + monthDays * DAY); return { loses: Math.max(0, health - later), flights: week.cycles * weeks, faults: week.cycles * weeks * faultChance(world, health) };
}

// Three ways on with an aircraft over the next few years: keep it as it is, give it a big check now, or give it up for a new one on lease. Fuel, crew and everyday upkeep are the same each way, so they are left out.
export function waysOn(world, save, plane, now) {
  const rules = world.maintenance, { years } = rules.compare, type = typeOf(world, plane), body = bodyOf(world, plane), week = weekOf(world, save, plane, now), weeks = (years * yearMs(world)) / (world.leases.rentEveryDays * DAY), a = { hours: week.hours * weeks, cycles: week.cycles * weeks, days: (years * yearMs(world)) / DAY }, state = stateOf(world, plane, now), half = now + (years * yearMs(world)) / 2, end = now + years * yearMs(world), cycle = world.orders.heavyCheck[body];
  const checks = (p) => kindsOf(world, save, p).filter((kind) => kind !== 'big').reduce((n, kind) => { const l = rules.limits[body][goesLike(world, kind)]; return n + Math.max(a.hours / l.hours, a.cycles / l.cycles, a.days / l.days) * checkCost(world, save, p, kind, half); }, 0), grounds = rules.faults.kinds.filter((k) => k.grounds).reduce((n, k) => n + k.share, 0);
  const faults = (p, health) => { const n = a.cycles * faultChance(world, health); return { faults: n, repairs: n * grounds * checkCost(world, save, p, 'small', half) * rules.faults.repairShare * rules.callOut.price.small }; };
  const loses = (p, checkedAt) => (p.bought ? valueOf(world, type, state.years, state.condition) - valueOf(world, type, state.years + years, conditionOf(world, body, state.years + years, (end - checkedAt) / yearMs(world))) : p.weekly * weeks), holding = plane.bought ? 'Value It Loses' : 'Rent', sum = (lines) => lines.reduce((n, l) => n + Math.round(l.amount), 0);
  const way = (id, lines, x) => ({ id, lines: lines.map((l) => ({ ...l, amount: Math.round(l.amount) })), total: sum(lines), faults: x.faults });
  const bigSoon = state.checkDue < end, health = healthOf(world, save, plane, now), old = faults(plane, health), keep = way('keep', [{ name: holding, amount: loses(plane, bigSoon ? state.checkDue : state.checkedAt) }, { name: 'Small and Medium Checks', amount: checks(plane) }, { name: 'Big Check', amount: bigSoon ? checkCost(world, save, plane, 'big', state.checkDue) : 0 }, { name: 'Repairs After Faults', amount: old.repairs }], old);
  const after = faults(plane, conditionOf(world, body, state.years, 0)), again = cycle < years, restore = way('restore', [{ name: holding, amount: loses(plane, now) }, { name: 'Small and Medium Checks', amount: checks(plane) }, { name: 'Big Check Now', amount: checkCost(world, save, plane, 'big', now) * (again ? 2 : 1) }, { name: 'Repairs After Faults', amount: after.repairs }], after);
  const gone = Boolean(find(world.aircraftTypes.types, type).noLongerMade); if (gone || plane.freighter) return { years, ways: [keep, restore], gone };
  const fresh = { ...plane, offer: undefined, type, built: now, checkedAt: now, leasedAt: now, bought: undefined, engines: plane.engines ?? marketOf(world, type).engines[0] }, design = plane.cabin ?? cameOf(world, plane) ?? world.cabin.starts.find((s) => s.aircraft === type) ?? null, quote = newQuote(world, { type, count: 1, finance: 'lease', years, design, winglets: plane.winglets, tanks: plane.tanks, level: levelNow(world, save) }, save.seats?.store ?? []), leaving = leavingOf(world, save, plane, now), young = faults(fresh, 1);
  const replace = way('replace', [{ name: 'Rent on the New One', amount: quote.weekly * weeks }, { name: 'Fitting Its Cabin and Equipment', amount: quote.fitting + quote.equipment }, { name: plane.bought ? 'Lost by Selling Now' : 'Fee for Ending the Lease', amount: plane.bought ? leaving.value - leaving.amount : leaving.fee }, { name: 'Small and Medium Checks', amount: checks(fresh) }, { name: 'Big Check', amount: again ? checkCost(world, save, fresh, 'big', end) : 0 }, { name: 'Repairs After Faults', amount: young.repairs }], young);
  return { years, ways: [keep, restore, replace], gone: false };
}

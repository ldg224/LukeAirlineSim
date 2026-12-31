// Work on aircraft and deliveries used to take days. In a save from then, whatever is still running, booked or on order gets today's times.
import { DAY, HOUR, MINUTE } from './clock.js';
import { YOU, gapOf, hoursApart } from './market.js';
import { craftOf } from './fleet.js';
import { isLiving } from './living.js';
import { distanceKm } from './geo.js';
import { airportOf } from './demand.js';
import { checkNamed, hoursFor, shopsOf } from './maintenance.js';

const REPAIR = 'repair', most = (list) => Math.max(...list);
// The longest anything but a check can take now. Whatever has longer than that to go was started under the old times.
const longest = (world) => HOUR * most([...Object.values(world.freighters.types).map((x) => x.hours), world.refits.hoursBase + world.refits.hoursPerSeat * most(world.aircraftTypes.types.map((t) => t.mostSeats))]);
const wayBack = (world, plane, km) => (km ? 2 * (km / craftOf(world, plane).cruiseKmh + world.maintenance.ferry.extraHours) * HOUR : 0);
// How long a check takes now, or null when it is short enough already.
function checkNow(world, save, plane, { kind, place, iata, startsAt, until }) {
  const { maintenance: rules } = world, { takes } = rules.callOut;
  if (kind === REPAIR) { const long = most(rules.faults.kinds.flatMap((k) => k.minutes)) * MINUTE; return until - startsAt > long ? long : null; }
  if (!checkNamed(world, kind)) return null; const work = hoursFor(world, save, plane, kind) * HOUR; if (until - startsAt <= work * most([...Object.values(takes), ...shopsOf(world).map((w) => w.takes)]) + wayBack(world, plane, rules.ferry.farthestKm)) return null;
  const km = distanceKm(airportOf(world, plane.at), airportOf(world, iata), world.astronomy); return Math.round(work * (shopsOf(world).find((w) => w.id === place)?.takes ?? takes[kind] ?? 1) + wayBack(world, plane, km));
}
// The new aircraft on order come as if the maker started on them now, in the order they were promised and never later. An order made since the makers got quicker is already as soon as that, so it stays as it is.
function sooner(world, save, now) {
  if (!save.orders) return; const { readyAtOnce } = world.orders, waits = new Map(); for (const w of [...save.orders.waiting].sort((a, b) => a.dueAt - b.dueAt || a.id - b.id)) { const n = (waits.get(w.type) ?? 0) + 1; waits.set(w.type, n); w.dueAt = Math.min(w.dueAt, now + n * hoursApart(world, w.type) * HOUR); }
  save.orders.line = Object.fromEntries(Object.entries(save.orders.line).map(([type, line]) => [type, Math.min(line, now + ((waits.get(type) ?? 0) + readyAtOnce) * hoursApart(world, type) * HOUR)]));
}
// Changes save, and gives back whether anything was too long. A check that hasn't started is taken off, and is booked again at the next midnight.
export function cutShort(world, save) {
  const now = save.advancedTo; let any = false;
  for (const plane of save.fleet) {
    const down = save.flights.filter((f) => f.aircraft === plane.id && f.left && !f.landed).reduce((at, f) => Math.max(at, f.landsAt), now), { repaint } = world.market, r = save.maintenance?.planes?.[plane.id];
    if (!plane.goesBack && plane.readyAt > down + longest(world) && ![r?.job, r?.visit].some((x) => x?.until >= plane.readyAt)) {
      const painting = plane.painting === plane.readyAt, began = plane.log?.find((x) => x.kind === (painting ? 'painted' : 'refitted'))?.at; plane.readyAt = Math.max(now, (began ? Math.min(began, down) : down) + (painting ? repaint.minutes * MINUTE : world.refits.hoursBase * 2 * HOUR)); if (painting) plane.painting = plane.readyAt; any = true;
    }
    // A stay booked for later keeps its place, day and price, and takes only as long as it would today.
    const stay = r?.stay ? checkNow(world, save, plane, r.stay) : null; if (stay !== null) { r.stay = { ...r.stay, until: r.stay.startsAt + stay, resumesAt: r.stay.startsAt + stay }; any = true; }
    const long = r?.job ? checkNow(world, save, plane, r.job) : null; if (long === null) continue;
    any = true; if (r.job.startsAt > now) { r.job = null; plane.readyAt = Math.max(plane.readyAt ?? 0, now); continue; }
    const until = Math.max(now, r.job.startsAt + long); r.job = { ...r.job, until, resumesAt: until }; plane.readyAt = Math.max(plane.readyAt ?? 0, until);
  }
  // New aircraft ordered while every airline shared one line with the makers come as if they had been ordered now, and never later than was promised.
  if (isLiving(save) && save.market && !save.market.lines) {
    const { readyAtOnce } = world.orders, lines = {}, { day } = save.living, next = (who, type) => { const mine = (lines[who] ??= {}), n = mine[type] ?? 0; mine[type] = n + 1; return Math.max(0, n + 1 - readyAtOnce) * gapOf(world, type); };
    for (const w of save.orders?.waiting ?? []) w.dueAt = Math.min(w.dueAt, now + next(YOU, w.type) * DAY);
    save.market.makers = save.market.makers.map((m) => ({ ...m, dueDay: Math.min(m.dueDay, day + Math.ceil(next(m.airline, m.type))) }));
    const { [YOU]: yours = {}, ...theirs } = lines, ends = (all, from, unit) => Object.fromEntries(Object.entries(all).map(([type, n]) => [type, from + n * gapOf(world, type) * unit]));
    if (save.orders) save.orders.line = { ...save.orders.line, ...ends(yours, now, DAY) }; save.market.lines = Object.fromEntries(Object.entries(theirs).map(([who, all]) => [who, ends(all, day, 1)]));
  }
  sooner(world, save, now); return any;
}

// Work on aircraft used to take days. In a save from then, whatever is still running or booked gets today's times.
import { HOUR, MINUTE } from './clock.js';
import { craftOf } from './fleet.js';
import { isLiving } from './living.js';
import { slotDay, startOfDay } from './market.js';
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
  if (!checkNamed(world, kind)) return null; const work = hoursFor(world, save, plane, kind) * HOUR; if (until - startsAt <= work * most(Object.values(takes)) + wayBack(world, plane, rules.ferry.farthestKm)) return null;
  const km = distanceKm(airportOf(world, plane.at), airportOf(world, iata), world.astronomy); return Math.round(work * (shopsOf(world).find((w) => w.id === place)?.takes ?? takes[kind] ?? 1) + wayBack(world, plane, km));
}
// Changes save, and gives back whether anything was too long. A check that hasn't started is taken off, and is booked again at the next midnight.
export function cutShort(world, save) {
  const now = save.advancedTo; let any = false;
  for (const plane of save.fleet) {
    const down = save.flights.filter((f) => f.aircraft === plane.id && f.left && !f.landed).reduce((at, f) => Math.max(at, f.landsAt), now), { repaint } = world.market, r = save.maintenance?.planes?.[plane.id];
    if (!plane.goesBack && plane.readyAt > down + longest(world)) {
      const painting = plane.painting === plane.readyAt, began = plane.log?.find((x) => x.kind === (painting ? 'painted' : 'refitted'))?.at; plane.readyAt = Math.max(now, (began ? Math.min(began, down) : down) + (painting ? repaint.minutes * MINUTE : world.refits.hoursBase * 2 * HOUR)); if (painting) plane.painting = plane.readyAt; any = true;
    }
    const long = r?.job ? checkNow(world, save, plane, r.job) : null; if (long === null) continue;
    any = true; if (r.job.startsAt > now) { r.job = null; plane.readyAt = Math.max(plane.readyAt ?? 0, now); continue; }
    const until = Math.max(now, r.job.startsAt + long); r.job = { ...r.job, until, resumesAt: until }; plane.readyAt = Math.max(plane.readyAt ?? 0, until);
  }
  // New aircraft ordered when the makers were slower have a day past the end of today's line. They come as soon as one ordered today could.
  if (isLiving(save) && save.market) {
    const soon = save.living.day + world.market.makers.leastDays, end = Math.max(soon, slotDay(world, save, save.market.slot)) + 1, late = startOfDay(world, save, end + 1), at = startOfDay(world, save, soon);
    for (const w of save.orders?.waiting ?? []) if (w.dueAt >= late) w.dueAt = at;
    save.market.makers = save.market.makers.map((m) => (m.dueDay > end ? { ...m, dueDay: soon } : m));
  }
  return any;
}

// Every aircraft in the air at one moment: the player's and everyone else's.
import { DAY, HOUR, MINUTE, momentOf, offsetAt, weekday } from './clock.js';
import { flightsOn, typeOf, weekOf } from './airlines.js';
import { howItGoes } from './boards.js';
import { airportOf } from './demand.js';
import { planFor } from './live.js';
import { reallyFlown } from './players.js';
import { inShared } from './living-skies.js';
import { flyingNow } from './summary.js';

export function inTheAir(world, save, now) {
  const { late } = world.airlines.rules, today = Math.floor(now / DAY), list = [];
  // It may still be yesterday, or already tomorrow, where a flight left. Real players' flights are where they say they are.
  if (inShared(save)) { for (const f of reallyFlown(world, save, today - 2, today + 1)) if (f.late !== null && f.outAt <= now && f.inAt > now) list.push({ id: `${f.number}-${f.leavesAt}`, airline: f.airline, n: f.n, number: f.number, from: f.from, to: f.to, leavesAt: f.outAt, landsAt: f.inAt, lateMinutes: f.late, type: f.type, seats: f.seats, ...(f.freight && { freight: true }), ...(f.for && { for: f.for, ref: f.ref }), ...(f.brand !== undefined && { brand: f.brand }), registration: f.registration }); }
  else for (const day of [today - 1, today, today + 1]) {
    const name = weekday(day), ahead = new Map(), zoneOf = (iata) => airportOf(world, iata).zone, noon = (day + 1 / 2) * DAY;
    const offset = (iata) => { if (!ahead.has(iata)) ahead.set(iata, offsetAt(noon, zoneOf(iata))); return ahead.get(iata); };
    for (const id of weekOf(world, save, day).routes.keys()) for (const f of flightsOn(world, save, id, day)) {
      if (!f.days.includes(name)) continue;
      // Most flights are nowhere near now, so they are ruled out before the exact time, which is slow. An hour either way allows for clocks changing.
      const about = day * DAY + f.leaves * MINUTE - offset(f.from); if (about - HOUR > now || about + (f.minutes + late.until) * MINUTE + HOUR < now) continue;
      const lateMinutes = howItGoes(world, save, f, day); if (lateMinutes === null) continue;
      const leavesAt = momentOf(day, f.leaves, zoneOf(f.from)) + lateMinutes * MINUTE, landsAt = leavesAt + f.minutes * MINUTE;
      if (leavesAt <= now && landsAt > now) list.push({ id: `${f.number}-${day}`, airline: f.airline, number: f.number, from: f.from, to: f.to, leavesAt, landsAt, lateMinutes, type: f.type, seats: f.seats, ...(f.registration && { registration: f.registration }) });
    }
  }
  const mine = flyingNow(save, now).map((f) => { const plane = save.fleet.find((a) => a.id === f.aircraft), { craft } = planFor(world, plane, save); const brand = save.regionalBrands?.aircraft[plane.id]; return { id: f.id, airline: null, n: f.number, ...(f.contract && { contract: f.contract }), ...(brand !== undefined && { brand }), number: `${save.airline.iata}${f.number}`, from: f.from, to: f.to, leavesAt: f.leavesAt, landsAt: f.landsAt, lateMinutes: f.lateMinutes, type: craft.type, seats: f.seats, ...(f.freight && { freight: true }), registration: plane.registration }; });
  return [...mine, ...list.sort((a, b) => a.landsAt - b.landsAt || (a.id < b.id ? -1 : 1))];
}
export const shareFlown = (f, now) => Math.min(1, Math.max(0, (now - f.leavesAt) / (f.landsAt - f.leavesAt)));
// How high and how fast an aircraft is by now, our estimate from how long ago it left and how soon it lands: usual climbs, heights and descents (heights in data/flight-map.json) and its type's usual speed. way is 1 going up, -1 coming down and 0 between.
export function heightNow(world, f, now) {
  const { heights } = world.flightMap, { body, cruiseKmh } = typeOf(world, f.type), usual = heights[heights.unpressurised.includes(f.type) ? 'low' : body], up = (usual.climb * (now - f.leavesAt)) / MINUTE, down = (usual.sink * (f.landsAt - now)) / MINUTE, feet = Math.max(0, Math.min(up, down, usual.cruise));
  return { feet: Math.round(feet / 100) * 100, kmh: cruiseKmh * (heights.slowest + (1 - heights.slowest) * (feet / usual.cruise)), way: feet === usual.cruise ? 0 : up < down ? 1 : -1 };
}

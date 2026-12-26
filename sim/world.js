// Every airline side by side for one week, the player's too, and the whole region added up.
import { DAY, WEEK, localAt } from './clock.js';
import { airlinesIn, fleetOf, networkOf } from './airlines.js';
import { flownRoutes } from './routes.js';
import { ratingOf } from './ratings.js';
import { homeZone, planFor } from './live.js';

const add = (list, value) => list.reduce((n, x) => n + value(x), 0);
// flights, seats and passengers are a week, both ways together. The player's passengers are the ones who really flew in the last seven days, and null before the first flight has landed.
export function airlineWeek(world, save, id, day) {
  const airline = airlinesIn(world).find((x) => x.id === id), routes = networkOf(world, save, id, day), seats = 2 * add(routes, (r) => r.flights * r.seats), passengers = 2 * add(routes, (r) => r.passengers);
  return { airline, own: false, aircraft: add(fleetOf(world, save, id, day), (f) => f.aircraft), routes: routes.length, flights: 2 * add(routes, (r) => r.flights), seats, passengers, filled: seats ? passengers / seats : null, liked: airline.quality, onTime: airline.onTimePercent / 100 };
}
export function playerWeek(world, save, now) {
  const rating = save.ratings && ratingOf(world, save), landed = save.flights.filter((f) => f.landsAt <= now && f.landsAt > now - WEEK.length * DAY && f.seats), planes = new Map(save.fleet.map((a) => [a.id, a])), seats = add(landed, (f) => f.seats), passengers = add(landed, (f) => f.sold);
  const planned = save.timetables.filter((t) => planes.has(t.aircraft)).flatMap((t) => t.legs.map((x) => x.days.length * planFor(world, planes.get(t.aircraft), save).craft.seats));
  return { airline: save.airline, own: true, aircraft: save.fleet.length, routes: flownRoutes(save).length, flights: add(save.timetables, (t) => add(t.legs, (x) => x.days.length)), seats: add(planned, (x) => x), passengers: landed.length ? passengers : null, filled: seats ? passengers / seats : null,
    liked: rating ? (rating.whole / world.ratings.marks) * 100 : null, onTime: landed.length ? landed.filter((f) => f.lateMinutes < world.flying.lateAfterMinutes).length / landed.length : null };
}
export const everyAirline = (world, save, now) => { const { day } = localAt(now, homeZone(world, save)); return [playerWeek(world, save, now), ...airlinesIn(world).map((x) => airlineWeek(world, save, x.id, day))]; };

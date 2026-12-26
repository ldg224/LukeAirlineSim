// The alliances of the computer airlines, and what each one adds up to.
import { airportOf } from './demand.js';
import { networkOf } from './airlines.js';
import { airlineWeek } from './world.js';

const add = (list, value) => list.reduce((n, x) => n + value(x), 0);
export const allianceOf = (world, airline) => world.alliances.alliances.find((x) => x.members.includes(airline)) ?? null;
// { alliance, members, aircraft, flights, passengers, routes, airports, lands }: a week, both ways. A route two members fly counts once.
export function allianceWeek(world, save, alliance, day) {
  const members = alliance.members.map((id) => airlineWeek(world, save, id, day)).sort((a, b) => b.passengers - a.passengers), routes = new Map();
  for (const id of alliance.members) for (const r of networkOf(world, save, id, day)) routes.set(r.route, (routes.get(r.route) ?? 0) + 2 * r.flights);
  const airports = [...new Set([...routes.keys()].flatMap((r) => r.split('-')))];
  return { alliance, members, aircraft: add(members, (x) => x.aircraft), flights: add(members, (x) => x.flights), passengers: add(members, (x) => x.passengers), routes, airports, lands: new Set(airports.map((c) => airportOf(world, c).country)).size };
}

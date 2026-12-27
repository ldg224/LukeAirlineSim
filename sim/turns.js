// What one stop at an airport costs: landing there, and leaving again with new passengers.
import { flightCosts } from './costs.js';
import { fits, gatesAt, rentOf, rentsGates, sizeFor } from './gates.js';
import { typeOf } from './airlines.js';

// filled is the share of seats sold, and turns how many stops a week. own is null where no gate can be rented. Your own gate costs rent, but people pay a little more at each end to use it, so it pays from a certain number of stops.
export function stopCost(world, craft, airport, { filled, turns, abroad, leavesAt }) {
  const people = Math.round(craft.seats * filled), trip = { from: airport, to: airport, km: 0, abroad, hours: 0, leavesAt }, landing = flightCosts(world, craft, trip, 0).airports, passengers = flightCosts(world, craft, trip, people).airports - landing, shared = landing + passengers;
  const size = sizeFor(world, typeOf(world, craft.type).wingspanM), rentable = !abroad && rentsGates(world, airport.iata) && gatesAt(world, airport.iata).some((g) => !g.abroad && fits(world, g, size));
  if (!rentable) return { people, landing, passengers, shared, own: null };
  const rent = rentOf(world, { size, airport: airport.iata }), more = world.gates.worth * people * 2;
  return { people, landing, passengers, shared, own: { size, rent, each: rent / turns, more, total: shared + rent / turns - more, from: more > 0 ? Math.ceil(rent / more) : null } };
}

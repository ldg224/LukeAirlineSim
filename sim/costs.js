// What one flight costs, and the weekly bill for using an airport. Everything is before GST.
import { headCharges } from './demand.js';
import { fuelFor } from './ground.js';

// flight: { from, to, km, abroad, hours, leavesAt } with airports from data/airports.json.
export function flightCosts(world, craft, { from, to, km, abroad, hours, leavesAt }, sold) {
  const { charges, flightCosts: costs } = world, air = charges.airTrafficControl, way = charges.enRoute, gst = 1 + air.gstPercent / 100, tonnes = craft.maxTakeOffTonnes;
  const at = charges.airports.find((a) => a.iata === to.iata), fire = at?.fireServicePerTonne;
  const landing = Math.max((at?.landingPerTonne ?? air.otherAirportsLandingPerTonne) * tonnes, air.minimumLandingAt.includes(to.iata) ? air.minimumLanding : 0);
  // The fire service charges by the size of aircraft it has to be ready for.
  const fireRate = fire && tonnes >= air.fireServiceFromTonnes ? fire[`category${craft.fireCategory}`] ?? fire.category6OrLess : 0;
  const enRoute = tonnes >= way.heavyFromTonnes ? (way.heavyPer100KmPerRootTonne * km * Math.sqrt(tonnes)) / 100 : (way.lightPer100KmPerTonne * km * tonnes) / 100;
  const real = { fuel: fuelFor(world, craft, km) * costs.fuelPerKg, airports: (landing + fireRate * tonnes + enRoute) / gst + sold * headCharges(world, from, abroad, leavesAt),
    crew: (costs.crewPerHour + costs.crewPerSeatHour * craft.seats) * hours, upkeep: (costs.upkeepPerHour + costs.upkeepPerSeatHour * craft.seats) * hours, selling: costs.sellingPerPassenger * sold };
  return Object.fromEntries(Object.entries(real).map(([kind, cost]) => [kind, cost * world.economy.costTimes[kind]]));
}
export const total = (costs) => Object.values(costs).reduce((sum, x) => sum + x, 0);

// Business seats sell for more, so a full aircraft earns more than its seats times the fare.
export const salesPerPassenger = (world, craft, fare) => fare * (1 + (craft.businessSeats / craft.seats) * (world.fares.businessTimes - 1));
// Everything one passenger brings in besides the ticket: what the service earns less what it costs, and a share of the freight under the floor.
export const besidesTicket = (world, service) => service.net + world.fares.freight.perPassenger;
export const airportWeekly = (world, airport) => world.flightCosts.airportWeekly[airport.size] * world.economy.costTimes.airports;

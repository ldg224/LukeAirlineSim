// What one flight costs, and the weekly bill for using an airport. Everything is before GST.
import { airportOf, headCharges } from './demand.js';
import { perKg } from './fuel.js';
import { fuelFor } from './ground.js';
import { effectOn, servedTo } from './service.js';
import { isEstimated, moneyFrom } from './systems.js';

// flight: { from, to, km, abroad, hours, leavesAt } with airports from data/airports.json.
export function flightCosts(world, craft, { from, to, km, abroad, hours, leavesAt, fuelAt = leavesAt }, sold) {
  const { charges, flightCosts: costs } = world, air = charges.airTrafficControl, way = charges.enRoute, gst = 1 + air.gstPercent / 100, tonnes = craft.maxTakeOffTonnes;
  const at = charges.airports.find((a) => a.iata === to.iata), fire = at?.fireServicePerTonne;
  const landing = Math.max((at?.landingPerTonne ?? air.otherAirportsLandingPerTonne) * tonnes, air.minimumLandingAt.includes(to.iata) ? air.minimumLanding : 0);
  // The fire service charges by the size of aircraft it has to be ready for.
  const fireRate = fire && tonnes >= air.fireServiceFromTonnes ? fire[`category${craft.fireCategory}`] ?? fire.category6OrLess : 0;
  const enRoute = tonnes >= way.heavyFromTonnes ? (way.heavyPer100KmPerRootTonne * km * Math.sqrt(tonnes)) / 100 : (way.lightPer100KmPerTonne * km * tonnes) / 100;
  // An aircraft that only carries freight has no seats, but is looked after like any other of its size.
  const real = { fuel: fuelFor(world, craft, km) * perKg(world, fuelAt), airports: (landing + fireRate * tonnes + enRoute) / gst + sold * headCharges(world, from, abroad, leavesAt),
    crew: (costs.crewPerHour + costs.crewPerSeatHour * craft.seats) * hours, upkeep: (costs.upkeepPerHour + costs.upkeepPerSeatHour * (craft.freight ? craft.typicalSeats : craft.seats)) * hours, selling: costs.sellingPerPassenger * sold };
  return Object.fromEntries(Object.entries(real).map(([kind, cost]) => [kind, cost * world.economy.costTimes[kind]]));
}
export const total = (costs) => Object.values(costs).reduce((sum, x) => sum + x, 0);

// Everything one flight brings in and costs, by its name in data/bills.json. flight: { plane, craft, number, from, to, km, abroad, hours, leavesAt, day, by }, with airport codes. by is how many people sit in each cabin, and empty is true when it only moves the aircraft, with nothing on board.
// Forecasts and real flights both come here, so they can never disagree. Anything a part of the airline really works out takes the place of the estimate.
export function flightMoney(world, save, flight, sold, tickets) {
  const { craft, from, to } = flight, service = craft.freight || flight.contract ? { sold: 0, fees: 0, food: 0, other: 0, sell: 1 } : servedTo(effectOn(world, save, craft, from, to), flight.by), real = (all) => Object.fromEntries(Object.entries(all).filter(([kind]) => isEstimated(kind)));
  const made = real({ tickets, extras: sold * (service.sold + service.fees), freight: sold * world.fares.freight.perPassenger });
  const costs = flightCosts(world, craft, { fuelAt: Math.min(flight.leavesAt, save.advancedTo), ...flight, from: airportOf(world, from), to: airportOf(world, to) }, sold), spent = real({ ...costs, selling: costs.selling * service.sell, service: sold * (service.food + service.other) });
  const join = (all, more) => { for (const [kind, amount] of Object.entries(more)) all[kind] = (all[kind] ?? 0) + amount; return all; };
  return { made: join(made, moneyFrom('earns', world, save, flight, sold)), spent: join(spent, moneyFrom('costs', world, save, { ...flight, sell: service.sell }, sold)) };
}
export const airportWeekly = (world, airport) => world.flightCosts.airportWeekly[airport.size] * world.economy.costTimes.airports;

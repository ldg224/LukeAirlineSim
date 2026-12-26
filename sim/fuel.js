// What jet fuel costs on any day. It is worked out from the date alone, so it is the same for every airline, and the same whether the game was open or closed.
import { chance } from './chance.js';
import { DAY, HOUR } from './clock.js';
import { fuelFor } from './ground.js';
import { craftOf } from './fleet.js';

const priceDay = (rules, at) => Math.floor((at - rules.dayStartsUtcHour * HOUR) / DAY);
export const usualPerLitre = (world) => { const { usdPerBarrel, usdPerAud, litresPerBarrel } = world.flightCosts.fuel; return usdPerBarrel / usdPerAud / litresPerBarrel; };
// Several slow waves added together, each gliding from one chance point to the next, so there is never a sudden jump.
function swing(world, day) {
  const { seed, waves } = world.flightCosts.fuel, point = (days, n) => 2 * chance(`${seed}:${days}:${n}`, world.chance) - 1;
  return Math.exp(waves.reduce((sum, { days, size }) => { const n = Math.floor(day / days), glide = (1 - Math.cos(Math.PI * (day / days - n))) / 2; return sum + size * (point(days, n) * (1 - glide) + point(days, n + 1) * glide); }, 0));
}
export const perLitre = (world, at) => usualPerLitre(world) * swing(world, priceDay(world.flightCosts.fuel, at));
export const perKg = (world, at) => perLitre(world, at) / world.flightCosts.fuel.kgPerLitre;
// Each day's price from one time to another, both included.
export function pricesBetween(world, from, to) { const list = []; for (let at = from; at < to; at += DAY) list.push({ at, price: perLitre(world, at) }); return [...list, { at: to, price: perLitre(world, to) }]; }
// How much a change in the price of a litre adds to a week of flying, going by the flights of the last week.
export function weekAt(world, save, now, change) {
  const kg = save.flights.filter((f) => f.left && f.leavesAt > now - world.leases.rentEveryDays * DAY).reduce((sum, f) => { const plane = save.fleet.find((p) => p.id === f.aircraft); return sum + (plane ? fuelFor(world, craftOf(world, plane), f.km) : 0); }, 0);
  return (kg / world.flightCosts.fuel.kgPerLitre) * change * world.economy.costTimes.fuel;
}

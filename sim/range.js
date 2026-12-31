// How far an aircraft goes with people on board, from what it weighs and the fuel it can lift. The heavier it is the less fuel it can take, and the more it burns on the way.
// The rule is Breguet's: the distance flown goes with the logarithm of the weight at take-off over the weight without fuel. The figures are in data/range-rules.json.
import { find } from './cabin.js';
import { personWeight } from './weight.js';
import { DAY } from './clock.js';

const typeOf = (world, craft) => find(world.aircraftTypes.types, craft.type);
// The distance it could also fly on the fuel it keeps back: on to another airport, then circling there.
const keptBack = ({ rangeRules: r }, t) => r.alternateKm[t.body] + r.holdHours * t.cruiseKmh;
// The most fuel it can take off with at a weight without fuel. tankKg is what the tanks hold.
const fuelAt = (t, dryKg, tankKg) => Math.max(0, Math.min(tankKg, t.maxTakeOffKg - dryKg));
// How far one unit of that logarithm takes it. Its maker's own range gives this, with its usual seats full.
function reachOf(world, craft) {
  const t = typeOf(world, craft), dryKg = t.emptyKg + t.typicalSeats * world.rangeRules.makerPersonKg;
  return ((t.rangeKm + keptBack(world, t)) / Math.log(1 + fuelAt(t, dryKg, t.fuelKg) / dryKg)) * (t.fuelKgPerKm / craft.fuelKgPerKm);
}
// Extra tanks weigh something themselves, and hold more fuel.
const tanksOf = ({ equipment, flightCosts }, craft) => { const n = craft.tanks ?? 0; return { emptyKg: n * equipment.tanks.emptyKg, fuelKg: n * (equipment.tanks.types[craft.type]?.litres ?? 0) * flightCosts.fuel.kgPerLitre }; };
// The share of the distance through the air that is also over the ground, with the wind against it and some fuel to spare.
const overGround = ({ rangeRules: r }, t) => (1 - r.headwindKmh / t.cruiseKmh) / (1 + r.spareShare);

// How far it goes with this much on board, in kilometres.
export function kmWith(world, craft, loadKg) {
  const t = typeOf(world, craft), tanks = tanksOf(world, craft), dryKg = t.emptyKg + tanks.emptyKg + loadKg;
  return Math.max(0, (reachOf(world, craft) * Math.log(1 + fuelAt(t, dryKg, t.fuelKg + tanks.fuelKg) / dryKg) - keptBack(world, t)) * overGround(world, t));
}
// The most it can carry this far, in kilograms: the same rule the other way round. Either its weight at take-off or the size of its tanks sets it.
export function loadFor(world, craft, km) {
  const t = typeOf(world, craft), tanks = tanksOf(world, craft), times = Math.exp((km / overGround(world, t) + keptBack(world, t)) / reachOf(world, craft));
  return Math.min(t.maxTakeOffKg / times, (t.fuelKg + tanks.fuelKg) / (times - 1)) - t.emptyKg - tanks.emptyKg;
}
// The people it is built to carry, with their bags. A freighter goes by the usual seats of its type.
export const peopleLoad = (world, craft) => ((craft.freight ? null : craft.seats) ?? typeOf(world, craft).typicalSeats) * personWeight(world);
// How far it goes with nobody on board. Only the size of its tanks counts then, less a reserve. Never less than its maker says it goes with people.
export function emptyKm(world, craft) {
  const t = typeOf(world, craft), { reserveHours } = world.aircraftRunning.emptyFlight;
  const more = tanksOf(world, craft).fuelKg; return Math.round(Math.max((t.rangeKm * t.fuelKgPerKm + more) / craft.fuelKgPerKm, (t.fuelKg + more) / craft.fuelKgPerKm - reserveHours * t.cruiseKmh));
}
// Its range: every seat taken, and all the fuel it can lift with them.
export const rangeOf = (world, craft) => Math.round(Math.min(kmWith(world, craft, peopleLoad(world, craft)), emptyKm(world, craft)));
// The least it could ever go: with as many seats as its type can have, and somebody in every one. Never more than it goes now.
export const fullestRange = (world, craft) => Math.min(craft.rangeKm, rangeOf(world, { ...craft, seats: typeOf(world, craft).mostSeats }));
// The range of a type as it comes, with this many seats: its usual number when none is given. Worked out once for each.
const known = new WeakMap();
export function typeRange(world, type, seats = type.typicalSeats) {
  if (!known.has(world)) known.set(world, new Map()); const all = known.get(world), key = `${type.id} ${seats}`;
  if (!all.has(key)) all.set(key, rangeOf(world, { type: type.id, seats, fuelKgPerKm: type.fuelKgPerKm })); return all.get(key);
}

// The day flights planned under the older, longer ranges stop (stops in data/range-rules.json), or null when they never do. Days are counted as in clock.js.
export const stopDay = ({ rangeRules: { stops } }) => (stops.stopsFrom ? Date.parse(stops.stopsFrom) / DAY : null);
export const hasStopped = (world, day) => stopDay(world) !== null && day >= stopDay(world);
// The farthest an aircraft of another player could go. Its card doesn't say if it has winglets or extra tanks, so it has the best it could have.
export function farthestOf(world, craft) {
  const { winglets, tanks } = world.equipment, most = tanks.types[craft.type]?.most ?? 0, burn = 1 - (winglets.types[craft.type]?.saves ?? 0);
  return Math.max(...Array.from({ length: most + 1 }, (_, n) => rangeOf(world, { ...craft, tanks: n, fuelKgPerKm: craft.fuelKgPerKm * burn * (1 + n * tanks.burns) })));
}

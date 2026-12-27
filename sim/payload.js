// How much an aircraft can carry, and how far. On a short flight the floor and the hold set the limit. Further out every kilometre needs fuel, and that
// weight comes out of the load, until at its full range only a usual full cabin and its bags are left. People are never cut: only freight gets less.
import { find } from './cabin.js';
import { equipmentFor } from './equipment.js';

const typeOf = (world, craft) => find(world.aircraftTypes.types, craft.type);
// What one passenger weighs with their bags, and a usual full cabin of them, in kilograms.
export const personWeight = ({ cargo }) => cargo.personKg + cargo.bagsPerPerson * cargo.bagKg;
export const usualLoad = (world, craft) => typeOf(world, craft).typicalSeats * personWeight(world);
// The most it can carry at any distance: people, bags and freight together.
export function mostLoad(world, craft) {
  if (craft.freight) return world.freighters.types[craft.type].payloadKg;
  const { holds, otherTypes } = world.cargo, { typicalSeats } = typeOf(world, craft);
  return Math.max(usualLoad(world, craft), holds[craft.type]?.payloadKg ?? otherTypes.find((x) => typicalSeats <= x.upToSeats).kgPerSeat * typicalSeats);
}
// How far it goes with nobody on board. The weight of a full cabin no longer keeps fuel out of the tanks, so only their size counts, less a reserve. Never less than with a full cabin.
export function emptyKm(world, craft) {
  const { fuelKg } = typeOf(world, craft), extra = (craft.tanks ?? 0) * (equipmentFor(world, craft.type).tanks?.rangeKm ?? 0), { reserveHours } = world.aircraftRunning.emptyFlight;
  return Math.max(craft.rangeKm, Math.round(fuelKg / craft.fuelKgPerKm + extra - reserveHours * craft.cruiseKmh));
}
// The most it can carry over a distance. craft is an aircraft, or a type with its equipment: its fuel, its range and how many extra tanks it has.
export function loadLimit(world, craft, km) {
  const plain = typeOf(world, craft), usual = usualLoad(world, craft), tanks = (craft.tanks ?? 0) * world.equipment.tanks.emptyKg;
  // At take-off it always weighs the same at most, so less fuel means more load.
  return Math.min(mostLoad(world, craft), Math.max(usual, usual + plain.rangeKm * plain.fuelKgPerKm - km * craft.fuelKgPerKm - tanks));
}
// How far it goes before fuel starts to take room from the load.
export function fullLoadKm(world, craft) {
  const plain = typeOf(world, craft), spare = usualLoad(world, craft) - mostLoad(world, craft) - (craft.tanks ?? 0) * world.equipment.tanks.emptyKg;
  return Math.max(0, Math.min(craft.rangeKm, (plain.rangeKm * plain.fuelKgPerKm + spare) / craft.fuelKgPerKm));
}

// How much an aircraft can carry, and how far. On a short flight the floor and the hold set the limit. Further out every kilometre needs fuel, and that
// weight comes out of the load, until at its full range only a full cabin and its bags are left. People are never cut: only freight gets less.
import { find } from './cabin.js';
import { emptyKm, kmWith, loadFor, peopleLoad } from './range.js';
import { personWeight } from './weight.js';

export { emptyKm, personWeight };
export const usualLoad = peopleLoad;
// The most it can carry at any distance: people, bags and freight together.
export function mostLoad(world, craft) {
  if (craft.freight) return world.freighters.types[craft.type].payloadKg;
  const { holds, otherTypes } = world.cargo, { typicalSeats } = find(world.aircraftTypes.types, craft.type);
  return Math.max(usualLoad(world, craft), holds[craft.type]?.payloadKg ?? otherTypes.find((x) => typicalSeats <= x.upToSeats).kgPerSeat * typicalSeats);
}
// The most it can carry over a distance. craft is an aircraft, or a type with its equipment: its seats, its fuel and how many extra tanks it has.
export const loadLimit = (world, craft, km) => Math.min(mostLoad(world, craft), Math.max(usualLoad(world, craft), loadFor(world, craft, km)));
// How far it goes before fuel starts to take room from the load.
export const fullLoadKm = (world, craft) => Math.min(craft.rangeKm, kmWith(world, craft, mostLoad(world, craft)));

import { rangeOf } from './range.js';

// Winglets and extra fuel tanks: which types can have them, what they cost and what they change. The figures are in data/equipment.json.
// An aircraft, or one still on order, keeps winglets: true and tanks: how many. Leaving either out means none.
export const equipmentFor = ({ equipment }, type) => ({ winglets: equipment.winglets.types[type] ?? null, tanks: equipment.tanks.types[type] ?? null });
export const equipmentOf = (plane) => ({ winglets: Boolean(plane.winglets), tanks: plane.tanks ?? 0 });
// The facts of a type with these fitted: how far it goes and how much it burns.
export function withEquipment(world, facts, type, { winglets = false, tanks = 0 }) {
  const can = equipmentFor(world, type), burn = (winglets && can.winglets ? 1 - can.winglets.saves : 1) * (1 + (can.tanks ? tanks * world.equipment.tanks.burns : 0));
  if (burn === 1 && !tanks) return facts;
  const now = { ...facts, ...(can.tanks && tanks ? { tanks } : {}), fuelKgPerKm: facts.fuelKgPerKm * burn }; return { ...now, rangeKm: rangeOf(world, { ...now, type }) };
}
// What going from one set to another costs, and how many hours it takes. Winglets stay on for good, and taking a tank out is only the work.
export function equipmentPrice(world, type, from, to) {
  const { winglets, tanks } = world.equipment, can = equipmentFor(world, type), wings = to.winglets && !from.winglets, more = to.tanks - from.tanks;
  return { cost: (wings ? can.winglets.price : 0) + Math.max(0, more) * tanks.price, hours: Math.max(wings ? winglets.hours : 0, Math.abs(more) * tanks.hours) };
}
export const isUsableEquipment = (world, type, { winglets, tanks }) => (winglets === undefined || (typeof winglets === 'boolean' && (!winglets || Boolean(equipmentFor(world, type).winglets)))) && (tanks === undefined || (Number.isInteger(tanks) && tanks >= 0 && tanks <= (equipmentFor(world, type).tanks?.most ?? 0)));

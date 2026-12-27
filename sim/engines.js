// Engine sets: every one has its own age, hours and history, apart from the aircraft it is on. How long until the workshop, what a set is worth, and which fit where. The figures are under engines in data/maintenance.json.
// A set is { id, type, make, built, hours, since, first }: the type it was made for, hours flown in all and since the workshop, and whether it is still on the aircraft it was made with. One in storage may have readyAt, and one that is only hired has hired.
import { find } from './cabin.js';
import { chance } from './chance.js';
import { typeOf } from './fleet.js';
import { ageOf, marketOf } from './aircraft-market.js';
import { DAY } from './clock.js';

export const engineMake = (world, plane) => plane.engines ?? marketOf(world, typeOf(world, plane)).engines[0];
export const familyOf = (world, type) => find(world.aircraftTypes.types, type).family;
export const bodyOfType = (world, type) => find(world.aircraftTypes.types, type).body;
// Hours of flying between two visits to the workshop. Older engines need it sooner.
export function lifeOf(world, type, years) { const { life, usualYears, eachYear, oldestYears } = world.maintenance.engines; return life[bodyOfType(world, type)] * (1 + eachYear * (usualYears - Math.min(years, oldestYears))); }
export const ageOfSet = (world, set, at) => ageOf(world, set.built, at);
// How much of the time until its next visit a set has used: 1 is the day it should go.
export const usedOf = (world, set, at) => set.since / lifeOf(world, set.type, ageOfSet(world, set, at));
// What an hour's upkeep comes to with this set, beside the usual one: the workshop is paid for with each flight, and an older set needs it more often.
export function upkeepTimes(world, set, at) { const { upkeepShare, usualYears } = world.maintenance.engines; return set ? 1 + upkeepShare * (lifeOf(world, set.type, usualYears) / lifeOf(world, set.type, ageOfSet(world, set, at)) - 1) : 1; }
// The engines on an aircraft, or for one that isn't the player's yet, as old as the ones it comes with.
export const enginesOn = (world, save, plane) => save.maintenance?.planes[plane?.id]?.set ?? (plane?.built ? { type: typeOf(world, plane), built: plane.engineBuilt ?? plane.built } : null);
// Does a set go on this aircraft? The same family, with a make the type can have.
export const fitsOn = (world, set, plane) => familyOf(world, set.type) === familyOf(world, typeOf(world, plane)) && marketOf(world, typeOf(world, plane)).engines.includes(set.make);
export const isReady = (set, at) => !(set.readyAt > at);

// The set an aircraft starts with. One that was already flying has used some of its engines' life. engineBuilt is on a used aircraft whose engines were changed before it was yours.
export function firstSet(world, save, plane, built, at) {
  const { startsUsed } = world.maintenance.engines, type = typeOf(world, plane), made = plane.engineBuilt ?? built, set = { type, make: engineMake(world, plane), built: made, hours: Math.round((plane.hours ?? world.orders.used.hoursAYear[bodyOfType(world, type)] * ageOf(world, built, at)) * Math.min(1, (at - made) / Math.max(1, at - built))), first: made === built };
  return { ...set, since: Math.round(at - built < DAY ? 0 : lifeOf(world, type, ageOf(world, made, at)) * startsUsed * chance(`${save.seed}:maintenance:${plane.id}:engines`, world.chance)) };
}

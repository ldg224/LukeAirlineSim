// How clean a cabin is and how worn its seats are. Each service profile says how its flights are cleaned, and passengers feel the result. The figures are in data/cabin-care.json.
// save.seats.planes holds { clean, wear, felt } for each aircraft, with missing: the seats taken out and never replaced, and bare: when the last of them came out. felt is the comfort points people go by. It only moves at midnight, and in steps, because flights on sale have to be worked out again when it does.
import { curve, find } from './cabin.js';
import { chance } from './chance.js';
import { DAY, HOUR } from './clock.js';
import { quoteFitting, resaleOf } from './fitting.js';
import { typeFacts, typeOf } from './fleet.js';
import { cleanTimesAfter } from './ground.js';
import { profileOn } from './service.js';

const between = ([from, to], share) => from + (to - from) * share;
// How a profile's flights are cleaned. A profile from before there was a choice is cleaned the usual way.
export const cleaningOf = ({ cabinCare: rules }, profile) => find(rules.cleaning, profile.cleaning ?? rules.usual);
export const cleaningOn = (world, save, a, b) => cleaningOf(world, profileOn(world, save, a, b));
// What cleaning adds to one flight beside the usual way, or takes off it, in dollars.
export const cleaningCost = (world, level, seats, hours) => level.aSeat * seats * cleanTimesAfter(world.turnaround, hours);

// Each way of cleaning in the order to show them, with what it means for one aircraft after a flight of so many hours: minutes of cleaning, dollars beside the usual way, and the comfort points it settles at.
export const cleaningChoices = (world, craft, hours) => world.cabinCare.cleaning.map((level) => ({ ...level, minutes: craft.seats * world.turnaround.numbers.cleanShort.value * cleanTimesAfter(world.turnaround, hours) * level.takes, cost: cleaningCost(world, level, craft.seats, hours), points: curve(world.cabinCare.cleanComfort, level.settles) }));

// How long seats last in an aircraft of a size, in hours of flying.
const lifeHours = (world, body, level) => level.seatYears * world.orders.used.hoursAYear[body];
// The wear a used aircraft comes with. Its seats are its first ones until they would have worn out, and after that nobody knows when they were last changed. The same aircraft always has the same.
export function wearOf(world, { type, built }, at) {
  const years = Math.max(0, at - built) / (world.orders.yearDays * DAY), { seatYears } = cleaningOf(world, {}); return years < seatYears ? years / seatYears : between(world.cabinCare.used.wear, chance(`${type}:${built}:seats`, world.chance));
}
const pointsOf = ({ cabinCare: rules }, { clean, wear }) => curve(rules.cleanComfort, clean) + curve(rules.wearComfort, wear), inSteps = ({ cabinCare: { comfortStep } }, points) => Math.round(points / comfortStep) * comfortStep;
const recordWith = (world, state) => ({ ...state, felt: inSteps(world, pointsOf(world, state)) });
export const startRecord = (world, id) => { const { clean, wear } = world.cabinCare.start; return { clean, wear: between(wear, chance(`${id}:seats`, world.chance)), felt: 0 }; };
// An aircraft that has just joined: spotless when new, and otherwise as clean as usual.
export function careOf(world, save, plane, at) {
  const { planes } = save.seats, { start } = world.cabinCare, built = plane.built ?? null;
  return (planes[plane.id] ??= built === null ? startRecord(world, plane.id) : recordWith(world, { clean: at - built < DAY ? 1 : start.clean, wear: plane.seatWear ?? wearOf(world, { type: typeOf(world, plane), built }, at) }));
}
// The points people feel in this aircraft now. None for one that isn't the player's yet.
export const feelOf = (save, craft) => save?.seats?.planes?.[craft.plane]?.felt ?? 0;

// About how many years an aircraft's seats have left, flying the week it has now. None while it has no week.
export function yearsLeft(world, save, plane, hoursAWeek) {
  const legs = save.timetables.filter((t) => t.aircraft === plane.id).flatMap((t) => t.legs), r = save.seats.planes[plane.id]; if (!r || !legs.length || !hoursAWeek) return null;
  const { body } = typeFacts(world, typeOf(world, plane)), life = legs.reduce((sum, x) => sum + lifeHours(world, body, cleaningOn(world, save, x.from, x.to)), 0) / legs.length; return ((1 - r.wear) * life) / (hoursAWeek * world.loans.weeksAYear);
}

// One flight with people on board: a little dirtier or cleaner, and a little more worn.
export function flown(world, save, plane, { from, to, leavesAt, landsAt }) {
  const r = save.seats?.planes?.[plane.id], level = cleaningOn(world, save, from, to); if (!r) return;
  r.clean += (level.settles - r.clean) * world.cabinCare.eachFlight; r.wear = Math.min(1, r.wear + (landsAt - leavesAt) / HOUR / lifeHours(world, typeFacts(world, typeOf(world, plane)).body, level));
}
// next is this airline with another service. Gives it back with what people will feel once its cabins have settled to the new way of cleaning, so that a normal week can be worked out before the change is made.
export function settledWith(world, save, next) {
  const planes = save.seats?.planes; if (!planes) return next;
  const settles = (one, id) => { const ways = one.timetables.filter((t) => t.aircraft === id).flatMap((t) => t.legs.flatMap((x) => x.days.map(() => cleaningOn(world, one, x.from, x.to).settles))); return ways.length ? curve(world.cabinCare.cleanComfort, ways.reduce((sum, x) => sum + x, 0) / ways.length) : 0; };
  return { ...next, seats: { ...next.seats, planes: Object.fromEntries(Object.entries(planes).map(([id, r]) => [id, { ...r, felt: r.felt + settles(next, Number(id)) - settles(save, Number(id)) }])) } };
}
// A check, or a new cabin: spotless again. wear is given when seats were changed.
export function cleaned(save, id, wear) { const r = save.seats?.planes?.[id]; if (r) Object.assign(r, { clean: 1, ...(wear === undefined ? {} : { wear }) }); return r; }
// Brings what people feel up to date. Says if it moved, so that flights on sale can be worked out again.
export function feelAgain(world, r) { const points = pointsOf(world, r); if (Math.abs(points - r.felt) < world.cabinCare.comfortMoves) return false; r.felt = inSteps(world, points); return true; }
// How many times as fast an aircraft wears between its checks, by how clean it is kept.
export const wearTimes = (world, save, plane) => { const r = save.seats?.planes?.[plane.id]; return r ? curve(world.cabinCare.faultTimes, r.clean) : 1; };
export const isWornOut = (r) => r?.wear >= 1 && !r.bare;
export const wearName = (world, wear) => world.cabinCare.wearNames.find(([upTo]) => wear <= upTo)[1];
// Has this aircraft no seats at all? It keeps its layout, so that they can be put back, but can't carry anyone.
export const hasNoSeats = (save, id) => Boolean(save.seats?.planes?.[id]?.bare);
// What the seats taken out of an aircraft would sell for. It is worth that much less without them.
export const missingWorth = (world, save, id) => (save.seats?.planes?.[id]?.missing ?? []).reduce((sum, s) => sum + resaleOf(world, s.seat, s.count, s.wear), 0);
// The same, averaged, for airlines whose cabins aren't followed one by one. They change their seats when a player is warned about theirs.
// What seats cost for each hour in the air, once the worn ones are sold: dollars, and the hours on the ground while new ones go in.
export function seatsPerHour(world, type, came, level) {
  const { wearWarns } = world.cabinCare, quote = quoteFitting(world, [], came, came, came, { fresh: true }), sold = quote.out.reduce((sum, s) => sum + resaleOf(world, s.seat, s.count, wearWarns), 0), flying = wearWarns * lifeHours(world, typeFacts(world, type).body, level);
  return { cost: (quote.total - sold) / flying, ground: quote.ms / HOUR / flying };
}
// The comfort points people feel: how clean this way of cleaning keeps a cabin, and the middle of a set of seats' life with them.
export function averageFeel({ cabinCare: rules }, level) {
  const { wearWarns, wearComfort } = rules, at = [0, ...wearComfort.map(([x]) => x).filter((x) => x > 0 && x < wearWarns), wearWarns], worth = at.map((x) => curve(wearComfort, x));
  return curve(rules.cleanComfort, level.settles) + at.slice(1).reduce((sum, x, i) => sum + (x - at[i]) * (worth[i] + worth[i + 1]) / 2, 0) / wearWarns;
}
export const isUsableCare = (r) => [r?.clean, r?.wear, r?.felt].every(Number.isFinite) && [r.clean, r.wear].every((x) => x >= 0 && x <= 1) && (r.bare === undefined || Number.isFinite(r.bare)) && (r.missing === undefined || (Array.isArray(r.missing) && r.missing.every((s) => typeof s.seat === 'string' && Number.isInteger(s.count) && s.count > 0)));

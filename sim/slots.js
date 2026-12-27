// Slots: at the busiest airports every landing and every take-off needs the right to one half hour on one day of the week. The rules and figures are in data/slots.json.
// A slot is { id, at, day, box, since, paid, paidAt, idleSince, seen, gone, risk }: day is 0 for Monday, and box counts half hours from midnight on the airport's own clock.
import { MINUTE, DAY, WEEK, weekday, localAt, minutesOf, isWithin } from './clock.js';
import { chance } from './chance.js';
import { planFor } from './live.js';
import { flightsBetween, refMonday } from './timetable.js';
import { slotsTaken } from './living-views.js';

const allDay = 24 * 60, spot = (x) => `${x.at}|${x.day}|${x.box}`, sameDay = (x) => `${x.at}|${x.day}`, inTime = (a, b) => a.day - b.day || a.box - b.box;
export const slotAirport = (world, iata) => world.slots.airports.find((a) => a.iata === iata);
export const boxesADay = (world) => allDay / world.slots.boxMinutes;
export const boxStart = (world, box) => box * world.slots.boxMinutes;
export const needsSlot = (world, iata, abroad) => { const a = slotAirport(world, iata); return Boolean(a) && (abroad || a.needs === 'all'); };

// The slots a list of flights uses, one for each end that needs one.
export function slotsUsedBy(world, flights) {
  const out = [], add = (f, iata, ms, zone, landing) => { if (!needsSlot(world, iata, f.abroad)) return; const t = localAt(ms, zone); out.push({ at: iata, day: WEEK.indexOf(weekday(t.day)), box: Math.floor(t.minutes / world.slots.boxMinutes), n: f.n, from: f.from, to: f.to, flightDay: f.day, landing }); };
  for (const f of flights) { add(f, f.from, f.leavesAt, f.zones[0], false); add(f, f.to, f.landsAt, f.zones[1], true); }
  return out;
}
const touches = (world, legs) => legs.some((x) => x.days.length && (slotAirport(world, x.from) || slotAirport(world, x.to)));
// One aircraft's, kept until its week or the aircraft changes: every check of one week needs the slots of all the others.
const weekKept = new WeakMap();
function slotsOf(world, plan, legs, from) {
  const week = JSON.stringify([from, legs]), old = weekKept.get(plan)?.get(legs[0].n); if (old?.week === week) return old.slots; if (!weekKept.has(plan)) weekKept.set(plan, new Map());
  const slots = slotsUsedBy(world, flightsBetween(plan, legs, from, from + WEEK.length * DAY)); weekKept.get(plan).set(legs[0].n, { week, slots }); return slots;
}
// The slots every aircraft's week uses in the seven days from a moment.
export function slotsNeeded(world, save, weeks, from) {
  return weeks.flatMap(({ aircraft, legs }) => { const plane = save.fleet.find((a) => a.id === aircraft); return plane && touches(world, legs) ? slotsOf(world, planFor(world, plane, save), legs, from) : []; });
}
// Which slot each flight uses, which flights have none, and which slots nobody uses.
export function matchSlots(held, needs) {
  const left = new Map(); for (const s of held) left.set(spot(s), [...(left.get(spot(s)) ?? []), s]);
  const missing = [], used = new Map(); for (const n of needs) { const s = left.get(spot(n))?.shift(); if (s) used.set(s, n); else missing.push(n); }
  return { used, missing: missing.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : inTime(a, b))), spare: [...left.values()].flat() };
}

// How many slots a half hour has for everyone together.
export const boxRoom = (world, iata, box) => (boxClosed(world, iata, box) ? 0 : Math.floor((slotAirport(world, iata).perHour * world.slots.boxMinutes) / 60));
// How much of a half hour other airlines want, from 0 to over 1. After The Great Reset it is what they really use. Before it, each airport's own quiet and busy half hours never change.
function wanted(world, airport, day, box, save) {
  if (save?.living) { const room = boxRoom(world, airport.iata, box); return room ? slotsTaken(world, save, airport.iata)[box] / room : 1; }
  const { day: points, week, luck, boxMinutes } = world.slots, at = box * boxMinutes, i = points.findIndex(([t]) => minutesOf(t) > at), [t0, a] = points[i - 1], [t1, b] = points[i], shape = a + ((b - a) * (at - minutesOf(t0))) / (minutesOf(t1) - minutesOf(t0));
  return Math.max(0, airport.busy * shape * week[WEEK[day]] + luck * (chance(`slots:${airport.iata}:${day}:${box}`, world.chance) - 1 / 2));
}
// Closed at night to everyone, flights from other countries included.
export function boxClosed(world, iata, box) {
  const rule = world.curfews.curfews.find((c) => c.iata === iata); return Boolean(rule) && isWithin(box * world.slots.boxMinutes, { from: rule.internationalArrivalsFrom ?? rule.from, until: rule.until });
}
// How many slots nobody has in one half hour. The ones an airline got from another airline were never free, so they don't count.
export function slotsLeft(world, held, iata, day, box, save) {
  const a = slotAirport(world, iata); if (boxClosed(world, iata, box)) return 0;
  const room = (a.perHour * world.slots.boxMinutes) / 60; return Math.max(0, (save?.living ? boxRoom(world, iata, box) - slotsTaken(world, save, iata)[box] : Math.floor(room * Math.max(0, 1 - wanted(world, a, day, box)))) - held.filter((s) => !s.bought && s.at === iata && s.day === day && s.box === box).length);
}
// What a slot costs when this share of them is wanted.
export function priceAt(world, iata, share) { const { quietTimes, busyTimes, roundTo } = world.slots.price; return Math.round((slotAirport(world, iata).price * (quietTimes + (busyTimes - quietTimes) * share * share)) / roundTo) * roundTo; }
export const slotPrice = (world, iata, day, box, save) => priceAt(world, iata, Math.min(1, wanted(world, slotAirport(world, iata), day, box, save)));
export const othersPrice = (world, iata, day, box, save) => slotPrice(world, iata, day, box, save) * world.slots.others.priceTimes;
// The nearest half hour that day with a slot left, or null.
export function nearestFree(world, held, { at, day, box }, save) {
  for (let away = 1; away < boxesADay(world); away++) for (const b of [box + away, box - away]) if (b >= 0 && b < boxesADay(world) && slotsLeft(world, held, at, day, b, save) > 0) return b;
  return null;
}

// How the missing slots would be got, cheapest way first: a spare one that day moves to the new time for the difference in price (a small move works even when the time is full), then the free ones for new airlines, then cash.
// Gives { held, takes: [{ at, day, box, how, price }], cost, full }. full lists the flights that can't have one.
export function getSlots(world, held, needs, day, save) {
  const { missing, spare } = matchSlots(held, needs), takes = [], full = [], { boxes } = world.slots.smallMove, away = (s, n) => Math.abs(s.box - n.box); let next = [...held];
  // Full times choose first, because only a slot close by can move into one. Each flight takes the nearest spare slot.
  const isFull = (n) => slotsLeft(world, held, n.at, n.day, n.box, save) < 1, inTurn = [...missing.filter(isFull), ...missing.filter((n) => !isFull(n))];
  for (const n of inTurn) {
    const none = slotsLeft(world, next, n.at, n.day, n.box, save) < 1, old = spare.filter((s) => sameDay(s) === sameDay(n) && (!none || away(s, n) <= boxes)).sort((a, b) => away(a, n) - away(b, n) || a.box - b.box)[0]; if (none && !old) { full.push(n); continue; }
    const price = slotPrice(world, n.at, n.day, n.box, save); if (old) spare.splice(spare.indexOf(old), 1);
    if (old) { const { bought, idleSince, ...kept } = old, more = Math.max(0, price - slotPrice(world, old.at, old.day, old.box, save)); next = next.map((s) => (s === old ? { ...kept, box: n.box, paid: old.paid + more, ...(none ? { bought: true } : {}) } : s)); takes.push({ ...n, how: 'moved', price: more }); continue; }
    const free = next.filter((s) => sameDay(s) === sameDay(n)).length < world.slots.newAirline.freeADay, paid = free ? 0 : price;
    next.push({ at: n.at, day: n.day, box: n.box, since: day, paid }); takes.push({ ...n, how: free ? 'free' : 'cash', price: paid });
  }
  return { held: next, takes, full, cost: takes.reduce((sum, t) => sum + t.price, 0) };
}
const weeksOf = (save, week) => [...save.timetables.filter((t) => t.aircraft !== week?.aircraft), ...(week ? [week] : [])];
// What starting this week would do to the airline's slots.
export const slotsFor = (world, save, week, now) => (touches(world, week.legs) ? getSlots(world, save.slots.list, slotsNeeded(world, save, weeksOf(save, week), refMonday(now) * DAY), 0, save) : { held: save.slots.list, takes: [], full: [], cost: 0 });
export const slotsInUse = (world, save, now) => matchSlots(save.slots.list, slotsNeeded(world, save, save.timetables, refMonday(now) * DAY));

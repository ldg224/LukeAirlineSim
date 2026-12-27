// Slots at busy airports. What this can plug into is listed at the top of sim/systems.js, and the rules are in sim/slots.js.
import { DAY, MINUTE, WEEK, localAt, weekday } from '../clock.js';
import { refMonday } from '../timetable.js';
import { airportOf } from '../demand.js';
import { slotAirport, boxesADay, boxStart, boxClosed, slotsNeeded, matchSlots, getSlots, slotsFor, slotsLeft, slotPrice, othersPrice, nearestFree, slotsInUse } from '../slots.js';

const whole = Number.isInteger, city = (world, iata) => airportOf(world, iata).city, clock = (world, box) => { const at = boxStart(world, box), two = (n) => String(n).padStart(2, '0'); return `${two(Math.floor(at / 60))}:${two(at % 60)}`; };
const keep = (mine, list) => { mine.list = list.map((s) => (s.id ? s : { ...s, id: mine.nextId++ })); };
// Flights that already run never lose their place: when clocks change or an aircraft's times move by themselves, their slots move too, and one that is short is given.
function follow(world, mine, needs, day) {
  const { used, missing, spare } = matchSlots(mine.list, needs), idle = new Set(spare);
  for (const n of missing) { const s = [...idle].find((x) => x.at === n.at && x.day === n.day); if (s) { s.box = n.box; delete s.bought; idle.delete(s); delete s.idleSince; } else mine.list.push({ id: mine.nextId++, at: n.at, day: n.day, box: n.box, since: day, paid: 0 }); }
  for (const s of used.keys()) delete s.idleSince; for (const s of idle) s.idleSince ??= day;
}

// One slot's day is over: did its flight go? A slot keeps seen and gone for this review, and risk is how many flights in a row must still go.
function review(world, save, mine, needs, day, out) {
  const { weeks, share, chances } = world.slots.review, called = new Set((save.cancelled ?? []).map((f) => `${f.number} ${f.day}`)), { used } = matchSlots(mine.list, needs), lost = [], warned = [];
  for (const s of mine.list) {
    if (WEEK[s.day] !== weekday(day)) continue; const flight = used.get(s), went = Boolean(flight) && ![day, day - 1].some((d) => called.has(`${flight.n} ${d}`) && weekday(d) === weekday(flight.flightDay));
    if (s.risk) { if (!went) lost.push(s); else if (s.risk > 1) s.risk -= 1; else delete s.risk; continue; }
    if (!flight) continue; // Slots nobody uses have a rule of their own: see idle.
    s.seen = (s.seen ?? 0) + 1; s.gone = (s.gone ?? 0) + (went ? 1 : 0); if (s.seen < weeks) continue; if (s.gone / s.seen < share) { s.risk = chances; warned.push(s); } delete s.seen; delete s.gone;
  }
  const tell = (kind, list) => { for (const place of new Set(list.map((s) => s.at))) out.tell(kind, { place, count: list.filter((s) => s.at === place).length }); };
  tell('risk', warned); tell('missed', lost); mine.list = mine.list.filter((s) => !lost.includes(s));
}
// What handing a slot back gives: all of it straight away, and part of it later.
export const refundOf = (world, s, now) => Math.round(s.paid * (s.paidAt !== undefined && now - s.paidAt <= world.slots.refund.minutes * MINUTE ? 1 : world.slots.refund.share));

export const slots = {
  data: ['slots'],
  // An airline from before slots gets the ones its flights already use.
  fill(world, save, mine) { if (mine) return mine; const fresh = { list: [], nextId: 1 }; if (save.timetables?.length) follow(world, fresh, slotsNeeded(world, save, save.timetables, save.advancedTo), 0); return fresh; },
  usable: (world, mine) => whole(mine.nextId) && Array.isArray(mine.list) && mine.list.every((s) => whole(s.id) && Boolean(slotAirport(world, s.at)) && WEEK[s.day] !== undefined && whole(s.box) && s.box >= 0 && s.box < boxesADay(world) && Number.isFinite(s.since) && Number.isFinite(s.paid) && (s.idleSince === undefined || Number.isFinite(s.idleSince))),
  daily(world, save, at, out) {
    const mine = save.slots; if (!mine) return; const needs = slotsNeeded(world, save, save.timetables, at); follow(world, mine, needs, out.day); review(world, save, mine, needs, localAt(at, airportOf(world, save.airline.home).zone).day - 1, out);
    const { warnDays, loseDays } = world.slots.idle, idle = (s) => (s.idleSince === undefined ? -1 : out.day - s.idleSince), places = (days) => [...new Set(mine.list.filter((s) => idle(s) === days).map((s) => s.at))];
    for (const place of places(warnDays)) out.tell('idle', { place, count: mine.list.filter((s) => s.at === place && idle(s) === warnDays).length });
    for (const place of places(loseDays)) out.tell('lost', { place, count: mine.list.filter((s) => s.at === place && idle(s) === loseDays).length });
    mine.list = mine.list.filter((s) => idle(s) < loseDays);
  },
  changed(world, save, what, out) {
    if (what.kind !== 'week-started' || !save.slots) return;
    // Two aircraft that swap take their slots with them. Any other new week pays for what it needs.
    const got = what.swapped ? { held: save.slots.list, takes: [], cost: 0 } : slotsFor(world, save, save.timetables.find((t) => t.aircraft === what.aircraft) ?? { aircraft: what.aircraft, legs: [] }, out.at);
    keep(save.slots, got.held.map((s) => (s.id ? s : { ...s, since: out.day }))); follow(world, save.slots, slotsNeeded(world, save, save.timetables, refMonday(out.at) * DAY), out.day); if (got.cost) out.pay('slots', got.cost, { aircraft: what.aircraft, count: got.takes.length });
  },
  problems(world, save, week, now) {
    if (!save.slots) return []; const got = slotsFor(world, save, week, now), times = (n) => `${WEEK[n.day]} ${clock(world, n.box)}`;
    if (got.full.length) return got.full.map((n) => { const near = nearestFree(world, got.held, n, save); return { title: `No Slot Left at ${city(world, n.at)}`, text: `${times(n)} is full. ${near === null ? 'No other time is free that day.' : `The nearest free time is ${clock(world, near)}.`} You can also ask another airline for one on Slot Holdings.`, f: { n: n.n, day: n.flightDay }, slot: { at: n.at, day: n.day, box: n.box }, swapFree: true }; });
    return got.cost > Math.max(0, save.cash) ? [{ title: 'Not Enough Cash for Slots', text: 'The slots for these flights cost more than you have.', swapFree: true }] : [];
  },
  tells: {
    risk: (world, save, x, fmt) => ({ title: 'Slots at Risk', text: `${fmt.count(x.count, 'slot', 'slots')} at ${city(world, x.place)} had too few flights in the last ${fmt.whole(world.slots.review.weeks)} weeks. The next ${fmt.whole(world.slots.review.chances)} must all go, or ${x.count > 1 ? 'they are' : 'it is'} lost.`, page: 'slot-holdings' }),
    missed: (world, save, x, fmt) => ({ title: 'Slots Lost', text: `${fmt.count(x.count, 'slot', 'slots')} at ${city(world, x.place)} went back because a flight that had to go didn’t.`, page: 'slot-holdings' }),
    idle: (world, save, x, fmt) => ({ title: 'Slots Not Used', text: `${fmt.count(x.count, 'slot', 'slots')} at ${city(world, x.place)} will go back in ${fmt.count(world.slots.idle.loseDays - world.slots.idle.warnDays, 'day', 'days')} unless a flight uses ${x.count > 1 ? 'them' : 'it'}.`, page: 'slot-holdings' }),
    lost: (world, save, x, fmt) => ({ title: 'Slots Gone Back', text: `${fmt.count(x.count, 'slot', 'slots')} at ${city(world, x.place)} went back because no flight used ${x.count > 1 ? 'them' : 'it'}.`, page: 'slot-holdings' }),
  },
};

// What a page can do. days are numbers from 0 for Monday, boxes the half hours, and one slot is got for each of both.
export const wantedSlots = (at, boxes, days) => days.flatMap((day) => boxes.map((box) => ({ at, day, box })));
export function takeSlots(world, save, mine, out, { at, boxes, days }) {
  if (!slotAirport(world, at) || !days.length) return { problem: { kind: 'days' } };
  const got = getSlots(world, mine.list, [...mine.list.map(({ at: a, day, box: b }) => ({ at: a, day, box: b })), ...wantedSlots(at, boxes, days)], out.day, save), had = new Set(mine.list.map((s) => s.id)); if (got.full.length) return { problem: { kind: 'full', full: got.full } };
  if (!out.canPay(got.cost)) return { problem: { kind: 'cash', short: got.cost - save.cash } };
  keep(mine, got.held); for (const s of mine.list) if (!had.has(s.id)) s.paidAt = out.at; const count = days.length * boxes.length; if (got.cost) out.pay('slots', got.cost, { airport: at, count }); return { cost: got.cost, count };
}
// Another airline's slot, in a half hour with none left: for cash, or for one of yours that nobody uses.
export function fromOthers(world, save, mine, out, { at, box, day, give }) {
  if (boxClosed(world, at, box)) return { problem: { kind: 'closed' } }; if (slotsLeft(world, mine.list, at, day, box, save) > 0) return { problem: { kind: 'free' } };
  const mineToo = give && swapsFor(world, save, { at, box, day }, out.at).find((x) => x.slot.id === give); if (give && !mineToo?.fair) return { problem: { kind: 'swap' } };
  const cost = give ? 0 : othersPrice(world, at, day, box, save); if (!out.canPay(cost)) return { problem: { kind: 'cash', short: cost - save.cash } };
  keep(mine, [...mine.list.filter((s) => s.id !== give), { at, day, box, since: out.day, paid: give ? mineToo.slot.paid : cost, paidAt: out.at, bought: true }]); if (cost) out.pay('slots', cost, { airport: at, count: 1 }); return { cost };
}
// Your slots at the same airport that no flight uses, and whether the other airline would take each one.
export const swapsFor = (world, save, { at, box, day }, now) => slotsInUse(world, save, now).spare.filter((s) => s.at === at).map((slot) => ({ slot, fair: slotPrice(world, at, slot.day, slot.box, save) >= world.slots.others.swapFrom * slotPrice(world, at, day, box, save) }));
export function giveBack(world, save, mine, out, ids) {
  const spare = new Set(slotsInUse(world, save, out.at).spare.map((s) => s.id)); if (!ids.length || ids.some((id) => !spare.has(id))) return { problem: { kind: 'used' } };
  const back = mine.list.filter((s) => ids.includes(s.id)).reduce((n, s) => n + refundOf(world, s, out.at), 0); mine.list = mine.list.filter((s) => !ids.includes(s.id)); if (back) out.receive('slots', back, { count: ids.length }); return { count: ids.length, back };
}

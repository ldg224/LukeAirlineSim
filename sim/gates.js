// Gates: every flight gets a shared one by itself. Some airports also rent out domestic gates. The gates and figures are in data/gates.json.
// A turn is one aircraft's stop: { aircraft, n, next, landsAt, leavesAt, abroad, size, people }.
import { MINUTE, HOUR, DAY, WEEK, localAt, isWithin, minutesOf, weekday } from './clock.js';
import { chance } from './chance.js';
import { airportOf } from './demand.js';
import { craftOf, typeOf } from './fleet.js';
import { planFor } from './live.js';
import { flightsBetween, refMonday } from './timetable.js';

const add = (list, of) => list.reduce((sum, x) => sum + of(x), 0);
export const gateAirport = (world, iata) => world.gates.airports.find((a) => a.iata === iata);
export const gatesAt = (world, iata) => (gateAirport(world, iata)?.gates ?? []).map(([name, terminal, size, abroad, boarding]) => ({ id: `${terminal}-${name}`, name, terminal, size, abroad: Boolean(abroad), boarding }));
const sizes = (world) => Object.keys(world.gates.sizes);
export const sizeFor = (world, wingspanM) => sizes(world).find((s) => wingspanM < world.gates.sizes[s]) ?? sizes(world).at(-1);
export const fits = (world, gate, size) => sizes(world).indexOf(gate.size) >= sizes(world).indexOf(size);

// Who has a gate: 'offered' for rent, another airline that is based there, or null when everyone shares it. A gate that has changed hands is in save.gates.moved.
export const gateKey = (iata, id) => `${iata} ${id}`;
export function holderOf(world, iata, gate, save) {
  const moved = save?.gates?.moved?.[gateKey(iata, gate.id)]; if (moved) return moved;
  const a = gateAirport(world, iata); if (!a?.rents || gate.abroad) return null;
  const { offered, taken } = world.gates, at = chance(`gate:${iata}:${gate.id}`, world.chance), here = world.airlines.airlines.filter((x) => x.bases?.[iata]);
  return at < offered ? 'offered' : at < offered + taken && here.length ? here[Math.floor(chance(`holder:${iata}:${gate.id}`, world.chance) * here.length)].id : null;
}
export const rentOf = (world, gate) => world.gates.rent[gate.size];
// The gates other airlines rent, and how many hours of a day each one stands empty.
export function othersGates(world, iata, save) {
  const { from, to, hoursADay } = world.gates.othersUse; return gatesAt(world, iata).map((gate) => ({ ...gate, airline: holderOf(world, iata, gate, save) })).filter((g) => g.airline && !['offered', 'you'].includes(g.airline)).map((g) => ({ ...g, weekly: rentOf(world, g), freeHoursADay: Math.round(hoursADay * (1 - from - (to - from) * chance(`use:${iata}:${g.id}`, world.chance))) }));
}

// A gate is known by its id, such as T3-9, because two terminals can both have a gate 9.
// Deals with other airlines about gates: { kind: 'gate', airline, airport, gate, lent } and either hours: { from, until } for every day or windows: [{ days, from, until }].
// lent is true for the player's own gate in someone else's hands.
export const windowsOf = (d) => d.windows ?? [{ days: WEEK, ...d.hours }];
export const hoursAWeek = (d) => add(windowsOf(d), (w) => w.days.length * (minutesOf(w.until) - minutesOf(w.from))) / 60;
export const clash = (a, b) => windowsOf(a).some((v) => windowsOf(b).some((w) => v.days.some((d) => w.days.includes(d)) && minutesOf(v.from) < minutesOf(w.until) && minutesOf(w.from) < minutesOf(v.until)));
const openAt = (d, { day, minutes }) => windowsOf(d).some((w) => w.days.includes(weekday(day)) && isWithin(minutes, w));
const dealsAt = (save, iata) => (save.partnerships?.deals ?? []).filter((d) => d.kind === 'gate' && d.airport === iata);
export function gatesToUse(world, save, iata) {
  const all = gatesAt(world, iata), mine = (save.gates?.list ?? []).filter((x) => x.at === iata), deals = dealsAt(save, iata), named = (id) => all.find((g) => g.id === id);
  return [...mine.map((x) => ({ ...named(x.gate), rented: x, not: deals.filter((d) => d.lent && d.gate === x.gate) })), ...deals.filter((d) => !d.lent && named(d.gate)).map((d) => ({ ...named(d.gate), deal: d, only: d }))];
}

// Every stop at one airport in the seven days from a moment.
export function turnsAt(world, save, iata, from) {
  const out = [], until = from + WEEK.length * DAY;
  for (const t of save.timetables) {
    const plane = save.fleet.find((a) => a.id === t.aircraft); if (!plane || !t.legs.some((x) => x.to === iata && x.days.length)) continue;
    const list = flightsBetween(planFor(world, plane, save), t.legs, from - DAY, until + WEEK.length * DAY), craft = craftOf(world, plane), size = sizeFor(world, world.aircraftTypes.types.find((x) => x.id === typeOf(world, plane)).wingspanM);
    list.forEach((f, i) => { const next = list[i + 1]; if (f.to === iata && next && f.landsAt >= from && f.landsAt < until) out.push({ aircraft: plane.id, n: f.n, next: next.n, from: f.from, to: next.to, landsAt: f.landsAt, leavesAt: next.leavesAt, abroad: f.abroad || next.abroad, size, seats: craft.seats }); });
  }
  return out.sort((a, b) => a.landsAt - b.landsAt || a.n - b.n);
}
// When a stop needs its gate. A long one is towed away in between.
export function gateTimes(world, turn) {
  const { aroundMinutes, stayMinutes } = world.gates, around = aroundMinutes * MINUTE;
  return turn.leavesAt - turn.landsAt <= stayMinutes * MINUTE ? [[turn.landsAt, turn.leavesAt]] : [[turn.landsAt, turn.landsAt + around], [turn.leavesAt - around, turn.leavesAt]];
}
// Gives every stop a gate: your own first, then a shared one that fits and isn't in use by you. gate is null where the gates aren't known or none fits.
export function gatePlan(world, save, iata, from) {
  const own = gatesToUse(world, save, iata), taken = new Set(own.map((g) => g.id)), shared = gatesAt(world, iata).filter((g) => !taken.has(g.id) && !holderOf(world, iata, g, save)), busy = new Map(), spare = world.gates.spareMinutes * MINUTE, zone = airportOf(world, iata).zone;
  const inHours = (g, times) => times.every(([a, b]) => { const clock = [a, b].map((ms) => localAt(ms, zone)); return (!g.only || clock.every((m) => openAt(g.only, m))) && !g.not?.some((d) => clock.some((m) => openAt(d, m))); });
  const free = (g, times) => (busy.get(g.id) ?? []).every(([a, b]) => times.every(([c, d]) => d + spare <= a || c >= b + spare)), suits = (g, t) => g.abroad === t.abroad && fits(world, g, t.size);
  return turnsAt(world, save, iata, from).map((turn) => {
    const times = gateTimes(world, turn), mine = own.find((g) => suits(g, turn) && inHours(g, times) && free(g, times)), good = mine ? [] : shared.filter((g) => suits(g, turn)), first = Math.floor(chance(`turn:${iata}:${turn.n}`, world.chance) * good.length);
    const gate = mine ?? [...good.slice(first), ...good.slice(0, first)].find((g) => free(g, times)) ?? null; if (gate) busy.set(gate.id, [...(busy.get(gate.id) ?? []), ...times]);
    return { ...turn, times, gate, own: Boolean(mine) };
  });
}
// How much of an airport's domestic flying uses your own gates, from 0 to 1.
export function ownShare(world, save, iata, now) {
  if (!gatesToUse(world, save, iata).length) return 0; const home = gatePlan(world, save, iata, refMonday(now) * DAY).filter((t) => !t.abroad); return home.length ? home.filter((t) => t.own).length / home.length : 0;
}
// What one of the player's own gates does in a normal week: stops, hours in use, hours free a day.
export function gateUse(world, plan, id) {
  const turns = plan.filter((t) => t.gate?.id === id), hours = add(turns, (t) => add(t.times, ([a, b]) => b - a)) / HOUR; return { turns: turns.length, hours, freeHoursADay: Math.max(0, Math.round(world.gates.othersUse.hoursADay - hours / WEEK.length)) };
}
// How many stops a week pay for a gate, for an aircraft with this many people on board each way.
export const turnsToPay = (world, gate, people) => (people > 0 ? Math.ceil(rentOf(world, gate) / (world.gates.worth * people * 2)) : null);

// Gates: every flight gets a shared one by itself. Big airports also rent some out. The gates and figures are in data/gates.json.
// A turn is one aircraft's stop: { aircraft, n, next, landsAt, leavesAt, abroad, size, people }.
import { MINUTE, HOUR, DAY, WEEK, localAt, isWithin, minutesOf, momentOf, weekday } from './clock.js';
import { chance } from './chance.js';
import { curve } from './cabin.js';
import { timetableAt } from './boards.js';
import { idOf } from './systems/sisters.js';
import { airportOf, airportPeople } from './demand.js';
import { craftOf, typeOf } from './fleet.js';
import { planFor } from './live.js';
import { flightsBetween, refMonday } from './timetable.js';
import { inShared } from './living-skies.js';

const add = (list, of) => list.reduce((sum, x) => sum + of(x), 0);
export const gateAirport = (world, iata) => world.gates.airports.find((a) => a.iata === iata);
const made = new WeakMap();
// Every gate at an airport. Where none are mapped, a number of them worked out from its passengers, each with guessed: true. either is a gate for flights at home and between countries.
export function allGatesAt(world, iata) {
  if (!made.has(world.gates)) made.set(world.gates, new Map()); const kept = made.get(world.gates); if (kept.has(iata)) return kept.get(iata);
  const known = gateAirport(world, iata), real = known?.gates ?? [], make = (ours) => ([name, terminal, size, kind, boarding]) => ({ id: `${terminal}-${name}`, airport: iata, name, terminal, size, abroad: kind === 1, ...(kind > 1 ? { either: true } : {}), boarding, ...(ours ? { guessed: true } : {}), ...(known?.held?.[terminal] ? { held: known.held[terminal] } : {}) }), list = [...real.map(make(false)), ...guessedGates(world, iata, known).map(make(true))];
  kept.set(iata, list); return list;
}
// more is how many gates an airport has beyond the ones somebody has mapped, numbered on from the highest.
function guessedGates(world, iata, known) {
  const { peoplePerGate, least, most, terminal, bigFromM, bigEvery } = world.gates.guess, a = airportOf(world, iata); if (!a) return []; const order = sizes(world), long = (a.runways ?? []).some((r) => r.lengthM >= bigFromM), every = long ? bigEvery[a.size] : 0;
  const from = known ? Math.max(0, ...known.gates.map((g) => parseInt(g[0]) || 0)) : 0, count = known ? known.more ?? 0 : Math.min(most, Math.max(least, Math.round(airportPeople(world, a).people / peoplePerGate)));
  return Array.from({ length: count }, (_, i) => [String(from + i + 1), terminal, every && !((i + 1) % every) ? order.at(-2) : order[0], 2, '']);
}
// The gates your flights and deals can use: all but the ones in a terminal only one other airline uses. After The Great Reset no airline has a terminal to itself, and those gates are for rent like others (holderOf).
export const gatesAt = (world, iata) => (world.living?.on ? allGatesAt(world, iata) : allGatesAt(world, iata).filter((g) => !g.held));
const serves = (gate, abroad) => gate.either || gate.abroad === abroad;
const sizes = (world) => Object.keys(world.gates.sizes);
export const sizeFor = (world, wingspanM) => sizes(world).find((s) => wingspanM < world.gates.sizes[s]) ?? sizes(world).at(-1);
export const fits = (world, gate, size) => sizes(world).indexOf(gate.size) >= sizes(world).indexOf(size);

// Whether an airport rents any gates out: it is big enough, and has some for flights at home.
export const rentsGates = (world, iata) => (gateAirport(world, iata)?.gates.length ?? 0) >= world.gates.rentsFrom && gatesAt(world, iata).some((g) => !g.abroad);
const settled = new WeakMap();
// Which gates at an airport are for rent, and which other airlines rent, as gate id => 'offered' or an airline. Worked out for each size in each terminal, so every one of them keeps some shared gates. After The Great Reset the world holds only some of the airlines, so `everyone` lists them all: a city keeps the gates it always rented, whoever is still around.
function rentedOut(world, iata) {
  let kept = settled.get(world.gates); if (kept?.airlines !== world.airlines) settled.set(world.gates, kept = { airlines: world.airlines, by: new Map() }); if (kept.by.has(iata)) return kept.by.get(iata);
  const { who, mostly = {} } = gateAirport(world, iata) ?? {}, { offered, taken } = world.gates, here = (world.airlines.everyone ?? world.airlines.airlines).filter((x) => x.bases?.[iata]).map((x) => x.id), out = new Map(Object.entries(who ?? {}));
  if (!who && rentsGates(world, iata)) for (const list of Map.groupBy(gatesAt(world, iata).filter((g) => !g.abroad), (g) => `${g.terminal} ${g.size}`).values()) {
    const one = mostly[list[0].terminal], rent = one ? 0 : Math.floor(list.length * offered), luck = new Map(list.map((g) => [g, chance(`gate:${iata}:${g.id}`, world.chance)])), sorted = [...list].sort((a, b) => luck.get(a) - luck.get(b)).slice(0, Math.floor(list.length * (offered + taken)));
    sorted.forEach((g, i) => { const holder = i < rent ? 'offered' : one ?? here[Math.floor(chance(`holder:${iata}:${g.id}`, world.chance) * here.length)]; if (holder) out.set(g.id, holder); });
  }
  kept.by.set(iata, out); return out;
}
// Who has a gate: 'offered' for rent, another airline that is based there, or null when everyone shares it. A gate that has changed hands is in save.gates.moved.
export const gateKey = (iata, id) => `${iata} ${id}`;
// After The Great Reset nobody had one on the first day, so all of those are for rent.
export function holderOf(world, iata, gate, save) { const moved = save?.gates?.moved?.[gateKey(iata, gate.id)]; if (moved) return moved; const today = gate.held ?? rentedOut(world, iata).get(gate.id) ?? null; return today && save?.living ? 'offered' : today; }
// Real players rent from one set of gates (inShared). What the others have comes from their cards, into save.gates.moved, and each gate is written down online before it is rented (app/online/gates.js).
export const isForRent = (world, iata, id) => gatesAt(world, iata).some((g) => g.id === id && holderOf(world, iata, g, { living: {} }) === 'offered');
// How many gates one player can have at an airport, all their airlines together, and how many they have.
export function mostGates(world, save, iata) { if (!inShared(save)) return Infinity; const { oneIn, least } = world.gates.perPlayer; return Math.max(least, Math.floor(gatesAt(world, iata).filter((g) => isForRent(world, iata, g.id)).length / oneIn)); }
export const gatesHeld = (save, iata) => (save.gates?.list ?? []).filter((x) => x.at === iata).length + Object.entries(save.gates?.moved ?? {}).filter(([key, who]) => key.startsWith(gateKey(iata, '')) && save.living?.kin?.[who]).length;
// The share of its day a rented gate has to be used, or the airport takes it back. It grows as the airport runs out of gates to rent.
export function minimumUse(world, save, iata) {
  const all = gatesAt(world, iata).map((g) => holderOf(world, iata, g, save)).filter(Boolean), left = all.filter((x) => x === 'offered').length - (save.gates?.list ?? []).filter((x) => x.at === iata && !save.gates.moved?.[gateKey(iata, x.gate)]).length;
  return world.gates.minimumUse.find(([from]) => left / Math.max(1, all.length) >= from)[1];
}
export const refundable = (world, x, now) => x.paidAt !== undefined && now - x.paidAt <= world.gates.refundMinutes * MINUTE;
// What a gate costs a week: more for a bigger one, and at a busier airport.
export function rentOf(world, { size, airport }) { const { rent, rentByPeople, rentStep } = world.gates; return Math.round((rent[size] * curve(rentByPeople, airportPeople(world, airportOf(world, airport)).people)) / rentStep) * rentStep; }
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
    const plane = save.fleet.find((a) => a.id === t.aircraft); if (!plane || !t.legs.some((x) => x.to === iata && x.days.length) || plane.freighter) continue; // A freighter parks at the cargo stands.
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
// Gives every stop a gate: the one you picked, then your own, then a shared one that fits and isn't in use by you. gate is null where the gates aren't known or none fits.
// save.gates.picks holds gates by airport and landing flight number, order who gets your own gates first at an airport, and near the terminal to try first for a shared one.
export function gatePlan(world, save, iata, from) {
  const own = gatesToUse(world, save, iata), taken = new Set(own.map((g) => g.id)), all = gatesAt(world, iata).filter((g) => !taken.has(g.id)), shared = all.filter((g) => !holderOf(world, iata, g, save)), spare = world.gates.spareMinutes * MINUTE, zone = airportOf(world, iata).zone, stops = turnsAt(world, save, iata, from), { picks = {}, order = {}, near = {} } = save.gates ?? {};
  const inHours = (g, times) => times.every(([a, b]) => { const clock = [a, b].map((ms) => localAt(ms, zone)); return (!g.only || clock.every((m) => openAt(g.only, m))) && !g.not?.some((d) => clock.some((m) => openAt(d, m))); });
  // Two players' flights never get the same shared gate by themselves at the same time: whoever's airline comes later in the list goes to another one. A gate the player picked stays picked.
  const met = new Map(); for (const t of toldAt(world, save, iata, from, from + 2 * WEEK.length * DAY)) if (t.gate && t.airline < save.living.me) met.set(t.gate.id, [...(met.get(t.gate.id) ?? []), ...t.times]);
  const isClear = (g, times) => (met.get(g.id) ?? []).every(([a, b]) => times.every(([c, d]) => d + spare <= a || c >= b + spare));
  // was is where each stop would be if every gate were shared. It stays there if that gate still is. If not it gets a shared one in the same terminal, and when they are all full it is let onto the first gate after all. So nobody changes terminal because others rent gates.
  const handOut = (open, was) => {
    const busy = new Map(), free = (g, times) => (busy.get(g.id) ?? []).every(([a, b]) => times.every(([c, d]) => d + spare <= a || c >= b + spare)), suits = (g, t) => serves(g, t.abroad) && fits(world, g, t.size);
    const turns = stops.map((turn) => ({ ...turn, times: gateTimes(world, turn), gate: null, own: false })), use = (turn, gate, more) => { Object.assign(turn, { gate, ...more }); busy.set(gate.id, [...(busy.get(gate.id) ?? []), ...turn.times]); };
    for (const turn of turns) { const id = picks[pickKey(iata, turn.n)], mine = own.find((g) => g.id === id), g = mine ?? open.find((x) => x.id === id); if (g && suits(g, turn) && (!mine || inHours(g, turn.times)) && free(g, turn.times)) use(turn, g, { own: Boolean(mine), picked: true }); }
    const sorted = { people: (a, b) => b.seats - a.seats, quick: (a, b) => a.leavesAt - a.landsAt - (b.leavesAt - b.landsAt) }[order[iata]] ?? (() => 0);
    for (const turn of turns.filter((t) => !t.gate).sort(sorted)) { const g = own.find((x) => suits(x, turn) && inHours(x, turn.times) && free(x, turn.times)); if (g) use(turn, g, { own: true }); }
    if (was) turns.forEach((turn, i) => { if (!turn.gate && open.includes(was[i]) && free(was[i], turn.times) && isClear(was[i], turn.times)) use(turn, was[i], {}); });
    turns.forEach((turn, i) => {
      if (turn.gate) return; const good = open.filter((g) => suits(g, turn)), at = Math.floor(chance(`turn:${iata}:${turn.n}`, world.chance) * good.length), list = [...good.slice(at), ...good.slice(0, at)], first = was?.[i]?.terminal ?? near[iata], choices = [...list.filter((x) => x.terminal === first), ...(was?.[i] ? [was[i]] : []), ...list], g = choices.find((x) => free(x, turn.times) && isClear(x, turn.times)) ?? choices.find((x) => free(x, turn.times)); if (g) use(turn, g, {});
    });
    return turns;
  };
  return all.length === shared.length || gateAirport(world, iata)?.who ? handOut(shared) : handOut(shared, handOut(all).map((t) => t.gate));
}
// ---- Between real players ----
// The gates an airline's flights really use at one airport in a normal week, for its card: { at, n, next, lands, stays, gate, days }. lands is the clock there in minutes, stays is how many, and days are when it lands. gate is null where none was free.
export function turnsFor(world, save, iata, now) {
  const { zone } = airportOf(world, iata), rows = new Map();
  for (const t of gatePlan(world, save, iata, refMonday(now) * DAY)) { const { day, minutes } = localAt(t.landsAt, zone), row = { at: iata, n: t.n, next: t.next, lands: minutes, stays: Math.round((t.leavesAt - t.landsAt) / MINUTE), gate: t.gate?.id ?? null }, key = Object.values(row).join(); if (!rows.has(key)) rows.set(key, { ...row, days: [] }); const { days } = rows.get(key); if (!days.includes(weekday(day))) days.push(weekday(day)); }
  return [...rows.values()];
}
// The stops other players have told of at one airport between two moments, in the shape gatePlan gives. Kept until their cards change.
const toldBy = new WeakMap();
function toldAt(world, save, iata, start, end) {
  if (!inShared(save)) return []; const { living } = save, { zone } = airportOf(world, iata); if (!toldBy.has(living)) toldBy.set(living, new Map()); const kept = toldBy.get(living), key = `${iata} ${start} ${end}`; if (kept.has(key)) return kept.get(key);
  const gates = new Map(gatesAt(world, iata).map((g) => [g.id, g])), out = [], from = localAt(start, zone).day - WEEK.length, until = localAt(end, zone).day, isAbroad = (a) => airportOf(world, a).country !== airportOf(world, iata).country;
  for (const [airline, { turns = [], face }] of [...Object.entries(living.airlines), ...Object.entries(living.kin ?? {})]) for (const t of turns) if (t.at === iata) for (let day = from; day <= until; day++) {
    if (!t.days.includes(weekday(day))) continue; const landsAt = momentOf(day, t.lands, zone), times = gateTimes(world, { landsAt, leavesAt: landsAt + t.stays * MINUTE }); if (!times.some(([a, b]) => b > start && a < end)) continue;
    out.push({ airline, n: t.n, next: t.next, number: `${face.iata}${t.n}`, onward: `${face.iata}${t.next}`, from: t.from, to: t.to, size: sizeFor(world, world.aircraftTypes.types.find((x) => x.id === t.type).wingspanM), abroad: isAbroad(t.from) || isAbroad(t.to), times, gate: gates.get(t.gate) ?? null });
  }
  kept.set(key, out); return out;
}
export const pickKey = (iata, n) => `${iata} ${n}`;
// The gates one stop could use, whatever else is there at the time: your own and the shared ones.
export function gatesFor(world, save, iata, turn) { return [...gatesToUse(world, save, iata), ...gatesAt(world, iata).filter((g) => !holderOf(world, iata, g, save))].filter((g) => serves(g, turn.abroad) && fits(world, g, turn.size)); }

// Everyone's stops on one day: yours, then every other airline's. Theirs aren't published by gate, so each one gets a gate its airline rents, or a shared one that is free. When those are full it is let onto one nobody rents yet, then onto another airline's.
// others are the saves of the player's other airlines, with idOf as airline. They keep the gates of their own plan, unless this airline is there.
export function everyoneAt(world, save, iata, day, now, others = []) {
  const { zone, country } = airportOf(world, iata), start = momentOf(day, 0, zone), end = momentOf(day + 1, 0, zone), week = WEEK.length * DAY, monday = refMonday(now), base = momentOf(monday, 0, zone), shift = Math.round((start - base) / week) * week, { readyMinutes, stayMinutes, aroundMinutes, spareMinutes } = world.gates;
  const planOf = (s, airline) => gatePlan(world, s, iata, monday * DAY).flatMap((t) => [-week, 0, week].map((w) => ({ ...t, airline, number: `${s.airline.iata}${t.n}`, onward: `${s.airline.iata}${t.next}`, times: t.times.map((p) => p.map((ms) => ms + w + shift)) }))).filter((t) => t.times.some(([a, b]) => b > start && a < end)), ours = planOf(save, null).filter((t) => t.gate), sisters = others.flatMap((s) => planOf(s, idOf(s)));
  // Real players say which gates they use, and nobody is moved.
  const told = toldAt(world, save, iata, start, end).filter((t) => save.living.airlines[t.airline]), said = new Set(Object.entries(save.living?.airlines ?? {}).flatMap(([id, x]) => (x.turns ? [id] : [])));
  const all = timetableAt(world, save, iata, day).filter((f) => f.airline && !said.has(f.airline) && !f.freight), full = 24 * 60, wing = (type) => sizeFor(world, world.aircraftTypes.types.find((x) => x.id === type).wingspanM), abroad = (f) => airportOf(world, f.from).country !== airportOf(world, f.to).country, busy = new Map(), gates = allGatesAt(world, iata), who = new Map(gates.map((g) => [g.id, holderOf(world, iata, g, save)])), used = new Set((save.gates?.list ?? []).filter((x) => x.at === iata).map((x) => x.gate));
  const lands = all.filter((f) => f.to === iata && f.days.includes(weekday(day - Math.floor(f.lands / full)))).map((f) => ({ ...f, at: ((f.lands % full) + full) % full })).sort((a, b) => a.at - b.at), leaves = all.filter((f) => f.from === iata && f.days.includes(weekday(day))).map((f) => ({ ...f, at: f.leaves })), gone = new Set(), stops = [];
  for (const x of lands) { const y = leaves.find((f) => !gone.has(f) && f.airline === x.airline && f.type === x.type && f.at >= x.at + readyMinutes); if (y) gone.add(y); stops.push({ x, y }); } for (const y of leaves) if (!gone.has(y)) stops.push({ y });
  const keep = (t) => busy.set(t.gate.id, [...(busy.get(t.gate.id) ?? []), ...t.times]);
  const theirs = stops.map(({ x, y }) => { const at = (m) => start + m * MINUTE, times = x && y && y.at - x.at <= stayMinutes ? [[at(x.at), at(y.at)]] : [...(x ? [[at(x.at), at(x.at + aroundMinutes)]] : []), ...(y ? [[at(Math.max(0, y.at - aroundMinutes)), at(y.at)]] : [])], f = x ?? y; return { airline: f.airline, number: x?.number, onward: y?.number, from: x?.from, to: y?.to, size: wing(f.type), abroad: [x, y].some((z) => z && abroad(z)), times }; }).sort((a, b) => a.times[0][0] - b.times[0][0]);
  const free = (g, times) => (busy.get(g.id) ?? []).every(([a, b]) => times.every(([c, d]) => d + spareMinutes * MINUTE <= a || c >= b + spareMinutes * MINUTE));
  const give = (t) => { const good = gates.filter((g) => serves(g, t.abroad) && fits(world, g, t.size) && !used.has(g.id)), at = Math.floor(chance(`turn:${iata}:${t.number ?? t.onward}`, world.chance) * good.length), list = [...good.slice(at), ...good.slice(0, at)], sorted = [...list.filter((g) => who.get(g.id) === t.airline), ...list.filter((g) => !who.get(g.id)), ...list.filter((g) => who.get(g.id) === 'offered'), ...list.filter((g) => !g.held && who.get(g.id) && !['offered', t.airline].includes(who.get(g.id)))], [[a, b]] = t.times, around = aroundMinutes * MINUTE;
    t.gate = sorted.find((g) => free(g, t.times)) ?? null;
    // No gate for the whole stay: it is towed away in between, like a long one.
    if (!t.gate && t.times.length === 1 && b - a > 2 * around) { const parts = [[a, a + around], [b - around, b]]; t.gate = sorted.find((g) => free(g, parts)) ?? null; if (t.gate) t.times = parts; }
    if (t.gate) keep(t); };
  // First as if you weren't there, then only the ones you are in the way of move. So changing your week never shuffles everyone else.
  theirs.forEach(give); const spare = spareMinutes * MINUTE, first = [...ours], moved = [], inWay = (t) => first.some((o) => o.gate?.id === t.gate.id && t.times.some(([a, b]) => o.times.some(([c, d]) => a < d + spare && c < b + spare))); first.push(...told.filter((t) => t.gate)); for (const t of sisters) (!inShared(save) && (!t.gate || inWay(t)) ? moved : first).push(t);
  // The player's other airlines choose before the computer's, which then make room.
  busy.clear(); first.filter((t) => t.gate).forEach(keep); moved.forEach(give); first.push(...moved.filter((t) => t.gate)); const over = theirs.filter((t) => t.gate && inWay(t)); for (const t of theirs) if (t.gate && !over.includes(t)) keep(t); over.forEach(give);
  return { stops: [...ours, ...sisters, ...told, ...theirs], start, end, free: (minutes, stay, size, away) => { const a = start + minutes * MINUTE, times = [[a, a + stay * MINUTE]]; return gates.filter((g) => !g.held && serves(g, away) && fits(world, g, size) && free(g, times)).map((g) => ({ ...g, who: used.has(g.id) ? 'you' : who.get(g.id) })); } };
}
// Which gate each flight on an airport's board uses, as the station's Gates tab has it: (flight, arriving) => the gate, or null. Each day is worked out once.
export function boardGates(world, save, iata, now, others = []) {
  const { zone } = airportOf(world, iata), days = new Map(), stopsOn = (day) => { if (!days.has(day)) { const by = new Map(), put = (key, t) => by.set(key, [...(by.get(key) ?? []), t]); for (const t of everyoneAt(world, save, iata, day, now, others).stops) { if (t.number) put(`in ${t.number}`, t); if (t.onward) put(`out ${t.onward}`, t); } days.set(day, by); } return days.get(day); };
  return (f, arriving) => { const off = (t) => Math.abs((arriving ? t.times[0][0] : t.times.at(-1)[1]) - f.at), found = (stopsOn(localAt(f.at, zone).day).get(`${arriving ? 'in' : 'out'} ${f.number}`) ?? []).filter((t) => t.airline === (f.airline ?? null)); return found.sort((a, b) => off(a) - off(b))[0]?.gate ?? null; };
}
// How much of an airport's domestic flying uses your own gates, from 0 to 1, by seats.
export function ownShare(world, save, iata, now) {
  if (!gatesToUse(world, save, iata).length) return 0; const home = gatePlan(world, save, iata, refMonday(now) * DAY).filter((t) => !t.abroad); const seats = (list) => add(list, (t) => t.seats); return home.length ? seats(home.filter((t) => t.own)) / seats(home) : 0;
}
// What one of the player's own gates does in a normal week: stops, hours in use, hours free a day.
export function gateUse(world, plan, id) {
  const turns = plan.filter((t) => t.gate?.id === id), hours = add(turns, (t) => add(t.times, ([a, b]) => b - a)) / HOUR; return { turns: turns.length, hours, freeHoursADay: Math.max(0, Math.round(world.gates.othersUse.hoursADay - hours / WEEK.length)) };
}
// How much of its day one of your gates is in use, by you or by an airline you share it with, from 0 to 1.
export function useOf(world, save, plan, x) { const lent = add(dealsAt(save, x.at).filter((d) => d.lent && d.gate === x.gate), hoursAWeek); return Math.min(1, (gateUse(world, plan, x.gate).hours + lent) / (world.gates.othersUse.hoursADay * WEEK.length)); }
// How many stops a week pay for a gate, for an aircraft with this many people on board each way.
export const turnsToPay = (world, gate, people) => (people > 0 ? Math.ceil(rentOf(world, gate) / (world.gates.worth * people * 2)) : null);

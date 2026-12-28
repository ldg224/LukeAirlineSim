// The other airlines' own aircraft: every one by registration, the cabin it has, and where it is at any moment. Nothing is kept in the save: it follows from the airline's flights that week.
import { DAY, HOUR, MINUTE, WEEK, localAt, mondayOf, offsetAt, weekday } from './clock.js';
import { airlineOf, airlinesIn, fleetOf, flightsOn, networkOf, seatsIn, typeOf } from './airlines.js';
import { howItGoes } from './boards.js';
import { layoutCalled, deckOf, fillFloor, find, joined, planCabin, rowsThatFit, spacesFor } from './cabin.js';
import { chance } from './chance.js';
import { airportOf } from './demand.js';
import { planesAt } from './living-views.js';

// The same design with room for more rows in one cabin: legroom beyond the usual goes first, then the toilets and food spaces are swapped for shorter ones, whichever makes the most room, until the rows wanted fit.
function withRoom(design, last, wanted, body, cat) {
  const rows = (d) => rowsThatFit(d, last, body, cat), shorter = (list, id, craft) => { const now = find(list, id).lengthM; return spacesFor(list, craft).filter((x) => x.lengthM < now && x.toilets > 0).sort((a, b) => b.lengthM - a.lengthM)[0]; }; let best = design, most = rows(design); if (most >= wanted) return design;
  const usual = { ...design, cabins: design.cabins.map((c, i) => (i === last ? c : { ...c, pitchM: Math.min(c.pitchM, Math.max(find(cat.seats, c.seat).minPitchM, find(cat.seats, c.seat).standardPitchM)) })) }; if (rows(usual) > most) { best = usual; most = rows(usual); }
  for (let more = true; more && most < wanted;) {
    more = false; const rear = shorter(cat.rear, best.rear, body), tries = [...best.cabins.flatMap((c, i) => { const x = c.before && shorter(cat.between, c.before, deckOf(body, c.deck ?? 0)); return x ? [{ ...best, cabins: best.cabins.with(i, { ...c, before: x.id }) }] : []; }), ...(rear ? [{ ...best, rear: rear.id }] : [])];
    for (const d of tries) { const n = rows(d); if (n > most) { best = d; most = n; more = true; } }
  }
  return best;
}
// The layout an airline has in one of its aircraft: the ready-made one that suits its kind best, with rows added or taken out until it holds as many seats as the airline sells. Null when nobody has drawn that aircraft's cabin.
export function cabinOf(world, airline, typeId) {
  // A real player's is the one on the first aircraft of that type.
  if (airline.player) { const has = airline.cabins?.[typeId], frame = world.aircraft.find((a) => a.id === typeId), design = has && joined(typeof has === 'string' ? layoutCalled(world.cabin, has) : has); return design && frame ? { design, body: frame, plan: planCabin(design, frame, world.cabin) } : null; }
  const cat = world.cabin, body = world.aircraft.find((a) => a.id === typeId), choices = cat.starts.filter((s) => s.aircraft === typeId && (!s.like || s.like === airline.id)); if (!body || !choices.length) return null;
  const classes = (s) => joined(s).cabins.map((c) => c.class).join(), start = choices.find((s) => s.like) ?? world.airlines.kinds[airline.kind].cabins.map((want) => choices.find((s) => classes(s) === want)).find(Boolean) ?? choices[0];
  let design = joined(start); const sized = planCabin(design, body, cat).cabins.map((c) => c.seats), last = sized.indexOf(Math.max(...sized)); let main = design.cabins[last]; const seat = find(cat.seats, main.seat), seats = seatsIn(world, airline, typeOf(world, typeId)), first = planCabin(design, body, cat), across = first.cabins[last].seats / main.rows, others = first.seats - first.cabins[last].seats;
  // The closest spacing decides how many rows can go in, then they spread out into the room that is left.
  const usual = main.pitchM, wanted = Math.max(1, Math.round((seats - others) / across)); let pitch = Math.max(usual, seat.minPitchM); main.pitchM = pitch; main.rows = wanted;
  while (rowsThatFit(design, last, body, cat) < wanted && pitch - cat.pitchStepM >= seat.minPitchM) main.pitchM = pitch = Number((pitch - cat.pitchStepM).toFixed(2));
  design = withRoom(design, last, wanted, body, cat); main = design.cabins[last] = { ...design.cabins[last] }; main.rows = Math.min(wanted, rowsThatFit(design, last, body, cat));
  while (main.rows === wanted && pitch + cat.pitchStepM <= Math.max(usual, seat.standardPitchM ?? usual)) { main.pitchM = Number((pitch + cat.pitchStepM).toFixed(2)); if (rowsThatFit(design, last, body, cat) < wanted) { main.pitchM = pitch; break; } pitch = main.pitchM; }
  // Room left by the seats it doesn't have becomes toilets, food space and legroom.
  const filled = fillFloor(design, body, cat); return { design: filled, body, plan: planCabin(filled, body, cat) };
}

// Each airline has its own run of letters among those that share its country's prefix, so no two aircraft match. Letters the player has are passed over.
function lettersFor(world, save, airline) {
  const { alphabet, letters, prefixes } = world.registrations, prefix = prefixes[airportOf(world, airline.home).country], same = airlinesIn(world).filter((x) => prefixes[airportOf(world, x.home).country] === prefix), all = alphabet.length ** letters, room = Math.floor(all / same.length), taken = new Set(save.fleet.map((a) => a.registration));
  const name = (n) => { const { scatter, start } = world.airlines.rules.planes; let left = (n * scatter + start) % all, text = ''; for (let i = 0; i < letters; i++) { text = alphabet[left % alphabet.length] + text; left = Math.floor(left / alphabet.length); } return prefix + text; }, from = same.indexOf(airline) * room;
  return (type, i) => { const n = from + airline.types.indexOf(type) + airline.types.length * i, first = name(n); return taken.has(first) ? name(from + room - 1 - n + from) : first; };
}

// { registration, type, builtAt, hours, at, flight, next }. flight is the one it is on now, and next is the one after, each { number, from, to, leavesAt, landsAt }.
export function planesOf(world, save, id, now) {
  if (save.living) return planesAt(world, save, id, now);
  const airline = airlineOf(world, id), { planes: rules, aircraftWeek } = world.airlines.rules, today = localAt(now, airportOf(world, airline.home).zone).day, monday = mondayOf(today), letters = lettersFor(world, save, airline);
  const list = fleetOf(world, save, id, today).flatMap(({ type, aircraft }) => Array.from({ length: aircraft }, (_, i) => {
    const t = typeOf(world, type), registration = letters(type, i), founded = new Date(save.foundedAt).getUTCFullYear(), last = Math.min(founded, t.noLongerMade ?? founded), year = Math.max(t.inService, last - Math.floor(rules.oldestYears * chance(`built:${registration}`, world.chance))), builtAt = Math.min(Date.UTC(year, 0, 1) + rules.builtWithinDays * DAY * chance(`month:${registration}`, world.chance), save.foundedAt);
    return { registration, type, builtAt, hours: Math.round(((now - builtAt) / (WEEK.length * DAY)) * aircraftWeek[t.body].hours), at: null, readyAt: 0, flight: null, next: null };
  }));
  const offsets = new Map(), offset = (iata) => { if (!offsets.has(iata)) offsets.set(iata, offsetAt(now, airportOf(world, iata).zone)); return offsets.get(iata); }, flights = [];
  for (const { route } of networkOf(world, save, id, today)) for (const f of flightsOn(world, save, route, today)) if (f.airline === id) for (let day = monday; day <= today + 1; day++) {
    if (!f.days.includes(weekday(day))) continue; const late = howItGoes(world, save, f, day); if (late === null) continue;
    const leavesAt = day * DAY + (f.leaves + late) * MINUTE - offset(f.from); flights.push({ number: f.number, from: f.from, to: f.to, type: f.type, leavesAt, landsAt: leavesAt + f.minutes * MINUTE });
  }
  // The week is flown in order: whichever aircraft is there and has been ready longest goes next.
  for (const f of flights.sort((a, b) => a.leavesAt - b.leavesAt || (a.number < b.number ? -1 : 1))) {
    const able = planes(list, f), plane = able.reduce((best, p) => (rank(p, f) < rank(best, f) || (rank(p, f) === rank(best, f) && p.readyAt < best.readyAt) ? p : best));
    if (f.leavesAt > now) { plane.next ??= f; plane.readyAt = f.landsAt; plane.stop ??= plane.at ?? f.from; plane.at = f.to; continue; }
    Object.assign(plane, { at: f.to, flight: f.landsAt > now ? f : null, readyAt: f.landsAt + aircraftWeek[typeOf(world, f.type).body].turnHours * HOUR });
  }
  return list.map(({ readyAt: _, stop, ...p }) => ({ ...p, at: stop ?? p.at ?? airline.home }));
}
const planes = (list, f) => list.filter((p) => p.type === f.type);
const rank = (p, f) => (p.readyAt > f.leavesAt ? CHOICE.busy : p.at === f.from ? CHOICE.here : p.at === null ? CHOICE.unplaced : CHOICE.elsewhere);
const CHOICE = Object.fromEntries(['here', 'unplaced', 'elsewhere', 'busy'].map((name, i) => [name, i]));

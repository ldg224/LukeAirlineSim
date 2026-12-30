// Every airline side by side for one week, the player's too, and the whole region added up.
import { DAY, WEEK, localAt, mondayOf } from './clock.js';
import { keyOf, normalWeek, soldForUs, weeksOf } from './contract-flights.js';
import { hiredWeek } from './living-skies.js';
import { airlinesIn, changesIn, fleetOf, networkOf } from './airlines.js';
import { airlinesNow, isLiving } from './living.js';
import { placesNow } from './race.js';
import { wantedAWeek } from './cargo.js';
import { flownRoutes } from './routes.js';
import { ratingOf } from './ratings.js';
import { homeZone, planFor } from './live.js';
import { idOf } from './systems/sisters.js';

const add = (list, value) => list.reduce((n, x) => n + value(x), 0);
// flights, seats and passengers are a week, both ways together. After The Great Reset nobody's passengers are known until the first Monday, and then they are null. The player's passengers are the ones who really flew in the last seven days, and null before the first flight has landed.
export function airlineWeek(world, save, id, day) {
  // A real player's card says how its week went, in the same way as the player's own.
  const airline = airlinesIn(world).find((x) => x.id === id), said = save.living?.airlines[id]?.week; if (said) return { airline, own: false, yours: false, ...said };
  const routes = networkOf(world, save, id, day), seats = 2 * add(routes, (r) => r.flights * r.seats), passengers = isLiving(save) && !save.living.table.length ? null : 2 * add(routes, (r) => r.passengers);
  return { airline, own: false, yours: false, aircraft: add(fleetOf(world, save, id, day), (f) => f.aircraft), routes: routes.length, flights: 2 * add(routes, (r) => r.flights), seats, passengers, filled: seats && passengers !== null ? passengers / seats : null, liked: airline.quality, onTime: airline.onTimePercent / 100 };
}
export function playerWeek(world, save, now) {
  const rating = save.ratings && ratingOf(world, save), landed = save.flights.filter((f) => f.landsAt <= now && f.landsAt > now - WEEK.length * DAY && f.seats), planes = new Map(save.fleet.map((a) => [a.id, a])), seats = add(landed, (f) => f.seats), passengers = add(landed, (f) => f.sold);
  // Seats it sold on flights others made for it in the same days are its own too.
  const { day } = localAt(now, homeZone(world, save)), more = soldForUs(save, day - WEEK.length, day), week = save.living?.me ? hiredWeek(world, save, mondayOf(day)) : [], away = normalWeek(world, save, weeksOf(save), { on: day }), all = seats + more.seats;
  const planned = save.timetables.filter((t) => planes.has(t.aircraft)).flatMap((t) => t.legs.map((x) => x.days.filter((d) => !away.has(keyOf(t.aircraft, x.n, d))).length * planFor(world, planes.get(t.aircraft), save).craft.seats));
  return { airline: save.airline, own: true, yours: true, aircraft: save.fleet.length, routes: flownRoutes(save).length, flights: add(save.timetables, (t) => add(t.legs, (x) => x.days.length)) + add(week, (x) => x.flights), seats: add(planned, (x) => x) + add(week, (x) => x.seats), passengers: landed.length || more.flights ? passengers + more.people : null, filled: all ? (passengers + more.people) / all : null,
    liked: rating ? (rating.whole / world.ratings.marks) * 100 : null, onTime: landed.length ? landed.filter((f) => f.lateMinutes < world.flying.lateAfterMinutes).length / landed.length : null };
}
// own is the airline being played, and yours is any the player has. others are the saves of the ones not open, each with sister as its id.
export const everyAirline = (world, save, now, others = []) => { const { day } = localAt(now, homeZone(world, save)); return [playerWeek(world, save, now), ...others.map((s) => ({ ...playerWeek(world, s, now), own: false, sister: idOf(s) })), ...airlinesNow(world, save).map((id) => airlineWeek(world, save, id, day))]; };

// What airlines are ranked by. known marks what the save can still tell about the player's own week before.
export const MEASURES = [{ id: 'liked' }, { id: 'aircraft' }, { id: 'passengers', known: true }, { id: 'flights' }, { id: 'filled', known: true }, { id: 'onTime', known: true }];
// Every airline in order, with places moved since the week before: 2 is up two, null can't be told, 'new' wasn't in the list.
export function rankingOf(world, save, now, id, others = []) {
  const { known } = MEASURES.find((m) => m.id === id), order = (list) => list.filter((x) => x[id] !== null).sort((a, b) => b[id] - a[id] || (a.airline.name < b.airline.name ? -1 : 1));
  // After The Great Reset the aircraft are ranked as in The Race on the Dashboard.
  if (id === 'aircraft' && isLiving(save) && save.living.table.length) { const all = everyAirline(world, save, now); return placesNow(world, save).flatMap((x) => { const who = all.find((y) => (x.own ? y.own : y.airline.id === x.airline && !y.yours)); return who ? [{ ...who, place: x.place, value: x.aircraft, moved: x.moved }] : []; }); }
  const today = everyAirline(world, save, now, others), before = everyAirline(world, save, now - WEEK.length * DAY, others).map((x, i) => (x.yours && !known ? today[i] : x));
  const key = (x) => (x.own ? '' : x.sister ?? x.airline.id), was = new Map(order(before).map((x, i) => [key(x), i]));
  return order(today).map((x, i) => ({ ...x, place: i + 1, value: x[id], moved: isLiving(save) || (x.yours && !known) ? null : was.has(key(x)) ? was.get(key(x)) - i : 'new' }));
}
// Kilograms of freight a week people want to send on some routes, both ways.
export const freightWanted = (world, routes, save) => add([...routes], (id) => { const [a, b] = id.split('-'); return wantedAWeek(world, a, b, save).kg + wantedAWeek(world, b, a, save).kg; });
export const newRoutes = (world, save, now) => new Set(changesIn(world, save, localAt(now, homeZone(world, save)).day).opened.map((x) => x.route)).size;

// The other airlines. What this can plug into is listed at the top of sim/systems.js. Who flies what is worked out in sim/airlines.js, so the save keeps nothing about them.
import { airportOf, marketFor, routeId } from '../demand.js';
import { airlineOf, airlinesIn, airlinesOn, changesIn, weekOf } from '../airlines.js';
import { WEEK, localAt, weekday } from '../clock.js';

const add = (list, value) => list.reduce((total, x) => total + value(x), 0);
const today = (world, save, at) => localAt(at, airportOf(world, save.airline.home).zone).day;

// A sale makes the other airlines cheaper than people are used to. It is measured against a usual week, which has some sales in it too, so over time it takes nothing away.
function salePull(world, save, from, to, day) {
  const { chance, percentOff, feltTimes } = world.airlines.rules.sales, usual = (percentOff.from + percentOff.until) / 2, { sales } = weekOf(world, save, day);
  return feltTimes * add(airlinesOn(world, save, routeId(from, to), day), (x) => x.share * (sales.get(x.airline) - chance[airlineOf(world, x.airline).kind] * usual)) / 100;
}

const places = (world, id) => id.split('-').map((x) => airportOf(world, x).city).join(' to ');
export const rivals = {
  data: ['airlines', 'aircraft-types'],
  sway(world, save, { from, to, day, at }) {
    const pull = salePull(world, save, from, to, day);
    if (!pull) return null;
    const ends = [from, to].map((x) => airportOf(world, x)); return { pay: -pull * marketFor(world, ...ends).fare(ends[0], at) };
  },
  // A new week for them starts on Monday. The player hears about it when it touches one of the player's routes.
  daily(world, save, at, out) {
    const day = today(world, save, at); if (weekday(day) !== WEEK[0] || !save.routes.length) return;
    const mine = new Set(save.routes.map((r) => r.id)), { opened, closed, sales } = changesIn(world, save, day), before = weekOf(world, save, day - WEEK.length).sales, touched = new Set();
    for (const x of opened) if (mine.has(x.route)) { out.tell('joined', { airline: x.airline, route: x.route, flights: x.flights }); touched.add(x.route); }
    for (const x of closed) if (mine.has(x.route)) { out.tell('left', { airline: x.airline, route: x.route }); touched.add(x.route); }
    const beside = (id) => save.routes.filter((r) => airlinesOn(world, save, r.id, day).some((x) => x.airline === id)).map((r) => r.id);
    for (const { airline, percentOff } of sales) { const routes = beside(airline); if (routes.length) out.tell('sale', { airline, percentOff, routes }); }
    for (const { id } of airlinesIn(world)) if (weekOf(world, save, day).sales.get(id) !== before.get(id)) for (const r of beside(id)) touched.add(r);
    if (touched.size) out.resell(...touched);
  },
  tells: {
    joined: (world, save, note) => ({ title: `${airlineOf(world, note.airline).name} Joined Your Route`, text: `It now flies ${places(world, note.route)}, ${note.flights} ${note.flights === 1 ? 'time' : 'times'} a week each way.`, page: 'airlines' }),
    left: (world, save, note) => ({ title: `${airlineOf(world, note.airline).name} Left Your Route`, text: `It has stopped flying ${places(world, note.route)}.`, page: 'airlines' }),
    sale: (world, save, note) => ({ title: `${airlineOf(world, note.airline).name} Is Having a Sale`, text: `Its fares are ${note.percentOff}% lower until Sunday, and it flies ${note.routes.map((r) => places(world, r)).join(', ')}. Some of your passengers may go with it.`, page: 'airlines' }),
  },
};

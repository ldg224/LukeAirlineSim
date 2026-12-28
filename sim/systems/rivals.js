// The other airlines. What this can plug into is listed at the top of sim/systems.js. Who flies what is worked out in sim/airlines.js, so the save keeps nothing about them.
import { airportOf, marketFor, routeId } from '../demand.js';
import { airlineOf, airlinesIn, airlinesOn, changesIn, saleOf, salePull, weekNumber } from '../airlines.js';
import { WEEK, localAt, weekday } from '../clock.js';
import { inShared } from '../living-skies.js';

const today = (world, save, at) => localAt(at, airportOf(world, save.airline.home).zone).day;

const places = (world, id) => id.split('-').map((x) => airportOf(world, x).city).join(' to ');
export const rivals = {
  data: ['airlines', 'aircraft-types'],
  sway(world, save, { from, to, day, at }) {
    const pull = salePull(world, save, routeId(from, to), day);
    if (!pull) return null;
    const ends = [from, to].map((x) => airportOf(world, x)); return { pay: -pull * marketFor(world, ...ends).fare(ends[0], at) };
  },
  // A new week for them starts on Monday. The player hears about it when it touches one of the player's routes.
  daily(world, save, at, out) {
    const day = today(world, save, at); if (weekday(day) !== WEEK[0] || !save.routes.length || inShared(save)) return;
    // After The Great Reset they change their minds on any day (sim/living.js, which puts the player's seats back on sale), and the player hears on Monday who came and went for good that week.
    if (save.living) {
      const mine = new Set(save.routes.map((r) => r.id)), { opened, closed } = changesIn(world, save, day - 1), once = (list, stays) => [...new Map(list.filter((x) => mine.has(x.route) && Boolean(x.flights) === stays).map((x) => [`${x.airline} ${x.route}`, x])).values()];
      for (const { airline, route, flights } of once(opened, true)) out.tell('joined', { airline, route, flights: Math.round(flights) }); for (const { airline, route } of once(closed, false)) out.tell('left', { airline, route }); return;
    }
    // Only the player's routes are looked at, so a big airline's weeks go by as quickly as a small one's.
    const last = day - WEEK.length, week = weekNumber(day), touched = new Set(), on = (when) => save.routes.map((r) => ({ id: r.id, there: airlinesOn(world, save, r.id, when) })), now = on(day), before = on(last);
    const only = (some, others) => airlinesIn(world).flatMap(({ id }) => some.flatMap(({ there }, i) => there.filter((x) => x.airline === id && !others[i].there.some((y) => y.airline === id))));
    for (const x of only(now, before)) { out.tell('joined', { airline: x.airline, route: x.route, flights: x.flights }); touched.add(x.route); }
    for (const x of only(before, now)) { out.tell('left', { airline: x.airline, route: x.route }); touched.add(x.route); }
    for (const { id } of airlinesIn(world)) {
      const routes = now.filter(({ there }) => there.some((x) => x.airline === id)).map((r) => r.id); if (!routes.length) continue;
      const percentOff = saleOf(world, save, id, week);
      if (percentOff) out.tell('sale', { airline: id, percentOff, routes });
      if (percentOff !== saleOf(world, save, id, week - 1)) for (const r of routes) touched.add(r);
    }
    if (touched.size) out.resell(...touched);
  },
  tells: {
    joined: (world, save, note) => ({ title: `${airlineOf(world, note.airline).name} Joined Your Route`, text: `It now flies ${places(world, note.route)}, ${note.flights} ${note.flights === 1 ? 'time' : 'times'} a week each way.`, page: `airlines/${note.airline}` }),
    left: (world, save, note) => ({ title: `${airlineOf(world, note.airline).name} Left Your Route`, text: `It has stopped flying ${places(world, note.route)}.`, page: `airlines/${note.airline}` }),
    sale: (world, save, note) => ({ title: `${airlineOf(world, note.airline).name} Is Having a Sale`, text: `Its fares are ${note.percentOff}% lower until Sunday, and it flies ${note.routes.map((r) => places(world, r)).join(', ')}. Some of your passengers may go with it.`, page: `airlines/${note.airline}` }),
  },
};

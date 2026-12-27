// How many people still want to fly a route after the airline's own flights, each way and each cabin, in a normal week.
// It is worked out by the same rules as the forecast (sim/routes.js), so it moves with the fare, the flight times, the seats and the other airlines.
// people: who would travel in a week, counting what this airline's fares and flights do to that. yours: those it would carry. left: everyone else.
import { WEEK, momentOf } from './clock.js';
import { airportOf, routeId, likelySold, rivalFlights } from './demand.js';
import { wantedShares } from './seating.js';
import { refMonday } from './timetable.js';
import { marketAt, marketToday, homeZone } from './live.js';
import { layOut, oneDay } from './routes.js';

const add = (list, value) => list.reduce((sum, x) => sum + value(x), 0);

// plan is the airline's weeks with a flight still being chosen swapped in: { timetables, fares }, both as forecast() in sim/routes.js has them.
// fares may also be just the two fares by airport code. Without a plan, the running weeks and the route's own fares count.
export function demandLeft(world, save, id, now, plan = {}) {
  const next = plan.timetables ? { ...save, timetables: plan.timetables } : save;
  const weeks = next.timetables.map((t) => ({ plane: save.fleet.find((a) => a.id === t.aircraft), legs: t.legs }));
  const known = next.routes.find((r) => r.id === id), ends = plan.fares?.[id]?.ends ?? known?.ends ?? id.split('-');
  const byCode = plan.fares && ends.every((c) => Number.isFinite(plan.fares[c])) ? { ...known, id, ends, fares: ends.map((c) => plan.fares[c]) } : null;
  const route = plan.fares?.[id] ?? byCode ?? known, all = layOut(world, next, weeks, now);
  const monday = refMonday(now), start = momentOf(monday, 0, homeZone(world, save));
  const ways = [ends, [ends[1], ends[0]]].map(([from, to]) => {
    const wanted = wantedShares(world, from, to), cabins = wanted.map((c) => ({ id: c.id, people: 0, yours: 0 }));
    WEEK.forEach((day, i) => {
      const flown = route ? oneDay(world, next, all, route, [from, to], i, now, false) : null, share = flown?.share;
      // A day with no flight of ours has the route's usual people for that weekday.
      const market = flown?.market ?? marketAt(world, next, from, to, start, monday, true), people = share?.all ?? (market.peopleAWeek / 2 / WEEK.length) * world.demand.weekdayTimes[day];
      wanted.forEach((c, k) => { cabins[k].people += people * c.share; });
      flown?.list.forEach((_, f) => { for (const seats of flown.rows[f]) cabins.find((c) => c.id === seats.id).yours += likelySold(world, seats.seats, share.by[f][seats.id]); });
    });
    for (const c of cabins) c.left = Math.max(0, c.people - c.yours);
    return { from, to, cabins, people: add(cabins, (c) => c.people), yours: add(cabins, (c) => c.yours), left: add(cabins, (c) => c.left) };
  });
  const market = marketToday(world, save, ...ends);
  return { km: market.km, rivals: rivalFlights(market), ways };
}

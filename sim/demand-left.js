// How many people still want to fly a route after the airline's own flights, each way and each cabin, in a normal week.
// It is worked out by the same rules as the forecast (sim/routes.js), so it moves with the fare, the flight times, the seats and the other airlines.
// left: the people one more flight a day of ours, at an ordinary time and with a seat for everyone, would newly carry. It runs out as our flights win less and less.
// first: what left was before we flew here at all, at the same fare: the bar is measured against it.
// yours: those our flights carry. people: everyone who would travel in a week, most of whom fly with others or not at all.
import { WEEK, momentOf } from './clock.js';
import { airportOf, routeId, shareOut, leavingAppeal, landingAppeal, likelySold, rivalFlights } from './demand.js';
import { wantedShares } from './seating.js';
import { refMonday } from './timetable.js';
import { marketAt, marketToday, homeZone, fareOn } from './live.js';
import { layOut, oneDay } from './routes.js';

const add = (list, value) => list.reduce((sum, x) => sum + value(x), 0);
// Any seats at all, so that the flight being imagined turns nobody away.
const ROOM = Number.MAX_SAFE_INTEGER;

// One more flight beside the day's own: same fare, service and speed as theirs, at a time that is neither good nor bad.
function another(world, market, mine, fare, wanted) {
  const typical = (key, otherwise) => (mine.length ? add(mine, (f) => f[key] ?? 0) / mine.length : otherwise);
  // What the clock times would add or take away is divided out again, so it doesn't matter which are given.
  const times = world.demand.rivals.usualTimes / (leavingAppeal(world, 0) * landingAppeal(world, 0));
  return { times, leaves: 0, lands: 0, fare: typical('fare', fare), pay: typical('pay', 0), hours: typical('hours', market.rivalHours), seats: ROOM, cabins: wanted.map((c) => ({ id: c.id, share: c.share, seats: ROOM })) };
}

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
    const wanted = wantedShares(world, from, to), cabins = wanted.map((c) => ({ id: c.id, people: 0, yours: 0, left: 0, first: 0 }));
    WEEK.forEach((day, i) => {
      const flown = route ? oneDay(world, next, all, route, [from, to], i, now, false) : null, share = flown?.share;
      // A day with no flight of ours has the route's usual people for that weekday.
      const market = flown?.market ?? marketAt(world, next, from, to, start, monday, true), people = share?.all ?? (market.peopleAWeek / 2 / WEEK.length) * world.demand.weekdayTimes[day];
      wanted.forEach((c, k) => { cabins[k].people += people * c.share; });
      const usual = flown?.usual ?? market.fare(airportOf(world, from), start), mine = flown?.mine ?? [];
      const extra = another(world, market, mine, route ? fareOn(route, from, day) : usual, wanted), more = shareOut(world, market, usual, day, [...mine, extra]), alone = shareOut(world, market, usual, day, [{ ...extra, hours: market.rivalHours, pay: 0 }]);
      for (const c of cabins) {
        // What the day's flights sell now, and what they and the one more would sell between them.
        const sells = (by, seats) => likelySold(world, seats.seats, by[seats.id]), rows = flown?.rows ?? [];
        const now_ = add(rows.map((r, f) => [r, f]), ([r, f]) => add(r.filter((x) => x.id === c.id), (x) => sells(share.by[f], x)));
        const then = add(rows.map((r, f) => [r, f]), ([r, f]) => add(r.filter((x) => x.id === c.id), (x) => sells(more.by[f], x))) + (more.by[mine.length][c.id] ?? 0);
        c.yours += now_; c.first += alone.by[0][c.id] ?? 0; c.left += Math.max(0, then - now_);
      }
    });
    return { from, to, cabins, people: add(cabins, (c) => c.people), yours: add(cabins, (c) => c.yours), left: add(cabins, (c) => c.left), first: add(cabins, (c) => c.first) };
  });
  const market = marketToday(world, save, ...ends);
  return { km: market.km, rivals: rivalFlights(market), ways };
}

// Fares by cabin and date, and how many people want to fly on each date. What this can plug into is listed at the top of sim/systems.js.
import { marketOf } from '../live.js';
import { airportOf } from '../demand.js';
import { seasonOn } from '../seasons.js';
import { DAY } from '../clock.js';

const real = Number.isFinite, whole = Number.isInteger, percents = (world, x) => Boolean(x) && Object.entries(x).every(([kind, v]) => world.cabin.classes.some((c) => c.id === kind) && real(v) && v > 0);
export const isOnRoute = (date, id) => !date.routes.length || date.routes.includes(id);

export const pricing = {
  data: ['cabin-fares', 'seasons'],
  // cabins and routes hold how many percent of its usual fare a cabin costs, everywhere or on one route. Nothing in them means the usual fare.
  // The last cabin's percent under cabins is for every route that doesn't have a fare of its own (route.own). flights holds the same for single flight numbers: { 103: { economy: 120 } }.
  // dates are special fares: every flight from one day until another costs some percent more or less, on every route or on some.
  fill: (world, save, mine) => ({ cabins: {}, routes: {}, flights: {}, dates: [], nextId: 1, ...mine }),
  usable: (world, mine) => percents(world, mine.cabins) && Boolean(mine.routes) && Object.values(mine.routes).every((x) => percents(world, x)) && (mine.flights === undefined || Object.entries(mine.flights).every(([n, x]) => whole(Number(n)) && percents(world, x))) && whole(mine.nextId) && Array.isArray(mine.dates) && (mine.hold === undefined || Object.hasOwn(world.connections.hold.margin, mine.hold))
    && mine.dates.every((d) => whole(d.id) && whole(d.from) && whole(d.until) && d.until >= d.from && real(d.percent) && d.percent > -100 && Array.isArray(d.routes)),
  // Holidays and seasons. A normal week has none of them.
  market: (world, save, market, { from, to, day, normal }) => (normal ? market : { ...market, peopleAWeek: market.peopleAWeek * seasonOn(world, from, to, day) }),
  // One date's fare. Where two special fares share a date both count, but a fare never leaves what the game allows.
  fare: (world, save, route, from, day, fare) => {
    const dates = (save.pricing?.dates ?? []).filter((d) => day >= d.from && day <= d.until && isOnRoute(d, route.id)); if (!dates.length) return fare;
    const usual = marketOf(world, ...route.ends).fare(airportOf(world, from), day * DAY), { lowestPercent: low, highestPercent: high } = world.fares, times = dates.reduce((x, d) => x * (1 + d.percent / 100), 1);
    return Math.round(Math.max(Math.min(fare, (usual * low) / 100), Math.min(Math.max(fare, (usual * high) / 100), fare * times)));
  },
};

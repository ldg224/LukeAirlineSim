// How many passengers a planned week would take from the player's other airlines, before it is started. An estimate: all this airline knows of another is what it flies in a usual week (summaryOf in sim/systems/sisters.js).
import { momentOf } from './clock.js';
import { airportOf, routeId } from './demand.js';
import { homeZone, marketOf } from './live.js';
import { forecast } from './routes.js';
import { faresFor } from './schedule.js';
import { mineOf, overlapOf, planned, pullOf } from './systems/sisters.js';
import { refMonday } from './timetable.js';

const add = (list, of) => list.reduce((sum, x) => sum + of(x), 0);
// Each of the player's other airlines on a route, with the passengers a week it would lose to this one: [{ sister, people }]. draft is { aircraft, legs, fares }, and week is its forecast on this route, if there already is one.
export function takenFrom(world, save, draft, id, now, week = null) {
  const there = save.sisters.others.filter((s) => s.routes[id]); if (!there.length) return [];
  const next = planned(save, draft), mine = mineOf(world, next)[id]; if (!mine) return []; const { share, market } = week ?? forecast(world, next, draft, id, now); if (!share) return [];
  const [a, b] = id.split('-'), usual = marketOf(world, a, b).fare(airportOf(world, a), momentOf(refMonday(now), 0, homeZone(world, save))), pulls = there.map((s) => pullOf(world, s.routes[id], a, usual)), alike = there.map((s) => overlapOf(world, mine, s.routes[id], a));
  // Everyone's pull in the same measure: this airline's own, and the computer airlines' without the player's others.
  const us = (market.rivalFlightsAWeek * share) / (1 - share), rest = Math.max(0, market.rivalFlightsAWeek - add([...pulls.keys()], (i) => pulls[i] * alike[i]));
  return there.map((sister, i) => {
    const { seats } = sister.routes[id], others = rest + add([...pulls.keys()], (j) => (j === i ? 0 : pulls[j] * overlapOf(world, sister.routes[id], there[j].routes[id], a))), carries = (extra) => Math.min(seats, (market.peopleAWeek * pulls[i]) / (pulls[i] + others + extra));
    return { sister, people: Math.max(0, carries(0) - carries(us * alike[i])) };
  });
}
// The same for every route in a planned week, added up for each airline: [{ sister, people, routes }].
export function takenInWeek(world, save, { aircraft, legs, fares }, now) {
  const draft = { aircraft, legs, fares: faresFor(world, save, { legs, fares }, now) }, ids = [...new Set(draft.legs.filter((x) => x.days.length).map((x) => routeId(x.from, x.to)))], all = ids.flatMap((id) => takenFrom(world, save, draft, id, now).map((x) => ({ ...x, id })));
  return [...new Set(all.map((x) => x.sister))].map((sister) => { const mine = all.filter((x) => x.sister === sister); return { sister, people: add(mine, (x) => x.people), routes: mine.map((x) => x.id) }; });
}

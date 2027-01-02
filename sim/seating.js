// Which cabin people want on a flight, what each cabin costs, and who ends up in it.
import { curve } from './cabin.js';
import { workShare, routeHours, effectOn, usualTimes } from './service.js';

// The airline's own prices: how many percent of its usual fare a cabin costs. A flight's own percent comes first, then its route's, then the airline's. 100 where the player has changed nothing.
// The last cabin's percent is already in the fare a flight starts from, so it is never counted here again. n is the flight number, if it is about one flight.
export const cabinPercent = (save, id, kind, n) => save.pricing?.flights?.[n]?.[kind] ?? save.pricing?.routes[id]?.[kind] ?? save.pricing?.cabins[kind] ?? 100;
export const cabinFare = (world, save, id, kind, fare, n) => Math.round((fare * usualTimes(world, kind, ...id.split('-')) * (kind === world.cabin.classes.at(-1).id ? 100 : cabinPercent(save, id, kind, n))) / 100);

// Of everyone who wants to fly between two airports, the share who would like each cabin at its usual fare, from the front of the aircraft.
// Kept, because the people who change planes ask for the same two airports thousands of times over. It goes by the data alone.
const shares = new WeakMap();
export function wantedShares(world, a, b) {
  if (!shares.has(world)) shares.set(world, new Map()); const known = shares.get(world), key = `${a} ${b}`; if (!known.has(key)) known.set(key, sharesFor(world, a, b)); return known.get(key);
}
function sharesFor(world, a, b) {
  const hours = routeHours(world, a, b), work = workShare(world, a, b); let left = 1;
  const { classes } = world.cabinFares, listed = world.cabin.classes, sized = ({ share, byHours }) => (share.work * work + share.rest * (1 - work)) * curve(byHours, hours);
  return listed.map(({ id }, i) => {
    const counted = listed.filter((c) => classes[c.id].outOf === id).reduce((sum, c) => sum + sized(classes[c.id]), 0), some = i === listed.length - 1 ? left : Math.min(left, Math.max(0, sized(classes[id]) - counted));
    left -= some; return { id, share: some };
  });
}

// The cabins of one flight from the front, each with its seats, its fare and the share of the people choosing this flight who want it.
// feels is the fare as it feels to them, moved to the size of an Economy fare.
// People whose cabin isn't on this aircraft take the next one back. When a cabin costs more than usual for what it gives, some of its people move one back and some stay away.
export function cabinsOn(world, save, craft, id, fare, more = 0, n) {
  const [a, b] = id.split('-'), rules = world.cabinFares, seats = (kind) => craft.cabins.reduce((sum, c) => sum + (c.class === kind ? c.seats : 0), 0);
  const service = effectOn(world, save, craft, a, b), feels = (price, worth) => Math.max(price - worth, price * world.demand.leastFeltShare), usual = feels(fare, service.fare + more), mine = wantedShares(world, a, b).map((c) => ({ ...c, seats: seats(c.id) }));
  let waiting = 0;
  const list = mine.flatMap(({ id: kind, share, seats: room }) => {
    const here = share + waiting; if (!room) { waiting = here; return []; }
    const price = cabinFare(world, save, id, kind, fare, n), times = usualTimes(world, kind, a, b), felt = feels(price, service.cabins.find((c) => c.id === kind).pay + more * times) / times;
    const want = Math.max(0, here * (usual / felt) ** rules.classes[kind].power); waiting = (here - want) * rules.movesShare;
    return [{ id: kind, seats: room, fare: price, share: want, feels: felt }];
  });
  // On an aircraft with only the last cabin there is nothing to choose, so everybody who wants the flight wants that cabin.
  return list.length === 1 && list[0].id === mine.at(-1).id ? [{ ...list[0], share: 1 }] : list;
}

// Puts people who have already booked into the cabins there are now. by is how many had booked each cabin; those it doesn't say, or who no longer fit, go wherever there is room, from the back.
export function seatBooked(cabins, sold, by = {}) {
  const list = cabins.map((c) => ({ ...c, held: Math.min(c.seats, by[c.id] ?? 0) })); let left = sold - list.reduce((sum, c) => sum + c.held, 0);
  for (const c of [...list].reverse()) { const some = Math.min(left, c.seats - c.held); c.held += some; left -= some; }
  return list;
}

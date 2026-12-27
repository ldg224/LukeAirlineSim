// People who change from one of the airline's flights to another. Everything here goes by a list of flights, so a planned week and the flights on sale follow the same rules.
// A flight is { id, from, to, km, abroad, day, leavesAt, landsAt, leaves, lands, fare, pay, times, cabins }, with day as its local date, and leaves and lands as local minutes.
import { HOUR, MINUTE, weekday } from './clock.js';
import { airportOf, headCharges, isAbroad, shareOut } from './demand.js';
import { distanceKm } from './geo.js';
import { limitFor } from './rights.js';

const add = (list, of) => list.reduce((sum, x) => sum + of(x), 0);
// How far a trip may go in all, for how far apart its ends are.
export function longestKm({ connections: { detour: d } }, km) { const part = Math.min(1, Math.max(0, (km - d.shortKm) / (d.longKm - d.shortKm))); return km * (d.shortTimes + (d.longTimes - d.shortTimes) * part); }
// The least time to change, in milliseconds. It takes longer when either flight crosses a border.
export const changeMs = ({ connections: { leastMinutes: m } }, one, two) => (one.abroad || two.abroad ? m.abroad : m.inside) * MINUTE;
// True when some airport has a flight in from one place and a flight out to another.
export function canChange(pairs) { return pairs.some(([a, via]) => pairs.some(([from, b]) => from === via && b !== a)); }

const ends = new WeakMap();
// Whether tickets between two airports may be sold with a change on the way, and the furthest such a trip may go. Between two countries it is as open as the flights themselves, but inside one the airline needs the right to fly there.
function endsOf(world, home, a, b) {
  if (!ends.has(world)) ends.set(world, new Map()); const known = ends.get(world), key = `${home} ${a} ${b}`;
  if (!known.has(key)) { const [x, y] = [a, b].map((c) => airportOf(world, c)); known.set(key, isAbroad(world, x, y) || limitFor(world, home, x, y).allowed ? longestKm(world, distanceKm(x, y, world.astronomy)) : 0); }
  return known.get(key);
}

// Every trip that starts with one of firsts: the quickest from that flight to each airport it can reach. Of two that end on the same flight, only the one that leaves later is kept.
export function tripsFrom(world, home, flights, firsts) {
  const { mostFlights, longestHours } = world.connections, out = new Map(), trips = new Map();
  for (const f of [...flights].sort((a, b) => a.leavesAt - b.leavesAt)) { if (!out.has(f.from)) out.set(f.from, new Map()); const to = out.get(f.from); if (!to.has(f.to)) to.set(f.to, []); to.get(f.to).push(f); }
  const limits = new Map(), onward = new Map();
  // The first flight to each place that someone on this one could change to. Many trips share a flight, so it is only looked up once.
  const nextFrom = (last) => { if (!onward.has(last)) onward.set(last, [...(out.get(last.to) ?? [])].flatMap(([to, list]) => { const f = list.find((x) => x.leavesAt >= last.landsAt + changeMs(world, last, x)); return f ? [[to, f]] : []; })); return onward.get(last); };
  for (const first of firsts) {
    const start = first.from, until = first.leavesAt + longestHours * HOUR, soonest = new Map([[first.to, first.landsAt]]), found = new Map(); let ways = [{ way: [first], km: first.km }];
    if (!limits.has(start)) limits.set(start, new Map()); const farTo = limits.get(start);
    for (let n = 1; n < mostFlights && ways.length; n++) {
      const next = [];
      for (const { way, km } of ways) {
        const last = way.at(-1);
        for (const [to, f] of nextFrom(last)) {
          if (f.landsAt > until || to === start || way.some((x) => x.from === to)) continue;
          const better = !(found.get(to)?.at(-1).landsAt <= f.landsAt), sooner = !(soonest.get(to) <= f.landsAt); if (!better && !sooner) continue;
          if (!farTo.has(to)) farTo.set(to, endsOf(world, home, start, to)); const longer = [...way, f], all = km + f.km;
          if (better && all <= farTo.get(to)) found.set(to, longer);
          if (sooner) { soonest.set(to, f.landsAt); next.push({ way: longer, km: all }); }
        }
      }
      ways = next;
    }
    for (const [to, way] of found) { const key = `${start} ${to} ${way.at(-1).id}`, other = trips.get(key); if (!other || other[0].leavesAt < first.leavesAt) trips.set(key, way); }
  }
  return [...trips.values()];
}

// What a flight is paid of a fare when it is part of a trip. The discount leaves out what airports and governments charge. flight needs { from, abroad, leavesAt }.
export function fareInTrip(world, flight, fare) { const charges = flight.abroad && world.fares.internationalAddsCharges ? headCharges(world, airportOf(world, flight.from), true, flight.leavesAt) : 0; return Math.min(fare, charges) + Math.max(0, fare - charges) * (1 - world.connections.discountPercent / 100); }
// People who change planes only sit in the last cabin of each flight.
const partOf = (world, f) => fareInTrip(world, f, f.cabins.at(-1)?.fare ?? f.fare);

// Who changes on to which flight: { trips, on }. on is { want, each } by flight id, and trips is every trip with how many people take it.
// straight(from, to, first) gives { market, usual, mine } for the trip's two ends that day, with the airline's own flights straight there. room(flight) is how many seats are left once the people who only want that flight have one.
// only is the ids of the flights being asked about, when not every flight is. The others may then be missing from the answer, or have too few people.
export function joinUp(world, home, { flights, firsts, straight, room, only }) {
  const groups = new Map(), on = new Map(), rooms = new Map(), roomOn = (f) => { if (!rooms.has(f.id)) rooms.set(f.id, Math.max(0, room(f))); return rooms.get(f.id); };
  for (const way of tripsFrom(world, home, flights, firsts)) { const key = `${way[0].from} ${way.at(-1).to} ${way[0].day}`; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(way); }
  // The flights asked about share their trips with others, and how full those are counts too. Trips that touch none of them can't change the answer.
  const near = only && new Set([...groups.values()].flat().filter((way) => way.some((f) => only.has(f.id))).flatMap((way) => way.map((f) => f.id)));
  const trips = [];
  for (const ways of groups.values()) {
    if (near && !ways.some((way) => way.some((f) => near.has(f.id)))) continue;
    const [first] = ways[0], to = ways[0].at(-1).to, { market, usual, mine } = straight(first.from, to, first);
    const list = ways.map((way) => ({ way, pays: way.map((f) => partOf(world, f)) })), rows = list.map(({ way, pays }) => ({ leaves: way[0].leaves, lands: way.at(-1).lands, fare: add(pays, (x) => x), pay: add(way, (f) => f.pay), times: (add(way, (f) => f.times) / way.length) * world.connections.changeTimes ** (way.length - 1), seats: Infinity, hours: (way.at(-1).landsAt - way[0].leavesAt) / HOUR, directHours: market.rivalHours }));
    const { want } = shareOut(world, market, usual, weekday(first.day), [...mine, ...rows]); if (!want.length) continue;
    list.forEach((x, i) => { const people = want[mine.length + i] * world.connections.peopleShare; if (people > 0) trips.push({ ...x, want: people }); });
  }
  // A flight without room for everyone takes the same share of each trip, and a trip is as full as its fullest flight allows.
  const asked = new Map(); for (const { way, want } of trips) for (const f of way) asked.set(f.id, (asked.get(f.id) ?? 0) + want);
  for (const t of trips) {
    t.people = t.want * Math.min(1, ...t.way.map((f) => roomOn(f) / asked.get(f.id)));
    t.way.forEach((f, i) => { const x = on.get(f.id) ?? { want: 0, sales: 0 }; on.set(f.id, { want: x.want + t.people, sales: x.sales + t.people * t.pays[i] }); });
  }
  return { trips, on: new Map([...on].filter(([, x]) => x.want > 0).map(([id, x]) => [id, { want: x.want, each: x.sales / x.want }])) };
}

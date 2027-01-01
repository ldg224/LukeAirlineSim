// People who change from one of the airline's flights to another. Everything here goes by a list of flights, so a planned week and the flights on sale follow the same rules.
// A flight is { id, from, to, km, abroad, day, leavesAt, landsAt, leaves, lands, fare, pay, times, cabins }, with day as its local date, and leaves and lands as local minutes.
import { HOUR, MINUTE, weekday } from './clock.js';
import { airportOf, headCharges, isAbroad, shareOut } from './demand.js';
import { distanceKm } from './geo.js';
import { limitFor } from './rights.js';
import { wantedShares } from './seating.js';
import { usualTimes } from './service.js';

const add = (list, of) => list.reduce((sum, x) => sum + of(x), 0);
// How far a trip may go in all, for how far apart its ends are.
export function longestKm({ connections: { detour: d } }, km) { const part = Math.min(1, Math.max(0, (km - d.shortKm) / (d.longKm - d.shortKm))); return km * (d.shortTimes + (d.longTimes - d.shortTimes) * part); }
// The least time to change, in milliseconds. It takes longer when either flight crosses a border.
export const changeMs = ({ connections: { leastMinutes: m } }, one, two) => (one.abroad || two.abroad ? m.abroad : m.inside) * MINUTE;
// True when some airport has a flight in from one place and a flight out to another.
export function canChange(pairs) { return pairs.some(([a, via]) => pairs.some(([from, b]) => from === via && b !== a)); }

const ends = new WeakMap();
// home is the airline's country, or a list of them for airlines that sell a trip together: one of them having the right is enough.
// Whether tickets between two airports may be sold with a change on the way, and the furthest such a trip may go. Between two countries it is as open as the flights themselves, but inside one the airline needs the right to fly there.
function endsOf(world, home, a, b) {
  if (!ends.has(world)) ends.set(world, new Map()); const known = ends.get(world), key = `${home} ${a} ${b}`;
  if (!known.has(key)) { const [x, y] = [a, b].map((c) => airportOf(world, c)); known.set(key, isAbroad(world, x, y) || [home].flat().some((h) => limitFor(world, h, x, y).allowed) ? longestKm(world, distanceKm(x, y, world.astronomy)) : 0); }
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
// By how much a trip has to pay more than the local fares it turns away for a seat to be kept for it, or null to keep none. It goes by the airline's choice on the Pricing page.
export const holdMargin = (world, save) => { const { margin, usual } = world.connections.hold; return margin[save.pricing?.hold ?? usual] ?? null; };
// What a flight is paid for one person on a trip, in the cabin they sit in. Without one it is the last cabin, which is the fare a trip is chosen by.
const partOf = (world, f, cabin = f.cabins.at(-1)) => fareInTrip(world, f, cabin?.fare ?? f.fare);
// The cabin someone who wants this one sits in on a flight: that one, else the next one back, else the last it has.
const seatOn = (f, order, kind) => f.cabins.find((c) => order.indexOf(c.id) >= order.indexOf(kind)) ?? f.cabins.at(-1);
// Of the people on a trip, the share who want each cabin, by the rules direct passengers go by (sim/seating.js): what people flying between the trip's two ends like, less when the cabin feels dearer than usual for what it gives on its flights. A cabin none of its flights has passes its people one back.
function cabinSplit(world, way) {
  const { classes, movesShare } = world.cabinFares, last = world.cabin.classes.at(-1).id; let waiting = 0, some = false;
  const split = wantedShares(world, way[0].from, way.at(-1).to).map(({ id, share }) => {
    const here = share + waiting, legs = way.flatMap((f) => { const c = f.cabins.find((x) => x.id === id); return c ? [[f, c]] : []; });
    if (id === last) return [id, some ? Math.max(0, here) : 1];
    if (!legs.length) { waiting = here; return [id, 0]; }
    // feels is the fare as it feels with this cabin's seat and service, at the size of the last cabin's. Beside it goes the flight's usual felt fare. A partner's card says nothing of comfort, so there it is the price.
    const times = ([f]) => usualTimes(world, id, f.from, f.to), felt = ([f, c]) => (c.feels === undefined ? c.fare : c.feels * times([f])), usual = ([f, c]) => (c.feels === undefined ? f.fare : Math.max(f.fare - (f.pay ?? 0), f.fare * world.demand.leastFeltShare)) * times([f]);
    const dear = add(legs, felt) / add(legs, usual), want = Math.max(0, here * dear ** -classes[id].power); waiting = (here - want) * movesShare; some ||= want > 0; return [id, want];
  });
  return split;
}

// Who changes on to which flight: { trips, on }. on is { want, each } by flight id, and trips is every trip with how many people take it.
// straight(from, to, first) gives { market, usual, mine } for the trip's two ends that day, with the airline's own flights straight there. room(flight) is how many seats are left in each cabin, by its id, once the people who only want that flight have one.
// A flight with people in more than its last cabin also has by in on: { want, each } for each cabin.
// hold is holdMargin's. With it, a trip may take a seat from people who only want one flight, and on then has out for the flight: how many of them are turned away, by cabin. Partners' trips never do.
// only is the ids of the flights being asked about, when not every flight is. The others may then be missing from the answer, or have too few people.
// partners are the airlines it shares codes with, each { id, home, flights, firsts, deal }. deal(flight) is the codeshare a flight belongs to, { ref, commission }, or undefined for one on a route they haven't agreed on. Their trips come after the airline's own, so they only fill seats that are still empty.
export function joinUp(world, home, { flights, firsts, straight, room, only, partners = [], hold = null }) {
  const own = joinOwn(world, home, { flights, firsts, straight, room, only: partners.length ? undefined : only, hold }); if (!partners.length) return own;
  const sums = own.sums, trips = [...own.trips];
  for (const p of partners) {
    const groups = groupUp(mixedWays(world, [home, p.home], flights, p.flights, firsts, p.firsts, p.deal)), left = (f) => (f.shared ? f.room : less(room(f), sums.get(f.id))), found = fillUp(world, wantedOn(world, groups, straight), left);
    // The airline of the first flight sold the ticket, and keeps the commission of the route's codeshare on what the other's flights bring. Everything on this airline's side goes into the sales of its own flights.
    for (const t of found) {
      const { ref, rates } = dealIn(t.way, p.deal), sold = !t.way[0].shared, sum = (shared, of) => add(t.way.keys(), (i) => (Boolean(t.way[i].shared) === shared ? of(i) : 0)), cut = (i) => t.pays[i] * rates[i]; let bonus = sold ? sum(true, cut) : 0;
      Object.assign(t, { partner: p.id, ref, ours: t.people * sum(false, (i) => t.pays[i]), earned: t.people * bonus, paid: sold ? 0 : t.people * sum(false, cut) }); t.way.forEach((f, i) => { if (f.shared) return; put(sums, f, t.seated[i], sold ? 1 : 1 - rates[i], bonus); bonus = 0; });
    }
    trips.push(...found);
  }
  return { trips, on: eachOn(sums) };
}
// Trips on both airlines' flights, between places neither of them flies the whole way between that day. So a codeshare never takes people from flights either of them has.
// Only what they agreed on is sold together: either everything the partner flies on the trip is on a route with a codeshare, or everything this airline does.
export function mixedWays(world, homes, own, theirs, firsts, theirFirsts, deal) {
  if (!own.length || !theirs.length) return []; const out = new Set(own.map((f) => f.from)), into = new Set(own.map((f) => f.to)); if (!theirs.some((f) => into.has(f.from) || out.has(f.to))) return [];
  const key = (way) => `${way[0].from} ${way.at(-1).to} ${way[0].day}`, alone = new Set([...own, ...theirs].map((f) => key([f]))); for (const way of [...tripsFrom(world, homes[0], own, firsts), ...tripsFrom(world, homes[1], theirs, theirFirsts)]) alone.add(key(way));
  const found = (a, b, c, d) => (a.length && b.length ? tripsFrom(world, homes, [...a, ...b], [...c, ...d]).filter((way) => way.some((f) => f.shared) && way.some((f) => !f.shared) && !alone.has(key(way))) : []), agreed = theirs.filter(deal), both = found(own, agreed, firsts, theirFirsts.filter(deal)); if (agreed.length === theirs.length) return both;
  const seen = new Set(both.map(idsOf)); return [...both, ...found(own.filter(deal), theirs, firsts.filter(deal), theirFirsts).filter((way) => !seen.has(idsOf(way)))];
}
const idsOf = (way) => way.map((f) => `${f.id} ${f.leavesAt}`).join();
// The codeshare a trip goes by, and the part of each flight's fare that is commission: that of its own route, or of the first agreed route on the trip for a flight on another. Both airlines' games come to the same.
function dealIn(way, deal) {
  const all = way.map(deal), full = (shared) => way.every((f, i) => Boolean(f.shared) !== shared || all[i]), [ours, theirs] = [full(false), full(true)], counts = all.map((x, i) => ((way[i].shared ? theirs : ours) ? x : undefined)), first = counts.find(Boolean); return { ref: first.ref, rates: counts.map((x) => (x ?? first).commission / 100) };
}
const groupUp = (ways) => { const groups = new Map(); for (const way of ways) { const key = `${way[0].from} ${way.at(-1).to} ${way[0].day}`; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(way); } return groups; };
const less = (free, taken) => Object.fromEntries(Object.entries(free).map(([kind, n]) => [kind, n - (taken?.by.get(kind)?.want ?? 0) + (taken?.out.get(kind) ?? 0)]));
// Adds one trip's people on a flight, cabin by cabin. keep is the part of their fares the flight keeps, and extra is money on top for each of them.
function put(sums, f, seated, keep = 1, extra = 0, bumped = new Map()) {
  const x = sums.get(f.id) ?? sums.set(f.id, { want: 0, sales: 0, back: f.cabins.at(-1)?.id, by: new Map(), out: new Map() }).get(f.id);
  for (const [kind, n] of bumped) x.out.set(kind, (x.out.get(kind) ?? 0) + n);
  for (const [kind, { n, money }] of seated) { const sales = money * keep + n * extra, c = x.by.get(kind) ?? x.by.set(kind, { want: 0, sales: 0 }).get(kind); c.want += n; c.sales += sales; x.want += n; x.sales += sales; }
}
const one = ({ want, sales }) => ({ want, each: sales / want });
const eachOn = (sums) => new Map([...sums].filter(([, x]) => x.want > 0).map(([id, x]) => [id, { ...one(x), ...([...x.by].some(([kind, c]) => kind !== x.back && c.want > 0) && { by: Object.fromEntries([...x.by].filter(([, c]) => c.want > 0).map(([kind, c]) => [kind, one(c)])) }), ...(x.out.size && { out: Object.fromEntries(x.out) }) }]));
// How many people want each trip: [{ way, pays, want }], with pays for each flight of it. near is the flights that matter, when not all do.
function wantedOn(world, groups, straight, near) {
  const trips = [];
  for (const ways of groups.values()) {
    if (near && !ways.some((way) => way.some((f) => near.has(f.id)))) continue;
    const [first] = ways[0], to = ways[0].at(-1).to, { market, usual, mine } = straight(first.from, to, first);
    const list = ways.map((way) => ({ way, pays: way.map((f) => partOf(world, f)) })), rows = list.map(({ way, pays }) => ({ leaves: way[0].leaves, lands: way.at(-1).lands, fare: add(pays, (x) => x), pay: add(way, (f) => f.pay), times: (add(way, (f) => f.times) / way.length) * world.connections.changeTimes ** (way.length - 1), seats: Infinity, hours: (way.at(-1).landsAt - way[0].leavesAt) / HOUR, directHours: market.rivalHours }));
    const { want } = shareOut(world, market, usual, weekday(first.day), [...mine, ...rows]); if (!want.length) continue;
    list.forEach((x, i) => { const people = want[mine.length + i] * world.connections.peopleShare; if (people > 0) trips.push({ ...x, want: people }); });
  }
  return trips;
}
// Those who found one cabin full take seats from people who only want one of their flights, where the trip pays more than the local fares it turns away, on the full flights only, by the margin. A local who is turned away counts as lost.
// The trips that gain most go first.
function keepFor(world, now, { roomOn, locals, sit }, margin) {
  const charges = (f) => headCharges(world, airportOf(world, f.from), f.abroad, f.leavesAt), tiny = Math.sqrt(Number.EPSILON);
  const list = now.filter((y) => y.n - y.got > tiny).map((y) => ({ y, pays: add([...y.x.t.way.keys()], (i) => partOf(world, y.x.t.way[i], y.seats[i])), fares: add(y.seats, (c) => c.fare) })).sort((a, b) => b.pays / b.fares - a.pays / a.fares);
  for (const { y, pays } of list) {
    const { x: { t }, seats } = y; let left = y.n - y.got;
    while (left > tiny) {
      const legs = t.way.map((f, i) => ({ f, i, cabin: seats[i].id, free: Math.max(0, roomOn(f)[seats[i].id] ?? 0) })), full = legs.filter((l) => l.free <= tiny); if (full.length) {
        const lost = add(full, (l) => seats[l.i].fare), gain = pays - add(legs, (l) => (l.free > tiny ? charges(l.f) : 0)); if (!(gain > lost * (1 + margin))) break;
      }
      const step = Math.min(left, ...legs.map((l) => (l.free > tiny ? l.free : locals.get(l.f.id)[l.cabin] ?? 0))); if (!(step > tiny)) break;
      for (const l of legs) { if (l.free > tiny) roomOn(l.f)[l.cabin] -= step; else { locals.get(l.f.id)[l.cabin] -= step; t.bumped[l.i].set(l.cabin, (t.bumped[l.i].get(l.cabin) ?? 0) + step); } sit(t, l.i, l.f, seats[l.i], step); }
      left -= step; y.got += step; t.people += step;
    }
  }
}
// Seats one cabin at a time, from the front. A cabin without room for everyone takes the same share of each trip, and a trip is as full as its fullest flight allows. Some of those left over take the next cabin back.
// tight is the flight that turned people away, on a trip that some can't get a seat on. seated is, for each flight of the trip, the people and their fares in each cabin.
function fillUp(world, trips, room, hold = null) {
  const order = world.cabin.classes.map((c) => c.id), rooms = new Map(), locals = new Map(), roomOn = (f) => { if (!rooms.has(f.id)) { const free = { ...room(f) }; rooms.set(f.id, free); locals.set(f.id, Object.fromEntries(f.cabins.map((c) => [c.id, c.seats - Math.max(0, free[c.id] ?? 0)]))); } return rooms.get(f.id); };
  const list = trips.map((t) => ({ t, split: new Map(cabinSplit(world, t.way)), down: 0 })); for (const x of list) Object.assign(x.t, { people: 0, seated: x.t.way.map(() => new Map()), bumped: x.t.way.map(() => new Map()) });
  for (const [k, kind] of order.entries()) {
    const now = list.map((x) => ({ x, n: x.t.want * x.split.get(kind) + x.down, seats: x.t.way.map((f) => seatOn(f, order, kind)) })).filter((y) => { y.x.down = 0; return y.n > 0; }), asked = new Map(), key = (f, c) => `${f.id} ${c.id}`;
    for (const { x, n, seats } of now) x.t.way.forEach((f, i) => asked.set(key(f, seats[i]), (asked.get(key(f, seats[i])) ?? 0) + n));
    const taken = [], sit = (t, i, f, seat, n) => { const c = t.seated[i].get(seat.id) ?? t.seated[i].set(seat.id, { n: 0, money: 0 }).get(seat.id); c.n += n; c.money += n * partOf(world, f, seat); };
    for (const y of now) {
      const { x, n, seats } = y; let part = 1, tight; x.t.way.forEach((f, i) => { const own = Math.max(0, roomOn(f)[seats[i].id] ?? 0) / asked.get(key(f, seats[i])); if (own < part) { part = own; tight = f; } });
      y.got = n * part; if (tight) x.t.tight = tight; if (!y.got) continue; x.t.people += y.got;
      x.t.way.forEach((f, i) => { sit(x.t, i, f, seats[i], y.got); taken.push([f, seats[i].id, y.got]); });
    }
    for (const [f, cabin, n] of taken) roomOn(f)[cabin] -= n;
    if (hold !== null) keepFor(world, now, { roomOn, locals, sit }, hold);
    if (k < order.length - 1) for (const { x, n, got } of now) x.down = (n - got) * world.cabinFares.stepsDownShare;
  }
  // pays becomes what each flight is paid a person, whichever cabins they are in.
  for (const { t } of list) if (t.people) t.pays = t.seated.map((cabins) => add([...cabins.values()], (c) => c.money) / t.people);
  return trips;
}
function joinOwn(world, home, { flights, firsts, straight, room, only, hold }) {
  const sums = new Map(), groups = groupUp(tripsFrom(world, home, flights, firsts));
  // The flights asked about share their trips with others, and how full those are counts too. Trips that touch none of them can't change the answer.
  const near = only && new Set([...groups.values()].flat().filter((way) => way.some((f) => only.has(f.id))).flatMap((way) => way.map((f) => f.id)));
  const trips = fillUp(world, wantedOn(world, groups, straight, near), room, hold);
  for (const t of trips) t.way.forEach((f, i) => put(sums, f, t.seated[i], 1, 0, t.bumped[i]));
  return { trips, sums, on: eachOn(sums) };
}

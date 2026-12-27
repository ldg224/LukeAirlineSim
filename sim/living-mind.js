// How an airline that runs itself decides: where an aircraft earns most, what to ask for a seat, what to offer for another aircraft. It goes by the same prices and passengers as the player, sees only what the player could see, and is sometimes wrong.
import { marketOf } from './aircraft-market.js';
import { WEEK, mondayOf } from './clock.js';
import { airportWeekly } from './costs.js';
import { airportOf } from './demand.js';
import { enginesHour, kindOf, reaches, routesOf, weeklyFor } from './living-costs.js';
import { newAt, newRent, onOrder, orderNew, putUp, rentAgain, startOfDay, waitFor } from './market.js';
import { WAYS, aboutAirline, backOn, badBoss, costOf, fareOf, fliesFor, flightsFor, flyingOf, isThere, luck, mayFly, momentOn, othersOn, place, routeOfTrip, skiesOf, tripHours, weekOn, slotEnds, takesOf, yearsOld } from './living-skies.js';
import { limitRoom, limitedOn, settleSlots, slotRoom, slotsWeekly } from './living-limits.js';

const add = (list, value) => { let sum = 0; for (const x of list) sum += value(x); return sum; }, clamp = (n, from, until) => Math.min(until, Math.max(from, n));
// How wrong an airline is about a route for now: 1 is right, 1.25 thinks it a quarter better than it is.
const eyeFor = (world, save, id, r, day) => { const { misjudgePercent, misjudgeDays } = world.living.look; return (badBoss(world, save, id, day) ? world.living.trouble.rosyTimes : 1) * (1 + (misjudgePercent / 100) * (2 * luck(world, save, `${id}:${r.id}:${Math.floor(day / misjudgeDays)}`) - 1)); };

// What an airline asks on a route it doesn't fly yet, in percent of the usual fare. Where everyone there asks more than that, it starts a little under the lowest of them. Otherwise a cheap one goes under the lowest fare there.
export function firstFare(world, me, others) {
  const { fares } = world.living, usual = 100 + (me.premium - me.cheap) * fares.dialPercent; if (others.lowest > usual && others.lowest < Infinity) return Math.round(Math.min(fares.most, Math.max(usual, others.lowest * (1 - fares.followsPercent / 100)))); if (!(others.lowest < usual) || me.cheap < fares.undercutsFrom) return Math.round(usual);
  return Math.round(Math.max(fares.leastFirst, others.lowest * (1 - (fares.undercutPercent * me.cheap) / 100 / 100)));
}
const routesFrom = new WeakMap();
// The routes an airline thinks about from one of its airports with one kind of aircraft, busiest first.
function choicesFor(world, me, kind, base) {
  if (!routesFrom.has(world.airlines)) routesFrom.set(world.airlines, new Map()); const known = routesFrom.get(world.airlines), key = `${me.id} ${base} ${kind.key}`;
  if (!known.has(key)) known.set(key, routesOf(world).from.get(base).filter((r) => mayFly(world, me, r) && reaches(world, kind, r)).slice(0, world.living.look.routes).map((r) => ({ r, to: r.ends[0] === base ? r.ends[1] : r.ends[0], hours: tripHours(world, kind, r, me.style), limit: limitedOn(world, me, r) })));
  return known.get(key);
}

// What an airline sees on one route: who else is there, how many people want it as far as it can tell, and what it makes there now. Kept while nobody's flights or fares change, because it looks at the same routes for every aircraft it thinks about.
const views = new WeakMap();
function viewOf(world, save, id, r, day) {
  const skies = skiesOf(world, save), known = views.get(skies), fresh = known?.changes === skies.changes && known.day === day ? known : { changes: skies.changes, day, by: new Map() }; if (fresh !== known) views.set(skies, fresh);
  let mine = fresh.by.get(id); if (!mine) fresh.by.set(id, (mine = [])); if (mine[r.n]) return mine[r.n];
  const me = aboutAirline(world, id), others = othersOn(world, save, r, id, day), row = skies.on.get(r.n)?.get(id), view = { r, others, people: r.people * backOn(world, save.living, r, day), percent: row ? fareOf(save.living, id, r) : firstFare(world, me, others), style: me.style, at: momentOn(day), kinds: row ? [...row.kinds.values()] : [], eye: eyeFor(world, save, id, r, day), now: 0 };
  if (row) view.now = weekOn(world, view).made; return (mine[r.n] = view);
}
// The airports it thinks about today: its home always, and a few of the others it is big enough for, not the same ones every time.
function basesFor(world, save, me, mine, day) {
  const { planesForBase, basesAtOnce } = world.living.look, [home, ...rest] = me.bases.slice(0, 1 + Math.floor(mine.planes.length / planesForBase)); if (rest.length < basesAtOnce) return home ? [home, ...rest] : [];
  return [home, ...rest.map((iata) => ({ iata, turn: luck(world, save, `${me.id}:${day}:${iata}`) })).sort((a, b) => a.turn - b.turn).slice(0, basesAtOnce - 1).map((x) => x.iata)];
}
// The best week of flying for one aircraft: the trip that brings in most for each hour is added until the day is full. Gives { made, base, trips } or null. made is a week's money before rent, wages and checks, as this airline sees it.
export function bestDay(world, save, id, plane, day) {
  const me = aboutAirline(world, id), mine = save.living.airlines[id], kind = kindOf(world, plane), at = momentOn(day), { look, day: { hours: long, longestHours } } = world.living, room = long[kind.body], places = new Set(mine.planes.flatMap((p) => (p.trips.length ? [p.base, ...p.trips.map((t) => t.to)] : []))), engines = enginesHour(world, kind, plane.engines.built, at);
  let best = null;
  for (const base of basesFor(world, save, me, mine, day)) {
    const seen = choicesFor(world, me, kind, base).map((c) => ({ ...c, n: 0, had: 0, next: null, view: null, cost: 0 })); let left = room, made = 0;
    const worth = (c) => {
      const view = (c.view ??= viewOf(world, save, id, c.r, day)), flights = flightsFor(c.n + 1); c.cost ||= costOf(world, kind, c.r, plane.engines.built, at, me.style, engines);
      const all = weekOn(world, { ...view, kinds: [...view.kinds, { kind, flights }] }).made - view.now - flights * c.cost; return { all, more: (all - c.had) * view.eye - (c.n || places.has(c.to) ? 0 : airportWeekly(world, airportOf(world, c.to))) - slotEnds(world, c.r).reduce((sum, iata) => sum + slotsWeekly(world, save, id, iata, had(iata), WAYS), 0) };
    };
    // What this week would take so far of each limit between countries, and of the slots at each airport.
    const taken = new Map(), had = (x) => taken.get(x) ?? 0, take = (x, n) => taken.set(x, had(x) + n), rooms = new Map(), roomAt = (iata) => { if (!rooms.has(iata)) rooms.set(iata, slotRoom(world, save, iata)); return rooms.get(iata); };
    const fits = ({ limit, r }) => (!limit || had(limit.group) + takesOf(limit, kind, 1) <= limitRoom(world, save, limit)) && slotEnds(world, r).every((iata) => had(iata) + WAYS <= roomAt(iata));
    while (left > 0) {
      let top = null; for (const c of seen) { if ((c.hours > left && !(left === room && c.hours <= longestHours)) || !fits(c)) continue; c.next ??= worth(c); if (c.next.more > 0 && (!top || c.next.more / c.hours > top.next.more / top.hours)) top = c; }
      if (!top) break; made += top.next.more; top.had = top.next.all; top.n += 1; top.next = null; left -= top.hours; if (top.limit) take(top.limit.group, takesOf(top.limit, kind, 1)); for (const iata of slotEnds(world, top.r)) take(iata, WAYS);
    }
    if (made > (best?.made ?? 0)) best = { made, base, trips: seen.filter((c) => c.n).map(({ to, n }) => ({ to, perDay: n })) };
  }
  return best;
}
// What an aircraft would bring this airline in a week before its rent, or null when there is nothing for it to do. Types it likes or flies already are worth a little more to it.
export function worthOf(world, save, id, plane, day) {
  const best = bestDay(world, save, id, plane, day); if (!best) return null; const me = aboutAirline(world, id), { look } = world.living, kind = kindOf(world, plane), { hours, flights } = flyingOf(world, { ...plane, ...best }), { wages, checks } = weeklyFor(world, kind, hours, flights, yearsOld(world, plane, momentOn(day)));
  return { ...best, worth: (best.made * fliesFor(world, kind, me.style, hours) - wages - checks) * (me.types.has(plane.type) ? look.likedTimes : 1) * (save.living.airlines[id].planes.some((p) => p.type === plane.type) ? look.hasTimes : 1) };
}

// ---- What an airline does when it sits down to work ----
// The days of a week it does, by luck of its own: two, and sometimes a third.
export function sitsOn(world, save, id, day) {
  const { sittings, thirdShare } = world.living.work, monday = mondayOf(day), week = monday / WEEK.length, days = Array.from({ length: sittings }, (_, i) => i).filter((i) => i < sittings - 1 || luck(world, save, `${id}:${week}:more`) < thirdShare).map((i) => monday + Math.floor(WEEK.length * luck(world, save, `${id}:${week}:${i}`)));
  return { sits: days.includes(day), first: day === Math.min(...days) };
}
const move = (save, day, more) => save.living.moves.push({ day, ...more });

// Fares, once a week, from how full the flights were and what the others ask. A cheap or bold airline goes under a lower fare when its seats are empty.
function setFares(world, save, id, day) {
  const me = aboutAirline(world, id), { fares: f } = world.living, step = 1 + (f.stepPercent + (f.boldPercent * me.bold) / 100) / 100, { on } = skiesOf(world, save), bad = badBoss(world, save, id, day), { cutPercent, cutTo } = world.living.trouble;
  for (const [name, own] of Object.entries(save.living.airlines[id].routes)) {
    const r = routesOf(world).byId.get(name); if (own.filled === undefined || own.seen || !on.get(r.n)?.has(id)) continue; const others = othersOn(world, save, r, id, day), was = own.fare; let because = null, next = was;
    if (bad) { next = Math.max(Math.min(was, cutTo), was * (1 - cutPercent / 100)); because = { id: 'price-war', facts: { route: name, filled: own.filled / 100 } }; }
    else if (own.filled > f.fullPercent) { next = was * step; because = { id: 'full-flights', facts: { route: name, filled: own.filled / 100 } }; }
    else if (others.lowest < was * f.lowerTimes && own.filled < f.worriedPercent && me.cheap + me.bold > f.matchesFrom) { next = Math.max(others.lowest * (1 - (f.undercutPercent * me.cheap) / 100 / 100), f.leastMatched); because = { id: 'undercut', facts: { route: name, by: others.who, theirs: Math.round(others.lowest), filled: own.filled / 100 } }; }
    else if (own.filled < f.emptyPercent) { next = was / step; because = { id: 'empty-flights', facts: { route: name, filled: own.filled / 100 } }; }
    own.fare = Math.round(clamp(next, f.least, f.most)); own.seen = true; if (own.fare !== was) skiesOf(world, save).changes += 1;
    if (because && Math.abs(own.fare - was) >= f.newsPercent) move(save, day, { airline: id, kind: own.fare > was ? 'fare-up' : 'fare-down', route: name, because });
  }
}
// Gives an aircraft a new week, and says which routes that opens, adds to or leaves.
export function giveWeek(world, save, id, plane, best, day, why) {
  const mine = save.living.airlines[id], skies = skiesOf(world, save), had = new Map(plane.trips.map((t) => [routeOfTrip(world, plane, t), t.perDay])), me = aboutAirline(world, id); if (plane.trips.length) place(world, skies, id, plane, -1);
  plane.base = best.base; plane.trips = best.trips; plane.since = day; plane.poor = 0; const now = new Map(plane.trips.map((t) => [routeOfTrip(world, plane, t), t.perDay])), because = (r) => ({ id: why, facts: { route: r.id } }), tell = (kind, r) => move(save, day, { airline: id, kind, route: r.id, type: plane.type, registration: plane.registration, because: because(r) });
  for (const [r, n] of now) if (!isThere(skies, r, id)) { if (!mine.routes[r.id] || !had.has(r)) mine.routes[r.id] = { fare: firstFare(world, me, othersOn(world, save, r, id, day)), since: day, number: nextNumber(world, mine) }; if (!had.has(r)) tell('opened', r); } else if (n > (had.get(r) ?? 0)) tell('more', r);
  place(world, skies, id, plane, 1);
  for (const [r, n] of had) if (!isThere(skies, r, id)) { delete mine.routes[r.id]; tell('left', r); } else if (n > (now.get(r) ?? 0)) tell('fewer', r);
  settleSlots(world, save, id);
}
// The lowest flight numbers nobody at the airline uses. A route keeps room for as many flights as it may ever have.
function nextNumber(world, mine) { const { firstNumber, numbersApart } = world.living.work, used = new Set(Object.values(mine.routes).map((x) => x.number)); let n = firstNumber; while (used.has(n)) n += numbersApart; return n; }

// Would keeping an aircraft that does badly cost more than giving it back? Before its year is over that costs weeks of rent, as it does the player.
const breakFee = (world, plane, day) => Math.min(Math.max(0, Math.ceil((plane.until - day) / WEEK.length)), world.orders.breakWeeks) * plane.weekly;
function givesUp(world, save, id, plane, day) {
  if (badBoss(world, save, id, day)) return false; const skies = skiesOf(world, save); if (plane.trips.length) place(world, skies, id, plane, -1); const best = worthOf(world, save, id, { ...plane, trips: [] }, day); if (plane.trips.length) place(world, skies, id, plane, 1);
  return (plane.weekly - (best?.worth ?? 0)) * Math.max(1, (plane.until - day) / WEEK.length) > breakFee(world, plane, day);
}
export function letGo(world, save, id, plane, day, because) {
  const mine = save.living.airlines[id]; if (plane.trips.length) giveWeek(world, save, id, plane, { base: plane.base, trips: [] }, day, because.id);
  mine.cash += plane.deposit - breakFee(world, plane, day); mine.planes = mine.planes.filter((p) => p !== plane); move(save, day, { airline: id, kind: 'retired', type: plane.type, registration: plane.registration, because }); putUp(world, save, { aircraft: plane, airline: id, day, because });
}
// A year after it came, an aircraft's rent is set again at that day's price. It goes back instead when it is too old for this airline, or has been doing badly.
function yearIsUp(world, save, id, plane, day) {
  const me = aboutAirline(world, id), { leaving: l } = world.living, years = yearsOld(world, plane, momentOn(day));
  if (years > l.oldestYears - (l.premiumYears * me.premium) / 100) return letGo(world, save, id, plane, day, { id: 'old-aircraft', facts: {} }); if (plane.poor) return letGo(world, save, id, plane, day, { id: 'losing-money', facts: {} });
  plane.weekly = rentAgain(world, save, plane, plane.weekly, startOfDay(world, save, day)); plane.until += Math.round(world.orders.yearDays);
}
// The types an airline may order new: the ones it likes that are still made, and today's others of the same sizes.
const made = new WeakMap();
function madeFor(world, me) {
  if (!made.has(world.airlines)) made.set(world.airlines, new Map()); const known = made.get(world.airlines), { types } = world.aircraftTypes;
  if (!known.has(me.id)) { const bodies = new Set(types.filter((t) => me.types.has(t.id)).map((t) => t.body)); known.set(me.id, types.filter((t) => !t.noLongerMade && !t.left && bodies.has(t.body) && world.cabin.starts.some((s) => s.aircraft === t.id) && world.aircraftMarket.types.some((x) => x.id === t.id)).map((t) => ({ type: t.id, liked: me.types.has(t.id) }))); }
  return known.get(me.id);
}
// New aircraft from the makers. An airline compares a few of the types it likes and orders the best, as long as it would leave enough after its rent and the wait isn't too long. A bold one orders several at once, and each more of the same is worth a little less to it.
function orderSome(world, save, id, day) {
  const me = aboutAirline(world, id), mine = save.living.airlines[id], { orders: o } = world.living, { mostOnOrder } = world.market.makers, at = startOfDay(world, save, day), have = onOrder(save, id); if (mine.last <= 0 || mine.planes.filter((p) => p.trips.length).length < o.leastFlying || have >= mostOnOrder || hasIdle(mine, day) || luck(world, save, `${id}:${day}:orders`) > o.leastShare + (o.boldShare * me.bold) / 100) return;
  const bad = badBoss(world, save, id, day), spare = canSpend(world, me, mine, bad) - add(save.market.makers.filter((m) => m.airline === id), (m) => m.weekly), types = madeFor(world, me).map(({ type, liked }) => ({ type, turn: luck(world, save, `${id}:${day}:${type}`) * (liked ? o.likedFirst : 1) })).sort((a, b) => a.turn - b.turn).slice(0, o.typesLooked); let best = null;
  for (const { type } of types) {
    const weekly = newRent(world, save, type); if (weekly > spare) continue;
    const plane = { type, trips: [], built: at, checkedAt: at, came: world.cabin.starts.find((s) => s.aircraft === type).id, engines: { make: world.aircraftMarket.types.find((t) => t.id === type).engines[0], built: at } }, worth = worthOf(world, save, id, plane, day)?.worth ?? 0; if (worth - weekly > (best ? best.worth - best.weekly : 0)) best = { type, weekly, worth };
  }
  if (!best) return; const due = [], count = Math.min(mostOnOrder - have, Math.floor(1 + ((o.atOnce - 1) * me.bold) / 100 + luck(world, save, `${id}:${day}:count`)), Math.floor(spare / best.weekly));
  for (let n = 0; n < count && waitFor(world, save, best.type, day) <= o.longestWait; n++) { const left = best.worth * o.nextTimes ** n - best.weekly; if (!(bad ? left > 0 : isEnough(world, me, best.type, left))) break; due.push(orderNew(world, save, { airline: id, type: best.type, day }).dueDay); }
  // One line for the whole order, with the day the first one comes.
  if (due.length) move(save, day, { airline: id, kind: 'ordered', type: best.type, aircraft: due.length, arrives: due[0] });
}

// One sitting: fares first, then each aircraft that has nothing to do or has done badly for too long. Now and then a good one is looked at again too, and moved if somewhere else is a lot better.
export function sitDown(world, save, id, day, first) {
  const me = aboutAirline(world, id), mine = save.living.airlines[id], { work } = world.living, skies = skiesOf(world, save), patience = work.patientWeeks + Math.round((100 - me.bold) / work.boldPerWeek); if (first) setFares(world, save, id, day); let moved = 0;
  for (const plane of mine.planes) if (plane.until <= day) yearIsUp(world, save, id, plane, day);
  for (const plane of mine.planes) {
    if (plane.readyAt > day || moved >= work.mostMoved) continue; const idle = !plane.trips.length, tired = !idle && plane.poor >= patience, look = first && !idle && !tired && day - plane.since > work.settledDays && luck(world, save, `${plane.registration}:${day}:again`) < work.againShare; if (!idle && !tired && !look) continue;
    if (tired && givesUp(world, save, id, plane, day)) { letGo(world, save, id, plane, day, { id: 'losing-money', facts: {} }); continue; }
    if (!idle) place(world, skies, id, plane, -1); const kept = plane.trips, best = bestDay(world, save, id, { ...plane, trips: [] }, day); if (!idle) place(world, skies, id, plane, 1);
    if (!best) { plane.poor = 0; continue; }
    // What it does now, seen with the same eyes: as if it had nothing to do and was given its own week again.
    if (look && best.made < work.betterTimes * Math.max(0, plane.made + plane.weekly)) continue; if (kept.length && best.base === plane.base && JSON.stringify(best.trips) === JSON.stringify(kept)) { plane.poor = 0; continue; }
    giveWeek(world, save, id, plane, best, day, idle ? 'new-aircraft' : tired ? 'losing-money' : 'better-elsewhere'); moved += 1;
  }
  orderSome(world, save, id, day);
}

// ---- Another aircraft ----
// The money an airline is ready to spend on one: what it has beyond some weeks of rent, more of them for a careful airline.
const spareCash = (world, me, mine) => { const { offers } = world.living; return mine.cash - world.leases.depositWeeks * mine.planes.reduce((sum, p) => sum + p.weekly, 0) * (offers.keepsTimes - me.bold / 100); };
// The most rent it could pay the deposit for, and how much of what an aircraft brings in it is ready to give for it.
const canSpend = (world, me, mine, bad = false) => (bad ? mine.cash : spareCash(world, me, mine) * (world.living.offers.spendShare + (world.living.offers.boldSpends * me.bold) / 100)) / world.leases.depositWeeks, appetite = (world, me, bad = false) => (world.living.offers.firstShare + (world.living.offers.boldShare * me.bold) / 100) * (bad ? world.living.trouble.paysTimes : 1);
// Is what an aircraft would leave after its rent worth the trouble? The more a new one of its type costs, the more it has to be, and a bold airline is happy with less.
// What a new one of a type rents for when nobody is fighting over it.
const asNew = (world, type) => newAt(world, type, marketOf(world, type).newPrice, 1).weekly;
const isEnough = (world, me, type, left) => left >= world.living.offers.leavesTimes * (1 + (world.living.offers.boldLeaves * (1 / 2 - me.bold / 100))) * asNew(world, type);
const hasIdle = (mine, day) => mine.planes.some((p) => !p.trips.length && p.readyAt <= day);
const rounds = new WeakMap();
// What an airline would pay each week for one aircraft on the list: { most, worth }, or null when it doesn't want it. Kept for the day, because a round asks about many alike.
function wantsIt(world, save, id, listing, day) {
  const { living } = save; let round = rounds.get(living); if (round?.day !== day) rounds.set(living, (round = { day, seen: new Map(), scarce: scarcity(world, save) })); const key = `${id} ${listing.type}`;
  if (!round.seen.has(key)) { const x = worthOf(world, save, id, { trips: [], ...listing }, day); round.seen.set(key, x && x.worth > 0 ? x.worth : null); } return round.seen.get(key);
}
// How far there are from being enough aircraft for everyone again, from 1 down to 0.
const scarcity = (world, save) => Math.max(0, 1 - Object.values(save.living.airlines).reduce((n, a) => n + a.planes.length, save.fleet.length) / world.living.offers.plenty);
// The most an airline pays however much an aircraft would bring in, because it could wait for a new one instead: this one's own rent, and something for having it now. That is less the more aircraft there are.
function mostFor(world, save, me, listing, bad) { const { offers: o, trouble } = world.living; return (listing.weekly + asNew(world, listing.type) * o.hurryTimes * rounds.get(save.living).scarce * (1 + o.boldHurry * (me.bold / 100 - 1 / 2))) * (bad ? trouble.paysTimes : 1); }
export function offerFor(world, save, id, listing, day) {
  const me = aboutAirline(world, id), mine = save.living.airlines[id], { offers: o } = world.living; if (hasIdle(mine, day) || luck(world, save, `${id}:${day}:${listing.type}:looks`) > (me.types.has(listing.type) ? o.looksLiked : o.looksOther + (o.boldLooks * me.bold) / 100)) return null; const bad = badBoss(world, save, id, day), spare = canSpend(world, me, mine, bad); if (spare < listing.weekly) return null;
  const worth = wantsIt(world, save, id, listing, day); if (!worth) return null; const weekly = Math.round(Math.min(spare, Math.min(worth * appetite(world, me, bad), mostFor(world, save, me, listing, bad)) * (1 + o.eitherWay * (2 * luck(world, save, `${id}:${day}:${listing.type}:offer`) - 1))));
  return weekly >= listing.weekly && (bad || isEnough(world, me, listing.type, worth - weekly)) ? weekly : null;
}
// The aircraft on a list that is worth most to an airline at the rent it is listed for, or null.
export function pickFrom(world, save, id, list, day) {
  const me = aboutAirline(world, id), mine = save.living.airlines[id], { offers: o } = world.living, spare = canSpend(world, me, mine); let best = null;
  for (const listing of list) { if (listing.weekly > spare) continue; const worth = wantsIt(world, save, id, listing, day), net = worth === null ? 0 : worth - listing.weekly; if (net > o.leastTimes * listing.weekly && net > (best?.net ?? 0)) best = { listing, net }; }
  return best?.listing ?? null;
}

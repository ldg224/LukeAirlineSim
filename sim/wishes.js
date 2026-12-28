// What the other airlines ask the player for after The Great Reset: who asks, what for and why, one round of bargaining, and how they feel about the answers.
// A wish is one of save.partnerships.offers, with because: { id, facts }, urgency from 0 to 1, and more once the player has asked for more. Every fact is true on the day it is asked.
// save.partnerships also keeps feelings: airline > { points, day, why: [{ id, day }] }, wished: airline > the day it last asked, and rivals: [{ airline, with, kind, day, until }]. Days here are whole local days, not days since the founding.
import { WEEK, localAt } from './clock.js';
import { airlineOf, typeOf } from './airlines.js';
import { airportOf, routeId } from './demand.js';
import { craftOf } from './fleet.js';
import { gatePlan, gateTimes, gateUse, gatesAt } from './gates.js';
import { airlinesNow, isLiving } from './living.js';
import { aboutAirline, luck } from './living-skies.js';
import { kindOf, reaches, routesOf } from './living-costs.js';
import { timesAt } from './living-views.js';
import { weekByRoute } from './routes.js';
import { chanceOf, commissionFrom, commissionTo, flightsAt, gatePrice, regionalWeek, routesToFly } from './partnerships.js';
import { openRoutes } from './open-routes.js';
import { askProblem, guestsOf, mostTheyPay } from './systems/partnerships.js';

const limit = (n, least, most) => Math.min(most, Math.max(least, n)), clock = (minutes) => { const [h, m] = [Math.floor(minutes / 60), minutes % 60]; return [h, m].map((n) => String(n).padStart(2, '0')).join(':'); };

// ---- How they feel ----
// From -100 to 100, and 0 when nothing has happened. It fades a little every day.
export function feelingOf(world, save, airline, day) { const f = save.partnerships?.feelings?.[airline]; return f ? f.points * (1 / 2) ** (Math.max(0, day - f.day) / world.wishes.feelings.halfDays) : 0; }
export const feelingWord = (world, points) => world.wishes.feelings.words.findLast(([from]) => points >= from)[1];
export const reasonsOf = (world, save, airline) => (save.partnerships?.feelings?.[airline]?.why ?? []).map((x) => ({ ...x, name: world.wishes.feelings.why[x.id], points: world.wishes.feelings.moves[x.id] }));
export function remember(world, save, mine, airline, id, day) {
  if (!isLiving(save)) return; const { most, moves, kept } = world.wishes.feelings, before = mine.feelings?.[airline];
  mine.feelings = { ...mine.feelings, [airline]: { points: limit(feelingOf(world, { partnerships: mine }, airline, day) + moves[id], -most, most), day, why: [{ id, day }, ...(before?.why ?? [])].slice(0, kept) } };
}
// Somebody it took the player's no to.
export const rivalOf = (save, airline, day) => save.partnerships?.rivals?.find((x) => x.airline === airline && x.until > day);

// ---- Aircraft that fly for the player ----
// Which aircraft of other airlines fly a route for the player: [{ airline, route, registration, fliesAs }]. They have no work of their own meanwhile.
export const fliesFor = (save) => (save.partnerships?.deals ?? []).filter((d) => d.kind === 'regional' && d.registration).map((d) => ({ airline: d.airline, route: routeId(d.from, d.to), registration: d.registration, fliesAs: save.airline.iata }));
// The small aircraft an airline has standing still, the biggest first.
export function idleOf(world, save, airline, day) { const busy = new Set(fliesFor(save).map((x) => x.registration)); return (save.living.airlines[airline]?.planes ?? []).filter((p) => !p.trips.length && p.readyAt <= day && !busy.has(p.registration) && kindOf(world, p).seats <= world.wishes.reasons.regionalSeats).sort((a, b) => kindOf(world, b).seats - kindOf(world, a).seats); }
// What it asks for flying a route, in percent of the usual price: more where the route brings in more, so the player keeps only a share of what would be left at the usual price.
export function fairPay(world, save, d, day, keeps = world.wishes.reasons.keepsShare) { const { standard, step } = world.partnerships.pay, { profit, pays } = regionalWeek(world, save, { ...d, pay: standard }, day); return standard + Math.max(0, Math.round((100 * profit * (1 - keeps)) / pays / step) * step); }

// ---- What they ask for ----
export const sizeOf = (world, save, airline) => world.wishes.sizes.findLast((x) => save.living.airlines[airline].planes.length >= x.from);
const endsOf = (save) => [...new Set(save.routes.flatMap((r) => r.ends))], sharedOut = (save, x) => save.partnerships.deals.some((d) => d.kind === 'gate' && d.lent && d.airport === x.at && d.gate === x.gate);
const hasLounge = (world, airline, iata) => Boolean(airlineOf(world, airline).lounges?.some((x) => x.airport === iata));
const IDEAS = {
  // It brings people to an airport they go on from with the player, or has seats it can't fill.
  codeshare(world, save, airline, { day, rules, ends }) {
    const { commission } = world.partnerships, own = save.living.airlines[airline].routes, base = { kind: 'codeshare', airline, commission: commission.standard }, out = [];
    for (const r of openRoutes(save)) if (!own[r.id]) for (const at of r.ends) { const flights = flightsAt(world, save, airline, at, day); if (flights >= rules.onwardFrom) out.push({ ...base, because: { id: 'onward', facts: { airport: at, onward: r.ends.find((x) => x !== at), flights } }, urgency: limit(flights / rules.onwardMost, 0, 1) }); }
    for (const [id, { filled }] of Object.entries(own)) { const pair = id.split('-'), at = pair.find((x) => ends.has(x)); if (at && filled <= rules.emptyUntil && !save.routes.some((r) => r.id === id)) out.push({ ...base, because: { id: 'empty', facts: { airport: at, onward: pair.find((x) => x !== at), filled } }, urgency: 1 - filled / 100 }); }
    return out;
  },
  // One of its aircraft stands at an airport while the player's gate there is empty. Airlines rent gates of their own at home only.
  gate(world, save, airline, { day, at, rules }) {
    const { marginMinutes, stepMinutes } = world.partnerships.gates, all = [];
    for (const x of (save.gates?.list ?? []).filter((g) => !sharedOut(save, g) && g.at !== aboutAirline(world, airline).home)) {
      const plan = gatePlan(world, save, x.at, at).filter((t) => t.gate?.id === x.gate), zone = airportOf(world, x.at).zone, busy = plan.flatMap((t) => gateTimes(world, t)).map((pair) => pair.map((ms) => localAt(ms, zone).minutes));
      for (const t of timesAt(world, save, x.at, day)) {
        if (t.airline !== airline || !t.arrives || !t.leaves) continue; const from = Math.floor((t.arrives.at - marginMinutes) / stepMinutes) * stepMinutes, until = Math.ceil((t.leaves.at + marginMinutes) / stepMinutes) * stepMinutes, hours = (until - from) / 60;
        if (from < 0 || until >= 24 * 60 || hours > rules.gateMostHours || busy.some(([a, b]) => a < until && b > from)) continue;
        all.push({ kind: 'gate', lent: true, airline, airport: x.at, gate: x.gate, windows: [{ days: WEEK, from: clock(from), until: clock(until) }], weekly: gatePrice(world, x.weekly, hours, true), because: { id: 'stands', facts: { airport: x.at, origin: t.arrives.from, lands: clock(t.arrives.at), leaves: clock(t.leaves.at), gate: x.gate, type: t.type } }, urgency: limit(flightsAt(world, save, airline, x.at, day) / rules.onwardMost, 0, 1) });
      }
    }
    return all;
  },
  // Its passengers wait at an airport where the player has a lounge and it has none.
  host: (world, save, airline, { day, rules }) => (save.lounges?.list ?? []).filter((l) => l.open && !hasLounge(world, airline, l.at)).flatMap((l) => {
    const flights = flightsAt(world, save, airline, l.at, day), guests = guestsOf(world, save, airline, l.at, day); return flights < rules.guestsFrom ? [] : [{ kind: 'host', airline, lounge: l.id, fee: world.partnerships.lounges.hostPays, guests, because: { id: 'guests', facts: { airport: l.at, flights, guests } }, urgency: limit(flights / rules.guestsMost, 0, 1) }];
  }),
  // A small aircraft of its own has nothing to do, and a route from one of the player's airports would pay for it.
  regional(world, save, airline, { day, rules, ends }) {
    const plane = idleOf(world, save, airline, day)[0]; if (!plane) return []; const me = aboutAirline(world, airline), kind = kindOf(world, plane), own = save.living.airlines[airline].routes, { from } = routesOf(world);
    const near = [...ends].flatMap((x) => (from.get(x) ?? []).filter((r) => !r.abroad && me.nations.has(r.nations[0]) && !own[r.id] && !save.routes.some((y) => y.id === r.id) && reaches(world, kind, r)).slice(0, rules.looks).map((r) => ({ x, r })));
    const best = near.flatMap(({ x, r }) => world.partnerships.regional.flights.map((flights) => { const ask = { kind: 'regional', airline, type: plane.type, registration: plane.registration, from: x, to: r.ends.find((y) => y !== x), flights }, d = { ...ask, pay: fairPay(world, save, ask, day) }; return { d, profit: regionalWeek(world, save, d, day).profit }; })).reduce((a, b) => (b.profit > (a?.profit ?? rules.leastProfit) ? b : a), null);
    return best ? [{ ...best.d, because: { id: 'idle', facts: { airport: plane.at, registration: plane.registration, type: plane.type } }, urgency: 1 / 2 }] : [];
  },
  // Its flights are full and so is every aircraft it has, and the player has one with nothing to do.
  flying(world, save, airline, { day, rules }) {
    const plane = save.fleet.find((a) => !save.timetables.some((t) => t.aircraft === a.id) && !a.freighter); if (!plane || save.living.airlines[airline].planes.some((p) => !p.trips.length)) return []; const own = save.living.airlines[airline].routes;
    return routesToFly(world, save, airline, craftOf(world, plane), day).filter((r) => own[r.route]?.filled >= rules.fullFrom).map((r) => { const [from, to] = r.route.split('-'), { filled } = own[r.route]; return { kind: 'flying', airline, aircraft: plane.id, from, to, flights: world.partnerships.regional.flights[0], pay: world.partnerships.pay.standard, because: { id: 'full', facts: { airport: from, onward: to, filled, registration: plane.registration } }, urgency: limit((filled - rules.fullFrom) / (100 - rules.fullFrom), 0, 1) }; });
  },
  // It has outgrown its gates at an airport where one of the player's stands quiet. A lease changes hands as half of a swap.
  lease: (world, save, airline, { day, at, rules }) => (save.gates?.list ?? []).filter((x) => !sharedOut(save, x)).flatMap((x) => {
    const flights = flightsAt(world, save, airline, x.at, day), swap = { kind: 'swap', airline, airport: x.at, gives: x.gate }, hours = world.gates.othersUse.hoursADay * WEEK.length; if (flights < rules.leasesFrom || gateUse(world, gatePlan(world, save, x.at, at), x.gate).hours / hours > rules.quietShare) return [];
    return [{ ...swap, money: -Math.round(mostTheyPay(world, swap) * rules.leasePays), because: { id: 'noGate', facts: { airport: x.at, flights, gate: x.gate } }, urgency: limit(flights / (rules.leasesFrom * 2), 0, 1) }];
  }),
};
// Everything one airline could honestly ask for today.
export function ideasOf(world, save, airline, day, at, kinds = sizeOf(world, save, airline).kinds) {
  const about = { day, at, rules: world.wishes.reasons, ends: new Set(endsOf(save)) };
  return kinds.flatMap((kind) => IDEAS[kind](world, save, airline, about)).filter((x) => rivalOf(save, airline, day)?.kind !== x.kind && !askProblem(world, save, { ...x, theirs: true }) && (x.kind === 'swap' || chanceOf(world, save, { ...x, day }).percent >= world.wishes.least));
}
// What a codeshare would bring the player in a week: { people, kept, paid, fee, total }. people is what their passengers add to the profit of the player's own flights, which is nothing while those are full.
export function codeshareWorth(world, save, d, day, at) {
  const { partnerships } = save, now = partnerships.deals.filter((x) => !(x.airline === d.airline && world.partnerships.kinds[x.kind])), profit = (deals) => weekByRoute(world, { ...save, partnerships: { ...partnerships, deals } }, at).reduce((n, r) => n + r.week.profit, 0);
  const people = profit([...now, { ...d, since: 0 }]) - profit(now), kept = commissionFrom(world, save, d.airline, day, d), paid = commissionTo(world, save, d, day), fee = d.free ? 0 : world.partnerships.kinds[d.kind].weekly; return { people, kept, paid, fee, total: people + kept - paid - fee };
}
// Nobody asks for something that would only cost the player money. Where the fee is all that stands in the way, the airline pays it.
function worthAsking(world, save, wish, day, at) { if (wish.kind !== 'codeshare') return wish; const { total, fee } = codeshareWorth(world, save, wish, day, at), { leastWorth } = world.wishes.reasons; return total >= leastWorth ? wish : total + fee >= leastWorth ? { ...wish, free: true } : null; }
// Today's wish, or null. Which kind comes first by luck, then the airline that wants it most.
export function wishFor(world, save, day, at) {
  const { aWeek, most, restDays, quietDays, quietTimes, sizes } = world.wishes, mine = save.partnerships, quiet = Object.values(mine.wished ?? {}).every((x) => day - x >= quietDays), roll = (what) => luck(world, save, `wish:${what}:${day}`);
  if (!save.routes.length || mine.offers.length >= most || roll('comes') >= (aWeek / WEEK.length) * (quiet ? quietTimes : 1)) return null;
  const who = airlinesNow(world, save).filter((id) => day - (mine.wished?.[id] ?? -Infinity) >= restDays && !mine.offers.some((o) => o.airline === id)), kinds = [...new Set(sizes.flatMap((x) => x.kinds))].sort((a, b) => roll(a) - roll(b));
  for (const kind of kinds) {
    const all = who.filter((id) => sizeOf(world, save, id).kinds.includes(kind)).flatMap((id) => ideasOf(world, save, id, day, at, [kind])), score = (x) => x.urgency + feelingOf(world, save, x.airline, day) / 100 + roll(`${x.airline} ${x.kind}`);
    for (const x of all.map((y) => [score(y), y]).sort((a, b) => b[0] - a[0]).slice(0, world.wishes.reasons.tries)) { const wish = worthAsking(world, save, x[1], day, at); if (wish) return wish; }
  }
  return null;
}

// ---- One round of bargaining ----
const better = {
  // They pay the fee, or give the player a better commission if they do already. Whoever sells more of the other's seats gains from a bigger one.
  codeshare(world, save, d, day) { if (!d.free) return { free: true }; const { least, most } = world.partnerships.commission, up = commissionFrom(world, save, d.airline, day, d) >= commissionTo(world, save, d, day) ? 1 : -1; return { commission: limit(d.commission + up * world.wishes.more.commission, least, most) }; },
  gate: (world, save, d) => ({ weekly: Math.round(d.weekly * world.wishes.more.gateTimes) }), host: (world, save, d) => ({ fee: d.fee + world.wishes.more.fee }), regional: (world, save, d, day) => ({ pay: Math.min(d.pay - world.partnerships.pay.step, fairPay(world, save, d, day, world.wishes.more.keepsShare)) }), flying: (world, save, d) => ({ pay: d.pay + world.wishes.more.pay }),
  swap: (world, save, d) => ({ money: Math.max(-mostTheyPay(world, d), Math.round(d.money * world.wishes.more.leaseTimes)) }),
};
// What asking for more brings: { answer: 'better', terms }, 'same' or 'goodbye'. The same question on the same day always gets the same answer.
export function moreFor(world, save, offer, day) {
  const { more } = world.wishes, feeling = feelingOf(world, save, offer.airline, day) / 100, roll = luck(world, save, `more:${offer.airline}:${offer.id}`), yes = more.better + offer.urgency * more.betterUrgent + feeling * more.betterFeeling, bye = Math.max(0, more.goodbye - offer.urgency * more.goodbyeUrgent - feeling * more.goodbyeFeeling);
  return roll < yes ? { answer: 'better', terms: better[offer.kind](world, save, offer, day) } : { answer: roll >= 1 - bye ? 'goodbye' : 'same' };
}
// Who an airline takes the same offer to after a no: the one with the most flights from the airport it was about, or null. For a lounge it has to be one that has a lounge there.
export function rivalFor(world, save, offer, day) {
  const { share } = world.wishes.rivals, { airport } = offer.because.facts; if (!['codeshare', 'host'].includes(offer.kind) || luck(world, save, `rival:${offer.airline}:${offer.id}`) >= share) return null;
  const suits = (id) => id !== offer.airline && (offer.kind !== 'host' || hasLounge(world, id, airport)); return airlinesNow(world, save).filter(suits).map((id) => ({ id, flights: flightsAt(world, save, id, airport, day) })).filter((x) => x.flights).reduce((a, b) => (b.flights > (a?.flights ?? 0) ? b : a), null)?.id ?? null;
}

// ---- What it says ----
export const wishKind = (kind) => (kind === 'swap' ? 'lease' : kind);
const fillIn = (text, words) => text.replace(/\{(\w+)\}/g, (_, key) => words[key]), placeOf = (world, iata) => { const a = airportOf(world, iata); return a.city || a.name; }, gateNamed = (world, iata, id) => `Gate ${gatesAt(world, iata).find((x) => x.id === id)?.name ?? ''}`.trim();
// Why it writes, from what was true that day. n is the wish's number, so the words stay the same each time it is read.
export function leadOf(world, save, { airline, because: { id, facts: f } }, n, fmt) {
  const list = world.wishes.leads[id], percent = (x) => fmt.percent(x / 100), type = f.type && typeOf(world, f.type).name;
  return fillIn(list[Math.floor(luck(world, save, `words:${airline}:${n}`) * list.length)], { ...f, type, airport: placeOf(world, f.airport), onward: f.onward && placeOf(world, f.onward), origin: f.origin && placeOf(world, f.origin), flights: f.flights && fmt.whole(f.flights), guests: f.guests && fmt.whole(f.guests), filled: Number.isFinite(f.filled) && percent(f.filled), empty: Number.isFinite(f.filled) && percent(100 - f.filled), gate: f.gate && gateNamed(world, f.airport, f.gate) });
}
// What it asks for, with the terms as they stand now.
export function askOf(world, save, d, fmt) {
  const [window] = d.windows ?? [], words = { gate: () => ({ from: window.from, until: window.until, weekly: fmt.money(d.weekly) }), host: () => ({ lounge: save.lounges?.list.find((x) => x.id === d.lounge)?.name ?? 'your lounge', fee: fmt.money(d.fee) }), regional: () => ({ route: `${placeOf(world, d.from)} to ${placeOf(world, d.to)}`, flights: fmt.whole(d.flights) }), flying: () => ({ registration: save.fleet.find((a) => a.id === d.aircraft)?.registration ?? 'one of your aircraft', flights: fmt.whole(d.flights) }), swap: () => ({ money: fmt.money(-d.money), gate: gateNamed(world, d.airport, d.gives) }) }[d.kind];
  const { asks, free } = world.wishes.kinds[wishKind(d.kind)]; return `${fillIn(asks, words?.() ?? {})}${d.free ? ` ${free}` : ''}`;
}

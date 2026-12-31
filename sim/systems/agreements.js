// Contracts with other real players, as this airline last heard of them, and the messages about them. The records themselves are online (app/online/agreements.js). What this can plug into is listed at the top of sim/systems.js.
import { isAirline, isAnyRoute, otherOf, readTerms, routesOf, standingOf, STATES } from '../agreements.js';
import { airlineOf } from '../airlines.js';
import { airportOf, headCharges, isAbroad } from '../demand.js';
import { DAY, WEEK, localAt } from '../clock.js';
import { contractsOf, countFlown, covers, feeFor, feesFor, isMade, plansFor, saidFlown, shortOf, weeksDone } from '../contract-flights.js';
import { typeOf } from '../fleet.js';
import { hiredSales } from '../live.js';

const add = (list, value) => list.reduce((sum, x) => sum + value(x), 0), real = Number.isFinite, wholeUp = (x) => Number.isInteger(x) && x >= 0;
// A contract that is over is still here for as long as its record is, and so is what its weeks came to.
const placeIn = (world, iata) => { const at = airportOf(world, iata); return at.city || at.name; };
// Airports by name: "Sydney, Hobart and Cairns".
export const placesIn = (world, list) => { const names = list.map((x) => placeIn(world, x)), last = names.pop(); return names.length ? `${names.join(', ')} and ${last}` : last; };
const inPlace = (all, list) => Object.fromEntries(Object.entries(all).filter(([ref]) => list.some((a) => a.ref === ref)));
// What yesterday's flights for this airline sold, by contract and day: { flights, seats, people, sales }, with sales after what airports charge for each passenger.
function sellYesterday(world, save, mine, day) {
  const due = contractsOf(world, save).filter((c) => !c.flies && covers(c, day) && !mine.sold[c.ref]?.[day]), refs = new Set(due.map((c) => c.ref)), routes = new Map(due.flatMap((c) => c.routes.map((x) => [x.id, x.route])));
  if (!routes.size) return;
  for (const x of hiredSales(world, save, [...routes.values()], day)) {
    if (refs.has(x.ref)) { const abroad = isAbroad(world, ...[x.from, x.to].map((y) => airportOf(world, y))), all = (mine.sold[x.ref] ??= {}), d = (all[day] ??= { flights: 0, seats: 0, people: 0, sales: 0 }); d.flights += 1; d.seats += x.seats; d.people += x.people; d.sales += x.sales - x.people * headCharges(world, airportOf(world, x.from), abroad, day * DAY); }
  }
}
// The weeks that are over, each once: they are written down in the same save as the money. The operator counts its own flights. The carrier goes by that count, on the operator's card, and waits for it. When the operator's airline is gone nobody pays anything.
function settle(world, save, mine, out, day) {
  for (const c of contractsOf(world, save)) for (const { week, from, until } of weeksDone(c, day)) {
    const all = (mine.settled[c.ref] ??= []); if (all.some((x) => x.week === week)) continue; const { terms: t } = c, net = ({ by, made }) => (made ? { made } : by.length > 1 ? { by } : {}), need = 2 * t.flights, more = { agreement: c.ref };
    if (c.flies) { const said = countFlown(world, save, c, { from, until }), { flown } = said, missed = need - flown; out.pay('contract-missed', missed * t.missed, more); all.push({ week, flown, missed, fees: feesFor(world, c, said), missedFees: missed * t.missed, ...net(said) }); continue; }
    const operator = save.living.airlines[c.other], said = saidFlown(world, c, operator?.contracts?.find((x) => x.ref === c.ref)?.weeks.find((x) => x.week === week)); if (operator && !said) continue;
    const told = said ?? (c.open ? { flown: 0, made: [] } : { flown: 0, by: c.routes.map(() => 0) }), { flown } = told, fees = feesFor(world, c, told), missed = operator ? need - flown : 0, days = Object.entries(mine.sold[c.ref] ?? {}).filter(([d]) => Number(d) >= from && Number(d) < until).map(([, x]) => x), seen = add(days, (x) => x.flights), share = seen ? Math.min(1, flown / seen) : 0, sales = Math.round(add(days, (x) => x.sales) * share), people = Math.round(add(days, (x) => x.people) * share);
    if (sales > 0) out.receive('contract-sales', sales, more); else out.pay('contract-sales', -sales, more); out.pay('contract-flying', fees, more); out.receive('contract-missed', missed * t.missed, more); all.push({ week, flown, missed, fees, missedFees: missed * t.missed, people, sales, ...net(told) });
  }
}

// The save keeps list, every contract this airline is in, and told, the offers of its own that it has been told nobody answered. fares is what its seats cost on others' flights, in percent of the usual fare, by route.
// sold is what each day of a contract sold, for the carrier, and settled what each week came to: { week, flown, missed, fees, missedFees }, with people and sales for the carrier, and by, what was flown on each route, for a network. An open contract has made in its place: [[route, type, flights]]. numbers is what those flights are sold as (numberHired in sim/contract-flights.js).
export const agreements = {
  data: ['agreements'],
  fill: (world, save, mine) => (mine || world.agreements.on ? { list: [], told: [], fares: {}, sold: {}, settled: {}, ...mine } : undefined),
  usable: (world, mine) => Array.isArray(mine.list) && Array.isArray(mine.told) && mine.list.every((a) => typeof a.ref === 'string' && STATES.includes(a.state) && isAirline(a.from) && isAirline(a.to) && [a.made, a.until, a.over].every(Number.isFinite) && (a.state !== 'signed' || Number.isFinite(a.answered)) && Boolean(readTerms(world, a.terms))) && [mine.fares, mine.sold, mine.settled, mine.numbers].every((x) => x === undefined || (x && typeof x === 'object')) && Object.values(mine.fares ?? {}).every(real) && Object.values(mine.sold ?? {}).every((all) => Object.values(all).every((d) => [d.flights, d.seats, d.people, d.sales].every(real))) && Object.values(mine.settled ?? {}).every((all) => Array.isArray(all) && all.every((x) => [x.week, x.flown, x.missed].every(wholeUp) && [x.fees, x.missedFees].every(real) && (x.by === undefined || (Array.isArray(x.by) && x.by.every(wholeUp))) && (x.made === undefined || (Array.isArray(x.made) && x.made.every(isMade))))),
  // The fee is for the whole flight, whoever is on board.
  earns: (world, save, f) => { const c = f.contract && contractsOf(world, save).find((x) => x.ref === f.contract); return c ? { partners: f.fee ?? feeFor(world, c, f.from, f.to, f.plane && typeOf(world, f.plane)) } : null; },
  daily(world, save, at, out) {
    const mine = save.agreements, me = save.living?.me; if (!mine) return; const day = localAt(at, airportOf(world, save.airline.home).zone).day; if (me) { sellYesterday(world, save, mine, day - 1); settle(world, save, mine, out, day); if (contractsOf(world, save).some((c) => [c.first, c.last].some((d) => Math.abs(d - day) <= WEEK.length))) out.resell(); }
    for (const a of mine.list) if (a.from === me && standingOf(world, a, at) === 'late' && !mine.told.includes(a.ref)) { mine.told = [...mine.told, a.ref]; tell(out, 'late', a, me); }
  },
  // A contract that is on, or begins within a week, and has too few flights.
  notices(world, save, now) {
    const day = localAt(now, airportOf(world, save.airline.home).zone).day; return contractsOf(world, save).filter((c) => c.flies && day >= c.first - WEEK.length && day < c.last).flatMap((c) => { const plans = plansFor(world, save, c), short = shortOf(world, plans, c); if (!short) return []; const { ways, need, kind, at } = short, have = `${at ? 'will have' : 'have'} ${ways[0]} out and ${ways[1]} back${at ? ' once a new week starts' : plans.length > 1 ? ' until a new week starts' : ''}`; if (c.open) return [{ title: `Too Few Flights for ${airlineOf(world, c.other)?.name ?? 'Another Airline'}`, text: `You agreed ${need} return trips a week from ${placesIn(world, c.terms.airports)}, and ${have}.`, page: `contracts/${c.ref}` }]; const [from, to] = c.routes[0].route.map((x) => { const p = airportOf(world, x); return p.city || p.name; }), many = c.routes.length; return [{ title: `Too Few Flights for ${airlineOf(world, c.other)?.name ?? 'Another Airline'}`, text: many > 1 ? `You agreed ${need} return trips a week over ${many} routes${c.terms.least ? `, with at least ${c.terms.least} on each` : ''}. ${kind === 'least' ? 'Some routes have too few.' : `You ${have}.`}` : `You agreed ${need} a week each way between ${from} and ${to}, and ${have}.`, page: `contracts/${c.ref}` }]; });
  },
  tells: Object.fromEntries(Object.entries({
    offer: [(name) => `${name} Offers You a Contract`, (name, route) => `${name} has sent you an offer for ${route}. Read it and say yes or no.`],
    signed: [(name) => `${name} Said Yes`, (name, route) => `Your contract for ${route} is signed.`],
    declined: [(name) => `${name} Said No`, (name, route) => `${name} turned down your offer for ${route}. You can send another one.`],
    withdrawn: [(name) => `${name} Took Its Offer Back`, (name, route) => `The offer for ${route} is no longer open.`],
    notice: [(name) => `${name} Gave Notice`, (name, route) => `Your contract for ${route} is coming to an end.`],
    late: [(name) => `${name} Didn’t Answer`, (name, route) => `Your offer for ${route} has run out. You can send another one.`],
  }).map(([kind, [title, text]]) => [kind, (world, save, note) => {
    const name = airlineOf(world, note.airline)?.name ?? note.name ?? 'Another Airline', [from, to] = (note.route ?? []).map((x) => placeIn(world, x)); return { title: title(name), text: text(name, note.airports ? `routes from ${placesIn(world, note.airports)}` : `${from} to ${to}${note.others ? ` and ${note.others} more ${note.others === 1 ? 'route' : 'routes'}` : ''}`), page: `contracts/${note.agreement}`, agreement: note.agreement };
  }])),
};
const tell = (out, kind, a, me, name) => out.tell(kind, { agreement: a.ref, airline: otherOf(a, me), ...(isAnyRoute(a.terms) ? { airports: a.terms.airports } : { route: routesOf(a.terms)[0].route, ...(routesOf(a.terms).length > 1 && { others: routesOf(a.terms).length - 1 }) }), ...(name && { name }) });

// What the airline asks for its seats on others' flights, in percent of the usual fare, on a route it doesn't fly itself.
export function setFare(world, mine, out, id, percent) { const { least, most } = world.agreements.fare; if (!(percent >= least && percent <= most)) return { problem: { kind: 'fare' } }; mine.fares = { ...mine.fares, [id]: percent }; out.resell(); return {}; }

// Puts what was found online in place of what the airline had heard, and sends a message for everything the other side did.
export function learn(world, mine, out, found, me) {
  const had = new Map(mine.list.map((a) => [a.ref, a])), nameOf = (a) => airlineOf(world, otherOf(a, me))?.name;
  for (const a of found) {
    const was = had.get(a.ref), now = out.at, say = (kind) => tell(out, kind, a, me, nameOf(a));
    if (!was) { if (a.to === me && standingOf(world, a, now) === 'offered') say('offer'); continue; }
    if (was.state !== a.state) { if (a.from === me && ['signed', 'declined'].includes(a.state)) say(a.state); if (a.to === me && a.state === 'withdrawn') say('withdrawn'); }
    if (a.notice && !was.notice && a.by !== me) say('notice');
  }
  const signed = (list) => JSON.stringify(list.filter((a) => a.state === 'signed').map((a) => [a.ref, a.notice])), changed = signed(mine.list) !== signed(found); mine.list = found.map((a) => structuredClone(a)); mine.sold = inPlace(mine.sold, mine.list); mine.settled = inPlace(mine.settled, mine.list); if (mine.numbers) mine.numbers = inPlace(mine.numbers, mine.list); if (changed) out.resell(); mine.told = mine.told.filter((ref) => found.some((a) => a.ref === ref));
}

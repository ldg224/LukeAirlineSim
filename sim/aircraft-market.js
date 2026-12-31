// What aircraft cost: new ones from the maker, used ones on the market, and what one of yours is worth. The figures are in data/orders.json and data/aircraft-market.json.
import { equipmentOf, equipmentPrice } from './equipment.js';
import { curve, find } from './cabin.js';
import { chance } from './chance.js';
import { missingWorth } from './cabin-care.js';
import { quoteFitting, storeAfter, wearAfter } from './fitting.js';
import { factsWith, typeFacts, typeOf } from './fleet.js';
import { isLiving } from './living.js';
import { hoursApart, levelOf, newAt } from './market.js';
import { localAt } from './clock.js';
import { airportOf } from './demand.js';
import { isPromised } from './aircraft-deals.js';
const HOUR = 60 * 60 * 1000, DAY = 24 * HOUR;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n)), hundreds = (n) => Math.round(n / 100) * 100;
export const yearMs = (world) => world.orders.yearDays * DAY;
const weekMs = (world) => world.leases.rentEveryDays * DAY;
// The middle of a year, for when only the year is known.
const during = (world, year) => Date.UTC(year, world.orders.builtMonth);
export const marketOf = (world, type) => find(world.aircraftMarket.types, type);
export const ageOf = (world, built, at) => Math.max(0, (at - built) / yearMs(world));
// Can this type be ordered from its maker?
export const stillMade = (type) => !type.noLongerMade && !type.left;
// Types that have left the game can't be ordered, bought or found in a list. One the player already has keeps flying.
export const typesNow = (world) => world.aircraftTypes.types.filter((t) => !t.left);
// Sorts any list of types on a page: true for those in the game now, and for one that has left if the player still has it.
export function stillHere(world, save) { const have = new Set(save.fleet.map((plane) => typeOf(world, plane))), gone = new Set(world.aircraftTypes.types.filter((t) => t.left && !have.has(t.id)).map((t) => t.id)); return ({ id }) => !gone.has(id); }

// How good an aircraft is, from 0 to 1. It wears with age, and with the time since its last heavy check.
export function conditionOf({ orders: { wear, heavyCheck } }, body, years, sinceCheck) {
  return clamp(1 - (wear.age * years) / wear.fullYears - (wear.sinceCheck * sinceCheck) / heavyCheck[body], wear.worst, 1);
}
// What an aircraft would sell for between two companies, in whole hundreds of dollars.
export function valueOf(world, type, years, condition = 1) {
  const { orders: rules } = world, m = marketOf(world, type), { worst, best } = rules.conditionPrice, keeps = 1 + (m.keepsValue - 1) * clamp(years / rules.keepsShownBy, 0, 1);
  return hundreds(m.newPrice * curve(rules.valueByAge, years) * keeps * (years ? worst + (best - worst) * condition : 1));
}
// What a set of engines is worth at an age, going down like an aircraft does. And what they add to an aircraft whose own age is years: younger engines more, none (null) as much less as the usual ones are worth.
export function setWorth(world, type, years) {
  const { setShare, worthCheckedYears } = world.maintenance.engines, { newPrice } = marketOf(world, type); return hundreds(newPrice * setShare * (years ? Math.min(1, valueOf(world, type, years, conditionOf(world, find(world.aircraftTypes.types, type).body, years, worthCheckedYears)) / newPrice) : 1));
}
export const enginesAdd = (world, type, years, setYears) => (setYears === null ? 0 : setWorth(world, type, setYears)) - setWorth(world, type, years);
// A week's rent. Older aircraft are cheap to buy but cost more of their price to rent. times is for a shorter or longer lease.
export const rentOf = (world, type, value, years, times = 1) => hundreds((value * curve(world.orders.rentByAge, years) * marketOf(world, type).rentTimes * times * world.orders.monthsAYear * weekMs(world)) / yearMs(world));

// Where a used aircraft can be parked. Which one is picked goes by its place in this list, so adding to the list would move aircraft that are for sale now.
// From one day on it is everywhere, for every aircraft that comes up for sale after it.
export const parkingFor = (world, { runwayM }, day) => world.airports.filter((a) => (day >= Date.parse(world.orders.used.everywhereFrom) / DAY || world.orders.used.parkedIn.includes(a.country)) && world.orders.used.airportSizes.includes(a.size) && a.runways.some((r) => r.lengthM >= runwayM));
// The used aircraft offered on one day. Nothing about them is saved: each place on the market fills again by itself, so the same airline always sees the same aircraft on the same day.
let kept = null;
function listed(world, seed, day) {
  if (kept?.world === world && kept.seed === seed && kept.day === day) return kept.list;
  const { used, lessors, heavyCheck } = world.orders, changed = world.maintenance.engines.used, between = ([from, to], share) => from + (to - from) * share, years = yearMs(world), list = [];
  for (const { id: type, listings, engines } of world.aircraftMarket.types) {
    const facts = find(world.aircraftTypes.types, type), { body } = facts, cabins = world.cabin.starts.filter((s) => s.aircraft === type), places = parkingFor(world, facts, day);
    if (!facts.inService || facts.left || !cabins.length) continue;
    for (let place = 0; place < listings; place++) {
      const luck = (what) => chance(`${seed}:used:${type}:${place}:${what}`, world.chance), days = Math.round(between(used.listedDays, luck('days'))), early = Math.floor(days * luck('start')), turn = Math.floor((day + early) / days), from = turn * days - early, since = from * DAY;
      const roll = (what) => luck(`${turn}:${what}`), pick = (list_, what) => list_[Math.floor(roll(what) * list_.length)];
      const oldest = Math.min(used.oldestYears, ageOf(world, during(world, facts.inService), since)), youngest = Math.max(used.youngestYears, facts.noLongerMade ? ageOf(world, during(world, facts.noLongerMade), since) : 0); if (oldest < youngest) continue;
      const age = between([youngest, oldest], roll('age')), hours = Math.round(age * used.hoursAYear[body] * between(used.hoursTimes, roll('hours'))), checked = Math.min(age, heavyCheck[body] * roll('check')), newer = age >= changed.changedFrom && roll('set') >= changed.firstShare ? age * between(changed.ages, roll('set-age')) : null;
      list.push({ id: `${type}.${place}.${turn}`, type, built: Math.round(since - age * years), hours, cycles: Math.round(hours / (used.hoursAFlight[body] * between(used.flightTimes, roll('flights')))), checkedAt: Math.round(since - checked * years), engines: pick(engines, 'engines'), ...(newer === null ? {} : { engineBuilt: Math.round(since - newer * years) }), at: pick(places, 'at').iata, lessor: pick(lessors, 'lessor'), came: pick(cabins, 'cabin').id, until: (from + days) * DAY });
    }
  }
  kept = { world, seed, day, list }; return list;
}
// Every used aircraft for sale or lease now, with its price and what it is like. After The Great Reset that is the short list in the save (sim/market.js).
export function usedOn(world, save, at) {
  if (isLiving(save)) return save.market.list.map((x) => pricesNow(world, x, at));
  const day = Math.floor(at / DAY), taken = new Set(save.orders.taken);
  return listed(world, save.seed, day).filter((x) => !taken.has(x.id)).map((x) => priced(world, x, at));
}
function priced(world, x, at) {
  const facts = factsWith(world, x), years = ageOf(world, x.built, at), cycle = world.orders.heavyCheck[facts.body], checkedAt = x.checkedAt ?? at - (years % cycle) * yearMs(world), condition = conditionOf(world, facts.body, years, ageOf(world, checkedAt, at)), plain = valueOf(world, x.type, years, condition), engineYears = ageOf(world, x.engineBuilt ?? x.built, at), engineAdds = enginesAdd(world, x.type, years, engineYears);
  // Younger engines come with an aircraft you buy. On a lease they belong to its owner, so the rent is the same.
  return { ...x, checkedAt, facts, years, condition, engineYears, engineAdds, value: plain + engineAdds, weekly: rentOf(world, x.type, plain, years), checkDue: checkedAt + cycle * yearMs(world) };
}
// The same for one from the short list. Its rent and price are the ones it was listed with, and its engines come as { make, built, hours, first }.
export function pricesNow(world, x, at) {
  const { engines, weekly, value } = x, { years, depositWeeks } = world.market.rent; return { ...priced(world, { ...x, engines: engines.make, ...(engines.first ? {} : { engineBuilt: engines.built }) }, at), weekly, value, terms: [{ years, times: 1, depositWeeks, weekly, deposit: weekly * depositWeeks }] };
}
// The three ways to lease a used aircraft: short and dear, or long and cheap with a bigger deposit. After The Great Reset there is one: a year, and then the rent is set again.
export const usedTerms = (world, x) => x.terms ?? world.orders.leaseUsed.terms.map((t) => { const weekly = hundreds(x.weekly * t.times); return { ...t, weekly, deposit: weekly * t.depositWeeks }; });

// What a rent comes to over some years.
export const rentOver = (world, weekly, years) => Math.round((weekly * years * yearMs(world)) / weekMs(world));
// Every cent of one order for new aircraft. finance is 'lease' or 'buy', and years only counts for a lease.
// store is the airline's stored seats: each aircraft uses what the ones before it left. cabins has the fitting of each aircraft, and leaves is the storage afterwards.
// level is how dear aircraft are after The Great Reset (levelNow), when a new one's rent is set for a year like any other.
// winglets and tanks are fitted by the maker, so they cost the same as in a workshop but take no extra days.
export function newQuote(world, { type, count, finance, years, design, winglets = false, tanks = 0, level = null }, store = []) {
  const rules = world.orders, [, off = 0] = rules.discounts.filter(([from]) => count >= from).at(-1) ?? [], listPrice = marketOf(world, type).newPrice, usual = hundreds(listPrice * (1 - off)), now = level === null ? null : newAt(world, type, usual, level), price = level === null ? listPrice : newAt(world, type, listPrice, level).price, each = now?.price ?? usual;
  const weekly = finance === 'lease' ? now?.weekly ?? rentOf(world, type, each, 0, curve(rules.leaseNew.byYears, years)) : 0, deposit = weekly * (now ? world.market.rent : rules.leaseNew).depositWeeks, cabins = []; let leaves = store;
  for (let i = 0; design && i < count; i++) { const job = quoteFitting(world, leaves, null, design, {}); cabins.push({ ...job, wear: wearAfter(leaves, job, 0) }); leaves = storeAfter(leaves, job); }
  const add = (value) => cabins.reduce((n, job) => n + value(job), 0), fitting = add((job) => job.total), equipment = equipmentPrice(world, type, equipmentOf({}), { winglets, tanks }).cost;
  return { price, off, each, weekly, deposit, cabins, leaves, fitting, equipment, saved: add((job) => job.saved), stored: add((job) => job.seats.reduce((n, s) => n + s.stored, 0)), dueNow: ((weekly ? deposit : each) + equipment) * count + fitting, whole: weekly ? rentOver(world, weekly, years) : 0 };
}
// When the next aircraft of a type would be handed over. A few are ready at once, then the maker sends one every so many hours. line is when the maker catches up with what was ordered.
export function deliveriesOf(world, save, type, count, at) {
  const { readyAtOnce } = world.orders, gap = hoursApart(world, type) * HOUR; let line = Math.max(at, save.orders.line[type] ?? 0);
  const days = Array.from({ length: count }, () => { const due = Math.max(at, line - (readyAtOnce - 1) * gap); line += gap; return due; });
  return { days, line, gapHours: gap / HOUR };
}
// How many could be handed over straight away.
export const readyNow = (world, save, type, at) => deliveriesOf(world, save, type, world.orders.readyAtOnce, at).days.filter((due) => due <= at).length;

// How dear new aircraft are for an airline now, for newQuote.
export const levelNow = (world, save) => (isLiving(save) ? levelOf(world, save) : null);

// What giving up one of your aircraft would mean: sell one you own, or hand back one you lease.
export function leavingOf(world, save, plane, at) {
  const rules = world.orders, facts = typeFacts(world, plane.type ?? world.leases.offers.find((o) => o.id === plane.offer).type), flying = save.flights.some((f) => f.aircraft === plane.id && f.left && !f.landed), state = stateOf(world, plane, at);
  const base = { ...state, flying, booked: save.flights.filter((f) => f.aircraft === plane.id && f.seats && !f.left).length };
  // Never more than was paid for it, or a big order at a lower price could be sold on for a profit.
  // Engines are counted by their own age. bought.engines is what they added to the price. Seats that were taken out come off it.
  if (plane.bought) { const care = save.maintenance?.planes[plane.id], own = care?.out?.set ?? care?.set, adds = own || care?.bare ? enginesAdd(world, facts.type, state.years, own ? ageOf(world, own.built, at) : null) : 0, value = Math.min(valueOf(world, facts.type, state.years, state.condition), plane.bought.price - (plane.bought.engines ?? 0)) + adds, gone = missingWorth(world, save, plane.id); return { ...base, kind: 'sell', value: Math.max(0, value - gone), amount: Math.max(0, hundreds(value * rules.sellingShare) - gone) }; }
  // A rent that is set again every year only ties the airline for the first one.
  const until = plane.lease?.yearly ? plane.leasedAt + plane.lease.years * yearMs(world) : leaseEnd(world, plane), weeksLeft = Math.max(0, Math.ceil((until - at) / weekMs(world))), fee = Math.min(weeksLeft, rules.breakWeeks) * plane.weekly;
  return { ...base, kind: 'return', until, weeksLeft, fee, amount: plane.deposit - fee };
}
// The end of a lease. The first four aircraft kept their lease length in their listing.
export const leaseEnd = (world, plane) => plane.lease?.until ?? plane.leasedAt + world.leases.offers.find((o) => o.id === plane.offer).years * yearMs(world);
// How old and how good one of your aircraft is.
export function stateOf(world, plane, at) {
  const offer = world.leases.offers.find((o) => o.id === plane.offer), facts = typeFacts(world, plane.type ?? offer.type), built = plane.built ?? during(world, offer.built), years = ageOf(world, built, at), cycle = world.orders.heavyCheck[facts.body];
  const checkedAt = plane.checkedAt ?? plane.leasedAt - (ageOf(world, built, plane.leasedAt) % cycle) * yearMs(world), condition = conditionOf(world, facts.body, years, ageOf(world, checkedAt, at));
  return { built, years, condition, checkedAt, checkDue: checkedAt + cycle * yearMs(world) };
}
// Is one of the player's aircraft up for sale: on the Used Market, in an auction from before The Great Reset, or offered to another player?
export const forSale = (save, aircraft) => Boolean(save.market?.list.some((x) => x.aircraft === aircraft) || save.auctions?.selling.some((s) => s.aircraft === aircraft) || (save.deals?.list.length && isPromised(save, save.fleet.find((p) => p.id === aircraft))));

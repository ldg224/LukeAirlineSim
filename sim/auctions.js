// Aircraft auctions: what is up for sale, who bids and what the price is at any moment. Nothing about the other bidders is saved. It all comes from the airline's own luck, so it is the same whether the game is open or closed.
// Everyone says the most they would pay, and the game bids for them only as far as it has to. So the winner pays one raise more than the next highest, and being there at the end makes no difference.
import { leavingOf, usedOn } from './aircraft-market.js';
import { airlinesIn, typeOf } from './airlines.js';
import { chance } from './chance.js';
import { DAY, localAt, momentOf } from './clock.js';
import { airportOf } from './demand.js';

const between = ([from, to], share) => from + (to - from) * share, zoneOf = (world, save) => airportOf(world, save.airline.home).zone, lots = new Map();
export const dayAt = (world, save, ms) => localAt(ms, zoneOf(world, save)).day;
export const midnight = (world, save, day) => momentOf(day, 0, zoneOf(world, save));
export const raiseOf = (world, worth) => { const { share, roundTo } = world.auctions.raise; return Math.max(roundTo, Math.round((worth * share) / roundTo) * roundTo); };

// The airlines that want one aircraft: { airline, most, at }. Ones that already fly the type come first, then ones with others its size.
function rivalsFor(world, name, type, worth, kind, from, until) {
  const luck = (what) => chance(`${name}:${what}`, world.chance), raise = raiseOf(world, worth), { body } = typeOf(world, type), rules = world.auctions, [least, most] = rules.bidders[kind], count = least + Math.floor(luck('count') * (most - least + 1)), keen = (x) => (x.types.includes(type) ? 1 : 0) + luck(x.id);
  const near = airlinesIn(world).filter((x) => x.types.some((t) => t === type || typeOf(world, t).body === body)).sort((a, b) => keen(b) - keen(a) || (a.id < b.id ? -1 : 1));
  return near.slice(0, count).map((x) => ({ airline: x.id, most: Math.round((worth * between(rules.pays[kind], luck(`${x.id}:most`))) / raise) * raise, at: Math.round(between([from, until], luck(`${x.id}:at`))) }));
}

// Where the bidding stands at one moment: { price, bidders, leader, next }. leader is an airline, 'you' or null, and next is the least a new bid can be.
export function standing({ start, raise, rivals }, yours, at) {
  const list = [...rivals.filter((r) => r.at <= at && r.most >= start), ...(yours && yours.at <= at ? [{ airline: 'you', most: yours.most, at: yours.at }] : [])].sort((a, b) => b.most - a.most || a.at - b.at), [top, second] = list;
  const price = second ? Math.min(top.most, second.most + raise) : start; return { price, bidders: list.length, leader: top?.airline ?? null, next: top ? price + raise : start };
}

// The aircraft in one place of the auction on one day. Each place fills again by itself when an auction closes.
export function lotAt(world, save, place, day) {
  const rules = world.auctions, seed = `${save.seed}:auction`, luck = (what) => chance(`${seed}:${place}:${what}`, world.chance), [least, most] = rules.days, days = least + Math.floor(luck('days') * (most - least + 1)), turn = Math.floor((day + Math.floor(luck('start') * days)) / days), from = turn * days - Math.floor(luck('start') * days), until = from + days, id = `${place}.${turn}`, key = `${seed}|${save.airline.home}|${id}`;
  if (!lots.has(world)) lots.set(world, new Map()); const kept = lots.get(world); if (kept.has(key)) return kept.get(key);
  const opens = midnight(world, save, from), closes = midnight(world, save, until), all = usedOn(world, { ...save, seed, orders: { ...save.orders, taken: [] } }, from * DAY).filter((x) => !x.offer), x = all[Math.floor(((place + chance(`${seed}:${id}:which`, world.chance)) / rules.lots) * all.length)], raise = raiseOf(world, x.value);
  const lot = { ...x, id, place, from, until, opens, closes, raise, start: Math.round((x.value * rules.startShare) / raise) * raise, rivals: rivalsFor(world, `${seed}:${id}`, x.type, x.value, 'buying', opens, closes) }; kept.set(key, lot); return lot;
}
export const openLots = (world, save, now) => { const day = dayAt(world, save, now); return Array.from({ length: world.auctions.lots }, (_, place) => lotAt(world, save, place, day)); };
export const lotOf = (world, save, id, now) => openLots(world, save, now).find((x) => x.id === id) ?? null;
export const bidOn = (save, id) => save.auctions.bids.find((b) => b.id === id) ?? null;

// What other airlines think one of yours is worth. leavingOf makes sure that is never more than you paid, so buying cheap and selling on can't make money.
export const worthToOthers = (world, save, plane, at) => leavingOf(world, save, plane, at).value;
// One of your own, put up for sale: { aircraft, lowest, worth, from, until, at }, with what a bidder needs to know.
export function saleOf(world, save, sale) {
  const plane = save.fleet.find((a) => a.id === sale.aircraft), type = plane.type ?? world.leases.offers.find((o) => o.id === plane.offer).type, closes = midnight(world, save, sale.until);
  return { ...sale, plane, type, closes, start: sale.lowest, raise: raiseOf(world, sale.worth), rivals: rivalsFor(world, `${save.seed}:sale:${sale.aircraft}:${sale.from}`, type, sale.worth, 'selling', sale.at, sale.at + world.auctions.hearDays * DAY) };
}
// Why an aircraft can't be put up for sale, or null.
export function notForSale(world, save, plane, now) {
  if (!plane.bought) return { kind: 'leased' }; if (save.auctions.selling.some((s) => s.aircraft === plane.id)) return { kind: 'selling' };
  const again = (save.auctions.tried[plane.id] ?? -Infinity) + world.auctions.againDays; if (dayAt(world, save, now) < again) return { kind: 'again', day: again };
  return save.timetables.some((t) => t.aircraft === plane.id && t.legs.length) || save.flights.some((f) => f.aircraft === plane.id && !f.landed) ? { kind: 'busy' } : null;
}

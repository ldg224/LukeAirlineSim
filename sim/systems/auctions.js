// Bidding for aircraft and selling your own at auction. How the bidding works is in sim/auctions.js. What this can plug into is listed at the top of sim/systems.js.
// save.auctions is { bids, selling, tried }. A bid is { id, place, from, until, most, at }: most is the most the player would pay. selling is explained at saleOf in sim/auctions.js. tried is the day each aircraft last failed to sell.
// A message keeps its own id, at, system and kind, so details never use those names, or the save can't be opened again.
import { find } from '../cabin.js';
import { airlineOf, typeOf } from '../airlines.js';
import { bidOn, dayAt, lotAt, lotOf, midnight, notForSale, saleOf, standing, worthToOthers } from '../auctions.js';
import { airportOf } from '../demand.js';
import { nextLetters, planeFrom } from './orders.js';

const add = (list, of) => list.reduce((sum, x) => sum + of(x), 0), whole = (...list) => list.every(Number.isFinite), who = (world, id) => airlineOf(world, id)?.name ?? '';
// The most the player's bids could cost together.
export const promised = (save, but) => add(save.auctions.bids.filter((b) => b.id !== but), (b) => b.most);

function handOver(world, save, lot, price, at) {
  const { id: _, ...cabin } = structuredClone(find(world.cabin.starts, lot.came)), plane = { id: save.nextAircraftId++, ...planeFrom(lot), cabin, registration: world.registrations.prefixes[airportOf(world, save.airline.home).country] + nextLetters(world, save), leasedAt: at, at: lot.at, weekly: 0, deposit: 0, bought: { price } };
  save.fleet = [...save.fleet, plane]; return plane;
}
function closeBid(world, save, bid, at, out) {
  const lot = lotAt(world, save, bid.place, bid.from), end = standing(lot, bid, lot.closes), about = { type: lot.type, price: end.price };
  if (end.leader !== 'you') { out.tell('lost', { ...about, winner: end.leader, most: bid.most }); return; }
  if (!out.canPay(end.price)) { out.tell('no-money', about); return; }
  const plane = handOver(world, save, lot, end.price, at); out.pay('aircraft-bought', end.price, { aircraft: plane.id }); out.tell('won', { ...about, aircraft: plane.id, registration: plane.registration, place: lot.at });
}
function closeSale(world, save, sale, out) {
  const plane = save.fleet.find((a) => a.id === sale.aircraft); if (!plane) return; const lot = saleOf(world, save, sale), end = standing(lot, null, lot.closes), about = { registration: plane.registration, aircraft: plane.id };
  if (!end.leader) { save.auctions.tried = { ...save.auctions.tried, [plane.id]: out.day0 }; out.tell('unsold', about); return; }
  const fee = Math.round(end.price * world.auctions.sellerFee), gets = end.price - fee; save.fleet = save.fleet.filter((a) => a !== plane); if (plane.offer) save.orders.taken = [...save.orders.taken, plane.offer];
  out.receive('aircraft-sold', gets, { ...about, cost: plane.bought.price, boughtAt: plane.leasedAt }); out.tell('sold', { ...about, price: end.price, gets, winner: end.leader });
}

export const auctions = {
  data: ['auctions'],
  fill: (world, save, mine) => ({ bids: [], selling: [], tried: {}, ...mine }),
  usable: (world, mine) => [mine.bids, mine.selling].every((x) => x === undefined || Array.isArray(x)) && (mine.bids ?? []).every((b) => typeof b.id === 'string' && whole(b.place, b.from, b.until, b.most, b.at) && b.place >= 0 && b.place < world.auctions.lots) && (mine.selling ?? []).every((s) => whole(s.aircraft, s.lowest, s.worth, s.from, s.until, s.at)),
  daily(world, save, at, out) {
    const mine = (save.auctions ??= auctions.fill(world, save)), today = dayAt(world, save, at), over = (x) => x.until <= today, bids = mine.bids.filter(over), sales = mine.selling.filter(over); mine.bids = mine.bids.filter((x) => !over(x)); mine.selling = mine.selling.filter((x) => !over(x) && save.fleet.some((a) => a.id === x.aircraft));
    for (const b of bids) closeBid(world, save, b, at, out); for (const s of sales) closeSale(world, save, s, { ...out, day0: today });
    mine.tried = Object.fromEntries(Object.entries(mine.tried).filter(([, day]) => today < day + world.auctions.againDays));
    for (const b of mine.bids) if (!b.told) { const lot = lotAt(world, save, b.place, b.from), now = standing(lot, b, at); if (now.leader !== 'you') { b.told = true; out.tell('outbid', { lot: b.id, type: lot.type, price: now.price, most: b.most }); } }
  },
  problems: (world, save, { aircraft, legs }) => (legs.length && save.auctions?.selling.some((s) => s.aircraft === aircraft) ? [{ title: 'Up for Auction', text: 'This aircraft can\'t fly until its auction is over.' }] : []),
  tells: {
    won: (world, save, note, fmt) => ({ title: 'You Won the Auction', text: `The ${typeOf(world, note.type).name} is yours for ${fmt.money(note.price)}. It is called ${note.registration}, and is waiting at ${airportOf(world, note.place).city}.`, page: `aircraft/${note.aircraft}` }),
    lost: (world, save, note, fmt) => ({ title: 'Auction Lost', text: `${who(world, note.winner)} won the ${typeOf(world, note.type).name} for ${fmt.money(note.price)}. The most you would pay was ${fmt.money(note.most)}.`, page: 'used-market/auctions' }),
    outbid: (world, save, note, fmt) => ({ title: 'You Have Been Outbid', text: `The ${typeOf(world, note.type).name} is now at ${fmt.money(note.price)}, and the most you would pay is ${fmt.money(note.most)}.`, page: `used-market/auctions/${note.lot}` }),
    'no-money': (world, save, note, fmt) => ({ title: 'You Couldn\'t Pay', text: `You won the ${typeOf(world, note.type).name} for ${fmt.money(note.price)}, but didn't have the cash. It went to someone else.`, page: 'used-market/auctions' }),
    sold: (world, save, note, fmt) => ({ title: `${note.registration} Is Sold`, text: `${who(world, note.winner)} paid ${fmt.money(note.price)}. You got ${fmt.money(note.gets)} after the auction's fee.`, page: 'aircraft' }),
    unsold: (world, save, note) => ({ title: `${note.registration} Didn't Sell`, text: 'Nobody reached your lowest price. It is still yours, and can fly again.', page: `aircraft/${note.aircraft}` }),
  },
};

// For ctx.act('auctions', ...). A bid can only go up, and all of them together can't be more than there is in the bank.
export function placeBid(world, save, mine, out, id, most, now) {
  const lot = lotOf(world, save, id, now), old = bidOn(save, id); if (!lot) return { problem: { kind: 'closed' } }; if (save.sisters?.others.some((s) => s.bids.includes(id))) return { problem: { kind: 'sister' } };
  const at = standing(lot, old, now), least = old ? Math.max(old.most + 1, at.leader === 'you' ? 0 : at.next) : at.next; if (!Number.isInteger(most) || most < least) return { problem: { kind: 'low', least } };
  const all = promised(save, id) + most; if (!out.canPay(all)) return { problem: { kind: 'cash', short: all - save.cash } };
  // Raising a bid keeps its place in time, so it never costs more than it has to.
  const { told: _, ...kept } = old ?? { at: now }, bid = { ...kept, id, place: lot.place, from: lot.from, until: lot.until, most }; mine.bids = [...mine.bids.filter((b) => b !== old && b.id !== id), bid]; return { now: standing(lot, bid, now) };
}
export function putUp(world, save, mine, out, aircraft, lowest, days, now) {
  const plane = save.fleet.find((a) => a.id === aircraft), no = plane ? notForSale(world, save, plane, now) : { kind: 'gone' }; if (no) return { problem: no };
  const worth = worthToOthers(world, save, plane, now); if (!Number.isInteger(lowest) || lowest <= 0 || !world.auctions.sellDays.includes(days)) return { problem: { kind: 'low', least: 1 } };
  const from = dayAt(world, save, now), sale = { aircraft, lowest, worth, from, until: from + days + 1, at: now }; mine.selling = [...mine.selling, sale]; return { closes: midnight(world, save, sale.until) };
}
// Until somebody has bid, the player can change their mind.
export function takeBack(world, save, mine, aircraft, now) {
  const sale = mine.selling.find((s) => s.aircraft === aircraft); if (!sale) return { problem: { kind: 'gone' } }; if (standing(saleOf(world, save, sale), null, now).leader) return { problem: { kind: 'bids' } };
  mine.selling = mine.selling.filter((s) => s !== sale); mine.tried = { ...mine.tried, [aircraft]: dayAt(world, save, now) }; return {};
}

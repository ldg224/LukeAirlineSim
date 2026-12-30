// The Used Market after The Great Reset, from the player's side: taking an aircraft, making offers and selling your own, and what happens to the list each midnight. The rules every airline shares are in sim/market.js. What this can plug into is listed at the top of sim/systems.js.
// An airline from before the reset has no save.market, and buys the way it always did (sim/systems/orders.js and auctions.js).
import { hasNoSeats } from '../cabin-care.js';
import { ageOf, forSale, leaseEnd, leavingOf, pricesNow, stateOf, yearMs } from '../aircraft-market.js';
import { airlineOf } from '../airlines.js';
import { find } from '../cabin.js';
import { WEEK, localAt } from '../clock.js';
import { airportOf } from '../demand.js';
import { enginesOn } from '../engines.js';
import { typeFacts, typeOf } from '../fleet.js';
import { firstPicks, airlinesNow, giveTo, isLiving } from '../living.js';
import { YOU, add, brandNew, bringBack, cantTake, closeOf, closesOn, comeBack, depositOf, firstList, handOver, isFirstWeek, listingOf, priceLike, putUp, recordOf, rentAgain, settle, startOfDay, takeListed, takeOff } from '../market.js';
import { inShared } from '../living-skies.js';
import { isPromised, rentedUnder } from '../aircraft-deals.js';
import { giveBack, refresh } from '../shared-market.js';
import { liveryOf } from './brand.js';
import { giveUp } from './orders.js';
import { fitCabin } from './seats.js';

export const today = (world, save, now) => localAt(now, airportOf(world, save.airline.home).zone).day;
const whole = (...list) => list.every(Number.isFinite), named = (world, id) => airlineOf(world, id)?.name ?? '';

// One of the player's aircraft as every airline keeps one.
export function recordFrom(world, save, plane, at) {
  const type = typeOf(world, plane), { built, checkedAt } = stateOf(world, plane, at), set = enginesOn(world, save, plane) ?? {}, came = plane.came ?? world.cabin.starts.find((s) => s.aircraft === type).id;
  return recordOf({ ...plane, type, built, checkedAt, came, engines: { make: set.make ?? plane.engines, built: set.built ?? built, hours: Math.round(set.hours ?? plane.hours), first: set.first ?? !plane.engineBuilt }, ...(plane.wears === undefined ? { livery: liveryOf(save, plane.id) ? YOU : null, design: liveryOf(save, plane.id)?.id } : { livery: plane.wears, design: plane.wearsDesign }) });
}
function begin(world, save) {
  const day = save.living.began, live = { ...save, market: { list: [], next: 1, offers: [], results: [], first: {}, slot: 0, lines: {}, makers: [], short: 0 } };
  if (inShared(save)) refresh(world, live, save.foundedAt); else firstList(world, live, day); bringBack(world, live, { airline: YOU, home: save.airline.home, day }); live.market.short = 0; return live.market;
}

// It becomes one of the player's. deal is { kind, amount, design }.
function joins(world, save, out, x, { kind, amount, design }, now) {
  const buys = kind === 'buy', { id: _, ...first } = structuredClone(find(world.cabin.starts, x.came)), cabin = x.cabin ? structuredClone(x.cabin) : buys ? first : null, { yearDays: __, lessors } = world.orders, { years } = world.market.rent;
  const plane = { id: save.nextAircraftId++, type: x.type, came: x.came, built: x.built, checkedAt: x.checkedAt, hours: x.hours, cycles: x.cycles, engines: x.engines.make, ...(x.engines.first ? {} : { engineBuilt: x.engines.built }), ...(cabin ? { cabin } : {}), registration: x.registration, wears: x.livery, ...(x.design ? { wearsDesign: x.design } : {}), past: x.past, leasedAt: now, at: x.at, ...(buys ? { weekly: 0, deposit: 0, bought: { price: amount, engines: pricesNow(world, x, now).engineAdds } } : { weekly: amount, deposit: depositOf(world, amount), lease: { until: Math.round(now + years * yearMs(world)), years, yearly: true, lessor: lessors[Number(x.id) % lessors.length] } }) };
  save.fleet = [...save.fleet, plane]; out.pay(buys ? 'aircraft-bought' : 'deposits', buys ? amount : plane.deposit, { aircraft: plane.id });
  const fitted = design ? !fitCabin(world, save, out, plane.id, design, now).problem : null; return { plane, fitted };
}
export const dueNow = (world, { kind, amount }) => (kind === 'buy' ? amount : depositOf(world, amount));

// One round of offers, as it closes. ask is where the others' offers come from.
export function round(world, save, at, day, out, ask) {
  const mine = save.market, list = settle(world, save, day, (x, offer) => out.canPay(dueNow(world, offer)), ask);
  for (const { listing: x, winner, offers, short } of list) {
    const yours = offers.find((o) => o.airline === YOU), about = { listing: x.id, registration: x.registration, type: x.type }; if (!offers.length) { x.free = true; continue; }
    if (winner) mine.results = [{ day, ...about, listed: x.weekly, level: winner.level, winner: { airline: winner.airline, kind: winner.kind, amount: winner.amount }, offers: offers.length, yours: yours ? { kind: yours.kind, amount: yours.amount } : null }, ...mine.results].slice(0, world.market.keepResults);
    if (winner?.airline === YOU) { handOver(world, save, x, YOU, day); const { plane, fitted } = joins(world, save, out, x, winner, at); out.tell('won', { ...about, aircraft: plane.id, place: x.at, deal: winner.kind, amount: winner.amount, ...(fitted === false ? { unfitted: true } : {}) }); continue; }
    if (yours) out.tell(short ? 'no-money' : 'lost', { ...about, deal: yours.kind, amount: yours.amount, winner: winner?.airline ?? null, theirs: winner?.amount ?? null });
    if (winner && x.by === YOU) sold(world, save, x, winner, at, day, out); else if (winner) { handOver(world, save, x, winner.airline, day); giveTo(world, save, winner.airline, { ...recordOf(x), weekly: winner.amount, at: x.at }, day); }
  }
  mine.offers = [];
}
function sold(world, save, x, winner, at, day, out) {
  const plane = save.fleet.find((a) => a.id === x.aircraft), price = priceLike(world, x, winner.amount), gets = price - Math.round(price * world.market.sellerFee); handOver(world, save, x, winner.airline, day); save.fleet = save.fleet.filter((a) => a !== plane);
  out.receive('aircraft-sold', gets, { registration: x.registration, aircraft: plane.id, cost: plane.bought.price, boughtAt: plane.leasedAt }); out.tell('sold', { registration: x.registration, winner: winner.airline, price, gets });
  giveTo(world, save, winner.airline, { ...recordOf(x), past: [...x.past, { airline: YOU, until: at }], weekly: winner.amount, at: x.at }, day);
}

export const market = {
  data: ['market', 'reset', 'old-airlines'],
  // One from before real players shared a list gets the shared one.
  fill(world, save, mine) { if (!isLiving(save)) return undefined; if (!mine) return begin(world, save); if (!inShared(save) || mine.shared === world.market.shared.list) return mine; const next = { ...save, market: structuredClone(mine) }; refresh(world, next, save.advancedTo); return next.market; },
  usable: (world, mine) => [mine.list, mine.offers, mine.results, mine.makers, mine.taken ?? [], mine.took ?? [], mine.gave ?? [], mine.given ?? []].every(Array.isArray) && whole(mine.next, mine.slot, mine.short) && mine.list.every((x) => typeof x.id === 'string' && whole(x.day, x.weekly, x.value, x.built, x.checkedAt, x.hours, x.cycles) && typeof x.registration === 'string' && world.aircraftTypes.types.some((t) => t.id === x.type) && world.cabin.starts.some((s) => s.id === x.came) && world.airports.some((a) => a.iata === x.at) && Number.isFinite(x.engines?.built) && Array.isArray(x.past) && typeof x.because?.id === 'string') && mine.offers.every((o) => typeof o.listing === 'string' && whole(o.amount)),
  // One that is going back flies nothing more once it is down.
  grounded: (world, save, plane) => Boolean(plane.goesBack),
  holds: (world, save, plane, flight) => (plane.goesBack ? { until: flight.leavesAt + yearMs(world), why: world.market.goesBack.why } : null),
  daily(world, save, at, out) {
    if (!isLiving(save)) return; leaveNow(world, save, at, out); const mine = save.market, day = today(world, save, at), gone = (x) => day >= x.day + world.market.daysForSale;
    // The player's stay held until their first aircraft. A hold for anybody else runs out.
    for (const x of mine.list) if (x.held && x.held.airline !== YOU && x.held.until <= day) x.held = null;
    if (inShared(save)) refresh(world, save, at);
    else if (isFirstWeek(world, save, day)) for (const { airline, listing } of firstPicks(world, save, day)) takeListed(world, save, { id: listing, airline, day });
    else if (closesOn(world, day)) round(world, save, at, day, out);
    for (const x of mine.list.filter((y) => gone(y) && !y.held)) { takeOff(save, x.id); if (x.by === YOU) out.tell('unsold', { registration: x.registration, aircraft: x.aircraft }); }
    if (!inShared(save)) comeBack(world, save, day);
    for (const m of mine.makers.filter((y) => y.dueDay <= day)) {
      mine.makers = mine.makers.filter((y) => y !== m); const there = airlinesNow(world, save).includes(m.airline), { home } = airlineOf(world, m.airline), aircraft = { ...brandNew(world, save, m.type, home, day, `new:${m.airline}:${day}:${mine.makers.length}`), livery: m.airline };
      if (there) giveTo(world, save, m.airline, { ...aircraft, weekly: m.weekly, at: home }, day); else add(world, save, { ...aircraft, livery: null }, { at: home, day, because: { id: 'not-collected', facts: { airline: m.airline } } });
    }
    for (const plane of save.fleet) if (plane.lease?.yearly && leaseEnd(world, plane) <= at) {
      const was = plane.weekly; plane.weekly = rentAgain(world, save, recordFrom(world, save, plane, at), was, at); plane.lease = { ...plane.lease, until: Math.round(plane.lease.until + world.market.rent.years * yearMs(world)) }; if (plane.weekly < was) out.tell('rent-set', { aircraft: plane.id, registration: plane.registration, was, weekly: plane.weekly });
    }
  },
  problems: (world, save, { aircraft, legs }) => (!legs.length ? [] : isPromised(save, save.fleet.find((a) => a.id === aircraft)) ? [{ title: 'Offered to Another Airline', text: 'This aircraft can\'t fly until they answer, or you take the offer back.' }] : forSale(save, aircraft) ? [{ title: 'For Sale', text: 'This aircraft can\'t fly while it is on the Used Market.' }] : save.fleet.find((a) => a.id === aircraft)?.goesBack ? [{ title: 'Leaving', text: 'This aircraft leaves your airline at midnight.' }] : []),
  tells: {
    won: (world, save, note, fmt) => ({ title: `${note.registration} Is Yours`, text: `Yours was the best offer for the ${typeFacts(world, note.type).name}: ${fmt.money(note.amount)}${note.deal === 'buy' ? '' : ' a week'}. It is waiting at ${airportOf(world, note.place).city}.${note.unfitted ? ' There wasn\'t enough cash left for its new cabin.' : ''}`, page: `aircraft/${note.aircraft}` }),
    lost: (world, save, note, fmt) => ({ title: `${note.registration} Went to ${named(world, note.winner)}`, text: `They offered ${fmt.money(note.theirs)} a week for the ${typeFacts(world, note.type).name}. You offered ${fmt.money(note.amount)}${note.deal === 'buy' ? ' to buy it' : ' a week'}.`, page: 'used-market' }),
    'no-money': (world, save, note, fmt) => ({ title: 'You Couldn\'t Pay', text: `Yours was the best offer for ${note.registration}, ${fmt.money(note.amount)}${note.deal === 'buy' ? '' : ' a week'}, but there wasn't enough cash that night.`, page: 'used-market' }),
    sold: (world, save, note, fmt) => ({ title: `${note.registration} Is Sold`, text: `${named(world, note.winner)} has it now. It sold for ${fmt.money(note.price)}, and you got ${fmt.money(note.gets)} after the fee.`, page: 'aircraft' }),
    unsold: (world, save, note) => ({ title: `${note.registration} Didn't Sell`, text: 'No airline made an offer. It is still yours, and can fly again.', page: `aircraft/${note.aircraft}` }),
    left: (world, save, note, fmt) => ({ title: `${note.registration} Has Left`, text: `${note.sold ? 'It is sold.' : 'It has gone back.'} ${note.amount < 0 ? `You paid ${fmt.money(-note.amount)}` : `You received ${fmt.money(note.amount)}`}.`, page: 'aircraft' }),
    'not-left': (world, save, note, fmt) => ({ title: `${note.registration} Is Still Yours`, text: `Handing it back costs ${fmt.money(note.cost)}, and there wasn't enough cash at midnight. It can fly again.`, page: `aircraft/${note.aircraft}` }),
    'rent-set': (world, save, note, fmt) => ({ title: `Lower Rent for ${note.registration}`, text: `Its rent was set again after a year: ${fmt.money(note.weekly)} a week, down from ${fmt.money(note.was)}.`, page: `aircraft/${note.aircraft}` }),
  },
};

export const offerOn = (save, id) => save.market.offers.find((o) => o.listing === id) ?? null;

// For the Dashboard: the player's own offers, and the player's own aircraft for sale, that close within so many days (the days between two rounds, unless told otherwise). Soonest first: [{ listing, closes, offer }], where offer is null for one the player is selling.
export function closingSoon(world, save, now, days = WEEK.length / world.market.rounds.closes.length) {
  if (!isLiving(save)) return []; const day = today(world, save, now);
  return save.market.list.flatMap((x) => { const offer = offerOn(save, x.id), last = closeOf(world, save, x, day); return (offer || x.by === YOU) && last <= day + days ? [{ listing: x, closes: startOfDay(world, save, last), offer }] : []; }).sort((a, b) => a.closes - b.closes);
}

// For ctx.act('market', ...). Takes an aircraft as listed. The player's offers that can't win any more, because of the wait after this one, go with it. ask is { id, kind, design }: kind is 'lease' or 'buy', and design another cabin to fit straight away.
export function takeNow(world, save, out, { id, kind, design }, now) {
  const x = listingOf(save, id), day = today(world, save, now), no = x ? cantTake(world, save, x, YOU, day) : 'gone'; if (no) return { problem: { kind: no } };
  const amount = kind === 'buy' ? x.value : x.weekly, due = dueNow(world, { kind, amount }); if (!out.canPay(due)) return { problem: { kind: 'cash', short: due - save.cash } };
  handOver(world, save, x, YOU, day); save.market.offers = save.market.offers.filter((o) => cantTake(world, save, listingOf(save, o.listing), YOU, day) === 'offers'); const { plane, fitted } = joins(world, save, out, x, { kind, amount, design }, now); return fitted === false ? { problem: { kind: 'cabin' } } : { plane };
}
// An offer waits for the round to close. A new one for the same aircraft takes the place of the old one, and it can't be less than what is listed.
export function makeOffer(world, save, out, { id, kind, amount, design }, now) {
  const x = listingOf(save, id), no = x ? cantTake(world, save, x, YOU, today(world, save, now)) : 'gone'; if (no !== 'offers') return { problem: { kind: no ?? 'free' } };
  const least = kind === 'buy' ? x.value : x.weekly; if (!Number.isInteger(amount) || amount < least) return { problem: { kind: 'low', least } }; const due = dueNow(world, { kind, amount }); if (!out.canPay(due)) return { problem: { kind: 'cash', short: due - save.cash } };
  save.market.offers = [...save.market.offers.filter((o) => o.listing !== id), { listing: id, kind, amount, ...(design ? { design: structuredClone(design) } : {}) }]; return { closes: startOfDay(world, save, closeOf(world, save, x, today(world, save, now))) };
}
export function dropOffer(save, id) { save.market.offers = save.market.offers.filter((o) => o.listing !== id); return {}; }

// Why one of the player's aircraft can't go on the list, or null.
export function cantSell(world, save, plane) {
  if (!plane.bought) return 'leased'; if (forSale(save, plane.id)) return 'selling'; if (plane.goesBack) return 'leaving'; if (save.maintenance?.planes[plane.id]?.bare) return 'bare'; if (hasNoSeats(save, plane.id)) return 'seats';
  return save.timetables.some((t) => t.aircraft === plane.id && t.legs.length) || save.flights.some((f) => f.aircraft === plane.id && !f.landed) ? 'busy' : null;
}
export function sellOne(world, save, planeId, now) {
  const plane = save.fleet.find((a) => a.id === planeId), no = plane ? cantSell(world, save, plane) : 'gone'; if (no) return { problem: { kind: no } };
  const x = add(world, save, recordFrom(world, save, plane, now), { at: plane.at, day: today(world, save, now), because: { id: 'yours', facts: { airline: YOU } }, by: YOU, aircraft: plane.id }); x.value = leavingOf(world, save, plane, now).value; return { listing: x };
}
export function keepIt(save, planeId) { const x = save.market.list.find((y) => y.aircraft === planeId); if (!x) return { problem: { kind: 'gone' } }; takeOff(save, x.id); return {}; }
// An aircraft the player sells to a leasing company, or hands back, goes on the list for everybody. Among real players the others find it on this airline's card. One past flying goes nowhere.
export function letGo(world, save, plane, now) {
  if (inShared(save)) { const x = recordFrom(world, save, plane, now); if (ageOf(world, x.built, now) < world.orders.used.oldestYears) giveBack(world, save, x, plane.at, now); }
  else if (isLiving(save)) putUp(world, save, { aircraft: recordFrom(world, save, plane, now), airline: YOU, day: today(world, save, now), because: { id: 'gave-up' }, at: plane.at });
}
// Selling or handing back an aircraft that is in the air: its other flights are cancelled now, and it leaves at the first midnight it is on the ground.
export function leaveLater(world, save, out, planeId, now) {
  const plane = save.fleet.find((a) => a.id === planeId); if (rentedUnder(plane) || isPromised(save, plane)) return { problem: { kind: 'promised' } }; const trip = save.flights.find((f) => f.aircraft === planeId && f.left && !f.landed), { amount } = leavingOf(world, save, plane, now);
  if (!trip) return { problem: { kind: 'landed' } }; if (amount < 0 && !out.canPay(-amount)) return { problem: { kind: 'cash', short: -amount - save.cash } };
  plane.goesBack = true; plane.readyAt = trip.landsAt; out.chosen(); return { landsAt: trip.landsAt };
}
function leaveNow(world, save, at, out) {
  for (const plane of save.fleet.filter((a) => a.goesBack)) {
    const { registration, id } = plane, { problem, leaving } = giveUp(world, save, out, id, at); if (problem?.kind === 'flying') continue;
    if (problem) { delete plane.goesBack; out.tell('not-left', { registration, aircraft: id, cost: -leavingOf(world, save, plane, at).amount }); } else out.tell('left', { registration, sold: leaving.kind === 'sell', amount: leaving.amount });
  }
}

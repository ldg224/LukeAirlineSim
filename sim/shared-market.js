// The Used Market of real players: one list for everybody. Every game works the list out by itself, from the same day and the same luck, so all of them see the same aircraft with the same numbers.
// Which of them are taken is the one thing a game can't work out, so that is kept online (app/online/claims.js): whoever is written down first for an aircraft has it.
// save.market has three more things here: shared, which list it is (world.market.shared.list), taken, the ids others have, and took, the ids this airline has had. The aircraft held for a new airline are its own, and nobody else sees them.
import { DAY } from './clock.js';
import { YOU, bringIn, comeBack, firstWorldwide, pricesOf, recordOf } from './market.js';
import { chance } from './chance.js';

// The list belongs to no airline, so it has a clock and luck of its own.
const books = new WeakMap(), firstDayOf = (world) => Date.parse(world.market.shared.from) / DAY;
const today = (now) => Math.floor(now / DAY);
const bookFor = (seed, began, next) => ({ seed, zone: 'UTC', airline: { home: null }, fleet: [], living: { began, airlines: {} }, market: { list: [], next, offers: [], results: [], short: 0 } });
// The list as it was first made.
function opening(world) {
  const from = firstDayOf(world), { shared, back } = world.market, save = bookFor(shared.list, from, 1), rules = { ...world, market: { ...world.market, back: { ...back, aWeek: shared.aWeek, stopAt: Infinity } } };
  firstWorldwide(rules, save, from, shared.first); return { rules, save, day: from };
}
// The second lot (world.market.shared.more), with numbers, luck and a mix of its own, so that nothing on the first changes its number. main is the first, whose registrations it keeps clear of.
function adding(world, main) {
  const { more } = world.market.shared, { back, firstWeek, daysForSale } = world.market, from = Date.parse(more.from) / DAY, save = bookFor(`${world.market.shared.list}:${more.name}`, from - firstWeek.days, more.idFrom);
  const types = world.aircraftMarket.types.map((t) => ({ ...t, listings: more.mix[t.id] ?? 0 })), bodies = Object.fromEntries(Object.keys(back.bodies).map((body) => [body, 1]));
  const rules = { ...world, aircraftMarket: { ...world.aircraftMarket, types }, market: { ...world.market, back: { ...back, years: more.years, bodies, aWeek: more.aWeek, stopAt: Infinity } } };
  save.fleet = main.market.list; bringIn(rules, save, from, more.mix, daysForSale); return { rules, save, day: from };
}
// Everything that has come up for sale until a day, in order. Kept, because working it out again always gives the same. The two are worked out a day at a time, side by side, so it never matters when somebody first looked.
function bookOn(world, day) {
  if (!books.has(world.market)) books.set(world.market, { main: opening(world), more: null });
  const book = books.get(world.market), { main } = book, begins = Date.parse(world.market.shared.more.from) / DAY, forward = (x, to) => { while (x.day < to) { x.day += 1; comeBack(x.rules, x.save, x.day); } };
  if (!book.more && day >= begins) { forward(main, begins); book.more = adding(world, main.save); }
  if (book.more) while (book.more.day < day) { forward(main, book.more.day + 1); book.more.save.fleet = main.save.market.list; forward(book.more, book.more.day + 1); }
  forward(main, day); return day >= begins ? [...main.save.market.list, ...book.more.save.market.list] : main.save.market.list;
}
// For sale at a moment, whoever has it: nothing from later, and nothing that has been there too long.
export function onSale(world, now) { const day = today(now); return bookOn(world, day).filter((x) => x.day <= day && day < x.day + world.market.daysForSale); }
// The name an aircraft on the list is written down under online, or null for one that is only this airline's: held for it, or its own.
// One that an airline gave back has a name of its own already.
const GIVEN = /^given[0-9a-z]+-1$/;
export const claimName = (world, x) => (x.held || x.by ? null : GIVEN.test(x.id) ? x.id : `${world.market.shared.list}-${x.id}`);
export const claimedId = (world, name) => { const start = `${world.market.shared.list}-`; return GIVEN.test(name) ? name : name.startsWith(start) ? name.slice(start.length) : null; };

// ---- Aircraft the airlines give back ----
// No game can work out what another player gives back, so it is on that player's card, and every game puts it on the list from there: { id, place, when, ...the aircraft }. save.market.gave is this airline's own, and given the others'.
const isOffered = (world, x, now) => { const day = today(x.when); return day <= today(now) && today(now) < day + world.market.daysForSale; };
export const isGivenId = (id) => typeof id === 'string' && GIVEN.test(id);
export function giveBack(world, save, aircraft, place, now) {
  const { alphabet } = world.market.shared, luck = chance(`${save.seed}:given:${aircraft.registration}:${now}`, world.chance), id = `given${Math.floor(luck * world.chance.size).toString(alphabet)}-1`, { livery: _, design: __, ...record } = recordOf(aircraft);
  save.market.gave = [...(save.market.gave ?? []).filter((x) => isOffered(world, x, now)), { ...record, past: [...record.past, { airline: YOU, until: now }], id, place, when: now }];
}
function givenBack(world, save, now) {
  const { gave = [], given = [] } = save.market, all = new Map([...given, ...gave].filter((x) => isOffered(world, x, now)).map((x) => [x.id, x]));
  return [...all.values()].sort((a, b) => a.when - b.when || (a.id < b.id ? -1 : 1)).map(({ id, place, when, ...x }) => ({ id, ...recordOf(x), at: place, day: today(when), ...pricesOf(world, x, when), because: { id: 'gave-up' }, held: null }));
}

// Puts the list right for one airline: what is for sale now, without what is taken. An aircraft somebody already flies isn't there either, so one that two airlines took before the list was shared can't go a third time.
export function refresh(world, save, now, taken = save.market.taken ?? []) {
  const mine = save.market, sale = [...onSale(world, now), ...givenBack(world, save, now)], ids = new Set(sale.map((x) => x.id)), old = mine.shared !== world.market.shared.list, own = mine.list.filter((x) => x.by === YOU || x.held?.airline === YOU);
  if (old) { mine.shared = world.market.shared.list; mine.next = Math.max(mine.next, world.market.shared.ownFrom); mine.took = []; own.forEach((x) => { if (Number(x.id) < world.market.shared.ownFrom) x.id = String(mine.next++); }); }
  mine.taken = taken.filter((id) => ids.has(id)); mine.took = mine.took.filter((id) => ids.has(id));
  const gone = new Set([...mine.taken, ...mine.took]), flown = new Set([...save.fleet, ...Object.values(save.living.airlines).flatMap((x) => x.planes)].map((p) => p.registration));
  mine.list = [...own, ...sale.filter((x) => !gone.has(x.id) && !flown.has(x.registration)).map((x) => ({ ...x }))]; mine.offers = [];
}

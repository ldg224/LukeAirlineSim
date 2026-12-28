// The Used Market of real players: one list for everybody. Every game works the list out by itself, from the same day and the same luck, so all of them see the same aircraft with the same numbers.
// Which of them are taken is the one thing a game can't work out, so that is kept online (app/online/claims.js): whoever is written down first for an aircraft has it.
// save.market has three more things here: shared, which list it is (world.market.shared.list), taken, the ids others have, and took, the ids this airline has had. The aircraft held for a new airline are its own, and nobody else sees them.
import { DAY } from './clock.js';
import { YOU, comeBack, firstList } from './market.js';

// The list belongs to no airline, so it has a clock and luck of its own.
const books = new WeakMap(), firstDayOf = (world) => Date.parse(world.market.shared.from) / DAY;
const today = (now) => Math.floor(now / DAY);
// Everything that has come up for sale until a day, in order. Kept, because working it out again always gives the same.
function bookOn(world, day) {
  const from = firstDayOf(world); if (!books.has(world.market)) {
    const { shared, back } = world.market, save = { seed: shared.list, zone: 'UTC', airline: { home: null }, fleet: [], living: { began: from, airlines: {} }, market: { list: [], next: 1, offers: [], results: [], short: 0 } };
    const rules = { ...world, market: { ...world.market, back: { ...back, aWeek: shared.aWeek, stopAt: Infinity } } }; firstList(rules, save, from); books.set(world.market, { rules, save, day: from });
  }
  const book = books.get(world.market); while (book.day < day) { book.day += 1; comeBack(book.rules, book.save, book.day); } return book.save.market.list;
}
// For sale at a moment, whoever has it: nothing from later, and nothing that has been there too long.
export function onSale(world, now) { const day = today(now); return bookOn(world, day).filter((x) => x.day <= day && day < x.day + world.market.daysForSale); }
// The name an aircraft on the list is written down under online, or null for one that is only this airline's: held for it, or its own.
export const claimName = (world, x) => (x.held || x.by ? null : `${world.market.shared.list}-${x.id}`);
export const claimedId = (world, name) => { const start = `${world.market.shared.list}-`; return name.startsWith(start) ? name.slice(start.length) : null; };

// Puts the list right for one airline: what is for sale now, without what is taken. An aircraft somebody already flies isn't there either, so one that two airlines took before the list was shared can't go a third time.
export function refresh(world, save, now, taken = save.market.taken ?? []) {
  const mine = save.market, sale = onSale(world, now), ids = new Set(sale.map((x) => x.id)), old = mine.shared !== world.market.shared.list, own = mine.list.filter((x) => x.by === YOU || x.held?.airline === YOU);
  if (old) { mine.shared = world.market.shared.list; mine.next = Math.max(mine.next, world.market.shared.ownFrom); mine.took = []; own.forEach((x) => { if (Number(x.id) < world.market.shared.ownFrom) x.id = String(mine.next++); }); }
  mine.taken = taken.filter((id) => ids.has(id)); mine.took = mine.took.filter((id) => ids.has(id));
  const gone = new Set([...mine.taken, ...mine.took]), flown = new Set([...save.fleet, ...Object.values(save.living.airlines).flatMap((x) => x.planes)].map((p) => p.registration));
  mine.list = [...own, ...sale.filter((x) => !gone.has(x.id) && !flown.has(x.registration)).map((x) => ({ ...x }))]; mine.offers = [];
}

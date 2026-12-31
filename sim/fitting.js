// Fitting a cabin design to an aircraft: what has to be bought, what comes out of storage, what goes into it, what it costs and how long it takes.
// An aircraft with no cabin of its own still has the seats it came with. Those belong to the company it is leased from, so they never go into the player's storage.
import { curve, planCabin, feelOf, find, spacePrices } from './cabin.js';
const HOUR = 60 * 60 * 1000;
const add = (list) => list.reduce((total, n) => total + n, 0), count = (map, key, n) => map.set(key, (map.get(key) ?? 0) + n);

// How many of each seat a design has, and how many of each seat with its screen and power.
function partsOf(design, plan) {
  const seats = new Map(), extras = new Map();
  design?.cabins.forEach((c, i) => { const n = plan.cabins[i].seats; if (!n) return; count(seats, c.seat, n); count(extras, `${c.seat},${c.screens},${c.power}`, n); });
  return { seats, extras };
}
const planFor = (world, design) => (design ? planCabin(design, find(world.aircraft, design.aircraft), world.cabin) : null);

// store is [{ seat, count, wear, from }]. mine is the design the aircraft has now, or null for the layout it came with. came is that layout, and {} means it comes empty from the maker.
// fresh is for new seats in the same cabin: none stay, and none come out of storage. bare is for an aircraft whose seats are out already.
export function quoteFitting(world, store, mine, design, came = null, { fresh = false, bare = false } = {}) {
  const { cabin: cat, refits: rules } = world, plan = planFor(world, design), now = bare ? partsOf(null) : partsOf(mine, planFor(world, mine)), next = partsOf(design, plan), price = (list, id) => find(list, id).price;
  const seats = [...next.seats].map(([seat, need]) => { const stays = fresh ? 0 : Math.min(need, now.seats.get(seat) ?? 0), stored = fresh ? 0 : Math.min(need - stays, store.find((s) => s.seat === seat)?.count ?? 0); return { seat, need, stays, stored, buy: need - stays - stored }; });
  const out = [...now.seats].map(([seat, had]) => ({ seat, count: fresh ? had : had - Math.min(had, next.seats.get(seat) ?? 0) })).filter((s) => s.count > 0);
  // Screens and power stay with a seat that stays. Any other seat gets new ones.
  const extras = add([...next.extras].map(([key, need]) => { const [seat, screens, power] = key.split(','), more = fresh ? need : need - Math.min(need, now.extras.get(key) ?? 0); return more * (price(cat.screens, screens) + price(cat.power, power)); }));
  const had = mine ?? came ?? rules.cameWith[design.aircraft], changed = (key, list) => (had?.[key] === design[key] ? 0 : price(list, design[key])), touched = add(seats.map((s) => s.need - s.stays)) + add(out.map((s) => s.count)) || plan.seats;
  // A toilet or food space that is already there stays. Every other one is built new.
  const there = had?.front ? spacePrices({ cabins: [], ...had }, cat).map((x) => x.id) : [], built = add(spacePrices(design, cat).map(({ id, price: cost }) => { const at = there.indexOf(id); if (at < 0) return cost; there.splice(at, 1); return 0; }));
  const lines = [
    { id: 'seats', name: 'New Seats', amount: add(seats.map((s) => s.buy * price(cat.seats, s.seat))) },
    { id: 'equipment', name: 'Screens and Power', amount: extras },
    { id: 'facilities', name: 'Toilets and Food Space', amount: built },
    { id: 'wifi', name: 'Wi-Fi', amount: changed('wifi', cat.wifi) },
    { id: 'labour', name: 'Fitting', amount: cat.fittingLabour.base + cat.fittingLabour.perSeat * Math.min(touched, plan.seats) },
  ];
  return { plan, seats, out, lines, total: add(lines.map((l) => l.amount)), saved: add(seats.map((s) => s.stored * price(cat.seats, s.seat))), ms: (rules.hoursBase + rules.hoursPerSeat * plan.seats) * HOUR, same: !fresh && !bare && Boolean(mine) && sameCabin(mine, design) };
}
// New seats for an aircraft whose layout was never drawn, one of the first four the game had. It keeps the cabin it has, so only the seats, screens and work are paid for.
export function quoteNewSeats({ cabin: cat, refits: rules }, { cabins, screens, seats: all }) {
  const seats = cabins.map((c) => ({ seat: rules.newSeats[c.class], need: c.seats, stays: 0, stored: 0, buy: c.seats })), price = (list, id) => find(list, id).price;
  const lines = [{ id: 'seats', name: 'New Seats', amount: add(seats.map((s) => s.buy * price(cat.seats, s.seat))) }, { id: 'equipment', name: 'Screens and Power', amount: all * price(cat.screens, screens) }, { id: 'labour', name: 'Fitting', amount: cat.fittingLabour.base + cat.fittingLabour.perSeat * all }];
  return { plan: { seats: all, problems: [] }, seats, out: [], lines, total: add(lines.map((l) => l.amount)), saved: 0, ms: (rules.hoursBase + rules.hoursPerSeat * all) * HOUR, same: false };
}
// Everything about a design except what it is called. Two designs with the same key are the same cabin.
export const cabinKey = ({ front, rear, wifi, cabins, upper }) => JSON.stringify([front, rear, wifi, cabins.map((c) => [c.class, c.seat, c.layout, c.rows, c.pitchM, c.screens, c.power, ...(c.deck || c.before ? [c.deck ?? 0, c.before ?? ''] : [])]), ...(upper ? [upper.front, upper.rear] : [])]);
export const sameCabin = (a, b) => cabinKey(a) === cabinKey(b);
// Is this a cabin the game could have fitted?
export function isUsableCabin({ aircraft, cabin: cat }, d) {
  const known = (list, id) => list.some((x) => x.id === id);
  return typeof d.name === 'string' && known(aircraft, d.aircraft) && known(cat.front, d.front) && known(cat.rear, d.rear) && known(cat.wifi, d.wifi) && Array.isArray(d.cabins) && d.cabins.length > 0
    && d.cabins.every((c) => known(cat.classes, c.class) && known(cat.seats, c.seat) && known(cat.layouts, c.layout) && known(cat.screens, c.screens) && known(cat.power, c.power) && Number.isInteger(c.rows) && c.rows >= 0 && c.pitchM > 0 && (!c.before || known(cat.between, c.before)) && (!c.deck || (c.deck === 1 && Boolean(d.upper))))
    && (!d.upper || (known(cat.front, d.upper.front) && known(cat.rear, d.upper.rear) && Boolean(find(aircraft, d.aircraft).upper)));
}

// Seats taken out with nothing put back: every one, or those of one class. rest is the cabin that is left, and null when no seats are. As a fitting does, it takes a day and then so long for each seat.
export function stripped(world, design, kind = null) {
  const { cabin: cat, refits: rules } = world, plan = planFor(world, design), goes = design.cabins.map((c) => !kind || c.class === kind), some = (keep) => (_, i) => goes[i] === keep, rest = design.cabins.filter(some(false)), stay = plan.cabins.filter(some(false));
  const out = [...partsOf({ cabins: design.cabins.filter(some(true)) }, { cabins: plan.cabins.filter(some(true)) }).seats].map(([seat, n]) => ({ seat, count: n })), many = add(out.map((s) => s.count));
  return { seats: [], out, count: many, rest: stay.some((c) => c.seats) ? { ...design, cabins: rest } : null, total: cat.fittingLabour.base + cat.fittingLabour.perSeat * many, ms: (rules.hoursBase + rules.hoursPerSeat * many) * HOUR };
}
// The storage after a fitting: used seats gone, seats taken out added. out is how worn those are and the aircraft they come from. Seats of one kind are kept together, so their wear is the average.
export function storeAfter(store, quote, { wear, from } = {}) {
  const next = new Map(store.map((s) => [s.seat, s])), left = (seat, n) => { const s = next.get(seat); if (s && n) next.set(seat, { ...s, count: s.count - n }); }; for (const s of quote.seats) left(s.seat, s.stored);
  for (const { seat, count: n } of quote.out) {
    const was = next.get(seat), had = was?.count ? was : { count: 0 }, worn = [[had.count, had.wear], [n, wear]].filter(([many, w]) => many && w !== undefined), many = add(worn.map(([k]) => k)), all = [...new Set([...(had.from ?? []), ...(from ? [from] : [])])];
    next.set(seat, { seat, count: had.count + n, ...(many && { wear: add(worn.map(([k, w]) => k * w)) / many }), ...(all.length && { from: all }) });
  }
  return [...next.values()].filter((s) => s.count > 0);
}
// How worn an aircraft's seats are after a fitting: those that stay, those from storage and the new ones together.
export function wearAfter(store, quote, wear) { const all = add(quote.seats.map((s) => s.need)); return all ? add(quote.seats.map((s) => s.stays * wear + s.stored * (store.find((x) => x.seat === s.seat)?.wear ?? wear))) / all : 0; }
export const resaleOf = (world, seat, n, wear = world.cabinCare.start.stored) => Math.round(find(world.cabin.seats, seat).price * world.refits.resaleShare * curve(world.cabinCare.resaleByWear, wear) * n);
export function sellStored(store, seat, n) { const had = store.find((s) => s.seat === seat)?.count ?? 0; if (!Number.isInteger(n) || n < 1 || n > had) return null; return store.map((s) => (s.seat === seat ? { ...s, count: had - n } : s)).filter((s) => s.count > 0); }

// How far one seat goes to a flat bed, 0 to 1. A cabin has the average of its seats.
const liesOf = (cat, id) => { const seat = find(cat.seats, id); return seat.lies ?? cat.seatComfort.kinds[seat.kind]?.lies ?? 0; };
// What the rest of the game needs to know about a fitted cabin, in place of the layout the aircraft came with. extraComfort is how much better a class is than
// a normal one, in comfort points, and is missing on an aircraft that still has the seats it came with. fitted tells one cabin from another.
export function cabinFacts(world, design) {
  const plan = planFor(world, design), { cabin: cat } = world, byClass = new Map(), felt = new Map(), beds = new Map(), feel = feelOf(design, plan, cat), most = (list, key) => list.reduce((best, x) => (design.cabins.some((c, i) => plan.cabins[i].seats && c[key] === x.id) ? x.id : best), list[0].id);
  design.cabins.forEach((c, i) => { const { seats } = plan.cabins[i]; if (seats) { count(byClass, c.class, seats); count(felt, c.class, seats * feel[i]); count(beds, c.class, seats * liesOf(cat, c.seat)); } });
  return { seats: plan.seats, cabins: cat.classes.filter((c) => byClass.has(c.id)).map((c) => ({ class: c.id, seats: byClass.get(c.id), extraComfort: felt.get(c.id) / byClass.get(c.id), lies: beds.get(c.id) / byClass.get(c.id) })), meals: plan.meals, screens: most(cat.screens, 'screens'), wifi: design.wifi, crewNeeded: plan.crew, fitted: cabinKey(design) };
}

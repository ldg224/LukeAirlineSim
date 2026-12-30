// Regional brands: a name and a livery for some of an airline's flights, its own or ones another player's airline makes for it. A brand changes what a flight is called and what its aircraft wears, and nothing else: money, passengers and season results go on as if it weren't there.
// What the player sets is in sim/systems/regional-brands.js. Others' come on their cards (sim/players.js): brands, brand on an aircraft, and sells, which says for each contract the brand and the numbers its flights are sold under.
import { airlineOf } from './airlines.js';
import { routeId } from './demand.js';
import { contractsOf, normalWeek, typesUnder, weeksOf } from './contract-flights.js';

const isOwn = (save, id) => id === null || id === undefined || id === save.living?.me;
export const brandsOf = (save) => save.regionalBrands?.list ?? [];
// The paintings a brand shows: its livery, and the pictures of it.
const paintOf = (save, brand) => { const livery = save.brand?.liveries.find((l) => l.id === brand.livery); return livery ? { livery, art: save.brand.art } : {}; };
// One brand of an airline, whoever has it: { id, name, logo, livery, art }, or null. The airline's own logo stands in where the brand has none. No airline is the player's own.
export function brandOf(save, airline, id) {
  if (id === null || id === undefined) return null; const own = isOwn(save, airline), has = own ? null : save.living.airlines[airline], brand = (own ? brandsOf(save) : has?.brands ?? []).find((b) => b.id === id); if (!brand) return null;
  return { ...brand, logo: brand.logo ?? (own ? save.airline.logo : has.face.logo), ...(own && paintOf(save, brand)) };
}
// What an airline says of a contract others fly for it: { brand, numbers }, or nothing yet.
const saidOf = (save, airline, ref) => (isOwn(save, airline) ? { brand: save.regionalBrands?.flights[ref], numbers: save.agreements?.numbers?.[ref] } : save.living?.airlines[airline]?.sells?.find((x) => x.ref === ref));

// Who sells a flight that another airline flies: { own, airline, brand, number }, or null for every other flight. f is one of the player's flights, with contract, or one from a board, with for and ref. airline is null when it has closed, and number when its game hasn't given one yet.
export function soldAs(world, save, f) {
  const ref = f.ref ?? f.contract; if (!ref) return null; const c = f.for ? null : contractsOf(world, save).find((x) => x.ref === ref), id = f.for ?? (c && !c.flies ? save.living.me : c?.other); if (!id) return { own: false, airline: null, brand: null, number: null };
  const own = isOwn(save, id), airline = own ? save.airline : airlineOf(world, id) ?? null, said = saidOf(save, id, ref), n = said?.numbers?.[f.n ?? f.number]; return { own, airline, brand: brandOf(save, id, said?.brand), number: airline && n ? `${airline.iata}${n}` : null };
}

// ---- What an aircraft wears ----
// The contract an aircraft makes most of its flights for: [{ ref, by, flights }] is its week, with by the airline that sells them. Less than a set share of the week leaves it in its own paint.
function mostFor(world, all, list) { const most = list.reduce((a, b) => (b.flights > (a?.flights ?? 0) ? b : a), null); return most && most.flights > all * world.regionalBrands.wornFrom ? most : null; }
const worn = new WeakMap();
function wornToday(world, save) {
  const { agreements: { list }, living } = save, known = worn.get(save.timetables); if (known && known.list === list && known.day === living.day && known.me === living.me) return known.on;
  const on = new Map(), others = new Map(contractsOf(world, save).map((c) => [c.ref, c.other])), week = normalWeek(world, save, weeksOf(save), { on: living.day });
  for (const { plane, legs } of weeksOf(save)) { const count = new Map(); let all = 0; for (const x of legs) for (const d of x.days) { all += 1; const c = week.get(`${plane.id} ${x.n} ${d}`); if (c) count.set(c.ref, (count.get(c.ref) ?? 0) + 1); } const most = mostFor(world, all, [...count].map(([ref, flights]) => ({ ref, flights }))); if (most) on.set(plane.id, { by: others.get(most.ref), ref: most.ref }); }
  worn.set(save.timetables, { list, day: living.day, me: living.me, on }); return on;
}
// The brand one of the player's aircraft wears for another airline, or null while it wears the player's own paint.
export function wornFor(world, save, plane) { if (!save.agreements?.list.length || !save.living?.me) return null; const x = wornToday(world, save).get(plane.id); return x ? brandOf(save, x.by, saidOf(save, x.by, x.ref)?.brand) : null; }
// The same for an aircraft on somebody else's card, which may also be in a brand of its own airline.
export const wornByTheirs = (world, save, airline, plane) => soldBrand(world, save, plane) ?? brandOf(save, airline, plane.brand);
// The brand it flies for another airline in, or null.
export function soldBrand(world, save, plane) {
  const count = new Map(); let all = 0; for (const { days, hired } of plane.legs ?? []) { all += days.length; if (hired?.by) { const x = count.get(hired.ref) ?? { ref: hired.ref, by: hired.by, flights: 0 }; x.flights += hired.days.length; count.set(hired.ref, x); } }
  const most = mostFor(world, all, [...count.values()]); return most ? brandOf(save, most.by, saidOf(save, most.by, most.ref)?.brand) : null;
}

// ---- What others are told ----
// The brands with something in them, and what each contract is sold as, for the card.
export function brandsToTell(world, save, day) {
  const mine = save.regionalBrands, numbers = save.agreements?.numbers ?? {}, sells = contractsOf(world, save).filter((c) => !c.flies && c.last > day).map((c) => ({ ref: c.ref, ...(mine?.flights[c.ref] !== undefined && { brand: mine.flights[c.ref] }), ...(numbers[c.ref] && { numbers: numbers[c.ref] }) })).filter((x) => x.brand !== undefined || x.numbers);
  const used = new Set([...sells.map((x) => x.brand), ...Object.values(mine?.aircraft ?? {})]), brands = brandsOf(save).filter((b) => used.has(b.id)).map(({ id, name, logo }) => ({ id, name, ...(logo && { logo }) }));
  return { ...(brands.length && { brands }), ...(sells.length && { sells }) };
}
// The kinds of aircraft others fly under each brand: [{ brand, type }]. Their players need the painting.
export function paintedByOthers(world, save, day) { const seen = new Set(); return contractsOf(world, save).filter((c) => !c.flies && c.last > day).flatMap((c) => typesUnder(world, save, c).map((type) => ({ brand: save.regionalBrands?.flights[c.ref], type }))).filter(({ brand, type }) => brand !== undefined && !seen.has(`${brand} ${type}`) && seen.add(`${brand} ${type}`)); }

// ---- An airline's brands, for its page ----
// [{ brand, aircraft, flights }], with how many of its own aircraft are in each, and flights the ones others make: { by, route }, with by null for the player.
export function brandsShown(world, save, airline) {
  const has = save.living.airlines[airline]; return (has?.brands ?? []).map((b) => {
    const refs = new Set((has.sells ?? []).filter((x) => x.brand === b.id).map((x) => x.ref)), flights = contractsOf(world, save).filter((c) => c.flies && refs.has(c.ref)).flatMap((c) => c.routes.map((x) => ({ by: null, route: x.id }))), seen = new Set();
    for (const [by, x] of Object.entries(save.living.airlines)) for (const p of x.planes) for (const leg of p.legs ?? []) { const route = routeId(leg.from, leg.to), key = `${leg.hired?.ref} ${route}`; if (leg.hired?.by === airline && refs.has(leg.hired.ref) && !seen.has(key)) { seen.add(key); flights.push({ by, route }); } }
    return { brand: brandOf(save, airline, b.id), aircraft: has.planes.filter((p) => p.brand === b.id).length, flights };
  });
}

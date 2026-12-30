// Regional brands: a name and a livery for some of an airline's flights, its own or ones another player's airline makes for it. A brand changes what a flight is called and what its aircraft wears, and nothing else: money, passengers and season results go on as if it weren't there.
// What the player sets is in sim/systems/regional-brands.js. Either side of a contract can put its flights in a brand of its own. The airline that sells the seats has the last word: its own brand comes first, and it can keep its own name. Others' come on their cards (sim/players.js): brands, brand on an aircraft, flown, the brand the airline that flies gives each contract, and sells, which says for each contract the brand and the numbers its flights are sold under.
import { airlineOf } from './airlines.js';
import { routeId } from './demand.js';
import { contractsOf, normalWeek, typesUnder, weeksOf } from './contract-flights.js';

const isOwn = (save, id) => id === null || id === undefined || id === save.living?.me;
export const brandsOf = (save) => save.regionalBrands?.list ?? [];
// The paintings a brand shows: its livery, and the pictures of it.
const paintOf = (save, brand) => { const livery = save.brand?.liveries.find((l) => l.id === brand.livery); return livery ? { livery, art: save.brand.art } : {}; };
// One brand of an airline, whoever has it: { id, name, logo, livery, art }, or null. The logo of badge, the airline itself unless it is given, stands in where the brand has none. No airline is the player's own.
export function brandOf(save, airline, id, badge = airline) {
  if (id === null || id === undefined) return null; const own = isOwn(save, airline), has = own ? null : save.living.airlines[airline], brand = (own ? brandsOf(save) : has?.brands ?? []).find((b) => b.id === id); if (!brand) return null;
  return { ...brand, logo: brand.logo ?? (isOwn(save, badge) ? save.airline.logo : save.living.airlines[badge]?.face.logo), ...(own && paintOf(save, brand)) };
}
// What an airline says of a contract others fly for it: { brand, plain, numbers }, or nothing yet. plain is true when it keeps its own name on them.
const saidOf = (save, airline, ref) => (isOwn(save, airline) ? { brand: save.regionalBrands?.flights[ref], plain: save.regionalBrands?.plain?.includes(ref), numbers: save.agreements?.numbers?.[ref] } : save.living?.airlines[airline]?.sells?.find((x) => x.ref === ref));

// The brand the airline that flies a contract gives it, whether or not it is used.
export function brandOffered(save, ref, seller, flier) { const id = isOwn(save, flier) ? save.regionalBrands?.flights[ref] : save.living?.airlines[flier]?.flown?.find((x) => x.ref === ref)?.brand, brand = brandOf(save, flier, id, seller); return brand && { ...brand, maker: isOwn(save, flier) ? null : flier }; }
// The brand the flights of a contract go under, with maker the airline it belongs to (null for the player's own), or null when they go under the seller's own name.
export function brandUnder(save, ref, seller, flier) { const said = saidOf(save, seller, ref), brand = brandOf(save, seller, said?.brand); return brand ? { ...brand, maker: isOwn(save, seller) ? null : seller } : said?.plain ? null : brandOffered(save, ref, seller, flier); }

// Who sells a flight that another airline flies: { own, airline, brand, number }, or null for every other flight. f is one of the player's flights, with contract, or one from a board, with for and ref. airline is null when it has closed, and number when its game hasn't given one yet.
export function soldAs(world, save, f) {
  const ref = f.ref ?? f.contract; if (!ref) return null; const c = f.for ? null : contractsOf(world, save).find((x) => x.ref === ref), id = f.for ?? (c && !c.flies ? save.living.me : c?.other); if (!id) return { own: false, airline: null, brand: null, number: null };
  const own = isOwn(save, id), airline = own ? save.airline : airlineOf(world, id) ?? null, said = saidOf(save, id, ref), n = said?.numbers?.[f.n ?? f.number]; return { own, airline, brand: brandUnder(save, ref, id, f.for ? f.airline : c.flies ? null : c.other), number: airline && n ? `${airline.iata}${n}` : null };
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
export function wornFor(world, save, plane) { if (!save.agreements?.list.length || !save.living?.me) return null; const x = wornToday(world, save).get(plane.id); return x ? brandUnder(save, x.ref, x.by, null) : null; }
// The same for an aircraft on somebody else's card, which may also be in a brand of its own airline.
export const wornByTheirs = (world, save, airline, plane) => soldBrand(world, save, airline, plane) ?? brandOf(save, airline, plane.brand);
// The brand it flies for another airline in, or null.
export function soldBrand(world, save, airline, plane) {
  const count = new Map(); let all = 0; for (const { days, hired } of plane.legs ?? []) { all += days.length; if (hired?.by) { const x = count.get(hired.ref) ?? { ref: hired.ref, by: hired.by, flights: 0 }; x.flights += hired.days.length; count.set(hired.ref, x); } }
  const most = mostFor(world, all, [...count.values()]); return most ? brandUnder(save, most.ref, most.by, airline) : null;
}

// ---- What others are told ----
// The brands with something in them, and what each contract is sold as, for the card.
export function brandsToTell(world, save, day) {
  const mine = save.regionalBrands, numbers = save.agreements?.numbers ?? {}, sells = contractsOf(world, save).filter((c) => !c.flies && c.last > day).map((c) => ({ ref: c.ref, ...(mine?.flights[c.ref] !== undefined && { brand: mine.flights[c.ref] }), ...(mine?.plain?.includes(c.ref) && { plain: true }), ...(numbers[c.ref] && { numbers: numbers[c.ref] }) })).filter((x) => x.brand !== undefined || x.plain || x.numbers), flown = contractsOf(world, save).filter((c) => c.flies && c.last > day && mine?.flights[c.ref] !== undefined).map((c) => ({ ref: c.ref, brand: mine.flights[c.ref] }));
  const used = new Set([...[...sells, ...flown].map((x) => x.brand), ...Object.values(mine?.aircraft ?? {})]), brands = brandsOf(save).filter((b) => used.has(b.id)).map(({ id, name, logo }) => ({ id, name, ...(logo && { logo }) }));
  return { ...(brands.length && { brands }), ...(sells.length && { sells }), ...(flown.length && { flown }) };
}
// The kinds of aircraft that fly contracts under each brand, whoever flies them: [{ brand, type }]. Their players need the painting.
export function paintedByOthers(world, save, day) { const seen = new Set(); return contractsOf(world, save).filter((c) => c.last > day).flatMap((c) => typesUnder(world, save, c).map((type) => ({ brand: save.regionalBrands?.flights[c.ref], type }))).filter(({ brand, type }) => brand !== undefined && !seen.has(`${brand} ${type}`) && seen.add(`${brand} ${type}`)); }

// ---- An airline's brands, for its page ----
// [{ brand, aircraft, flights }]: its own brands, and the ones that others who fly for it made. aircraft is how many of its own are in each, and flights the ones under contracts, that it sells or flies: { by, route }, with by who flies them, null for the player.
export function brandsShown(world, save, airline) {
  const has = save.living.airlines[airline], all = new Map(), of = (brand, maker) => all.get(`${maker} ${brand.id}`) ?? all.set(`${maker} ${brand.id}`, { brand, aircraft: 0, flights: [], seen: new Set() }).get(`${maker} ${brand.id}`);
  for (const b of has?.brands ?? []) of(brandOf(save, airline, b.id), airline).aircraft = has.planes.filter((p) => p.brand === b.id).length;
  const add = (ref, seller, by, route) => { const brand = brandUnder(save, ref, seller, by); if (!brand) return; const x = of(brand, brand.maker), key = `${by} ${ref} ${route}`; if (!x.seen.has(key)) { x.seen.add(key); x.flights.push({ by, route }); } };
  for (const c of contractsOf(world, save)) if (c.flies && c.other === airline) for (const x of c.routes) add(c.ref, airline, null, x.id);
  for (const [by, x] of Object.entries(save.living.airlines)) for (const p of x.planes) for (const leg of p.legs ?? []) if (leg.hired?.by && (leg.hired.by === airline || by === airline)) add(leg.hired.ref, leg.hired.by, by, routeId(leg.from, leg.to));
  return [...all.values()].map(({ seen, ...x }) => x);
}

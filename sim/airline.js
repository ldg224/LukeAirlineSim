// Founding an airline. Returns plain data that can be saved as it is.
import { markOwn } from './pricing.js';
import { WEEK, localAt } from './clock.js';
import { airportOf, marketFor } from './demand.js';
import { firstService, isUsableService, completeService } from './service.js';
import { changeService } from './live.js';
import { giveLetters, isUsableAircraft } from './fleet.js';
import { allUsable, fillAll } from './systems.js';
import { needOf } from './personnel.js';
import { worldFor } from './faces.js';
import { airlinesIn, whoHasCode } from './airlines.js';
import { newWorld } from './living.js';
import { firstMessage } from './great-reset.js';

export function checkFounding(input, rules, airports) {
  const problems = {};
  const name = String(input.name ?? '').trim();
  if (name.length < rules.name.min || name.length > rules.name.max) problems.name = `Use ${rules.name.min} to ${rules.name.max} characters.`;
  if (!new RegExp(rules.iataPattern).test(input.iata ?? '')) problems.iata = `Use ${rules.iataLength} characters with at least one letter, such as Q7.`;
  if (!new RegExp(rules.icaoPattern).test(input.icao ?? '')) problems.icao = `Use ${rules.icaoLength} letters.`;
  if (!airports.some((a) => a.iata === input.home)) problems.home = 'Choose an airport from the list.';
  if (!/^#[0-9a-f]{6}$/i.test(input.colour ?? '')) problems.colour = 'Choose a colour.';
  return problems;
}
// Nobody can start with a name or code another airline has, or change to one. now is the airline as it is, and it always keeps what it has.
// This is kept out of checkFounding because opening a save uses that, and an airline has to open whatever codes others get later.
export const bare = (name) => String(name ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export function checkTaken(world, input, now = {}) {
  const problems = {}, twin = bare(input.name) && bare(input.name) !== bare(now.name) && airlinesIn(world).find((x) => bare(x.name) === bare(input.name)); if (twin) problems.name = `${twin.name} is another airline in the game. Choose another name.`;
  for (const id of ['iata', 'icao']) { const who = input[id] && input[id] !== now[id] && whoHasCode(world, input[id]); if (who) problems[id] = `${input[id]} belongs to ${who.name}. Choose another code.`; }
  return problems;
}

export function foundAirline(input, now, { economy, version, living, players, airports, cabin, fares }) {
  return {
    version,
    foundedAt: now,
    lastOpenedAt: now,
    airline: { name: input.name.trim(), iata: input.iata, icao: input.icao, home: input.home, colour: input.colour, ...(input.logo && { logo: input.logo }) },
    // A logo only counts beside what the player has set for the airline (sim/systems/company.js).
    ...(input.logo && { company: {} }),
    cash: economy.startingCash,
    currency: economy.currency,
    nextCabinId: 1,
    ...(cabin?.priceCut && { priceCut: cabin.priceCut.number }),
    ...(fares?.level && { fareLevel: fares.level.number }),
    cabins: [],
    nextAircraftId: 1,
    fleet: [],
    flights: [],
    ledger: [{ at: now, kind: 'founding', amount: economy.startingCash }],
    ...freshPlans(now, input.iata),
    ...(living?.on ? { living: newWorld(localAt(now, airports.find((a) => a.iata === input.home).zone).day, players?.on), ...firstMessage(now) } : {}),
  };
}

// When an airline really started, which is also what it is known by online. foundedAt moves with the clocks when its home does (moveHome in sim/systems/company.js), and this never does.
export const startOf = (save) => save.startedAt ?? save.foundedAt;
// What flying needs in a save. The seed decides the airline's luck, and comes from when it was founded, so a backup always plays out the same way.
const freshPlans = (at, iata) => ({ seed: `${iata}${at}`, advancedTo: at, stations: [], routes: [], timetables: [], drafts: [], queued: [], days: [], milestones: {}, notes: [], cancelled: [], books: {} });

// Every fare the player has set, on routes and in plans, moved by as much as the usual fare has since it was { base, perKm }.
function faresFrom(world, save, was) {
  const old = { ...world, fares: { ...world.fares, ...was } }, move = (r) => ({ ...r, fares: r.fares.map((v, i) => { const ends = r.ends.map((x) => airportOf(world, x)), usual = (w) => marketFor(w, ...ends).fare(ends[i], save.advancedTo); return Math.max(1, Math.round((v * usual(world)) / usual(old))); }) });
  return { ...save, routes: save.routes.map(move), drafts: save.drafts.map((d) => (d.fares ? { ...d, fares: Object.fromEntries(Object.entries(d.fares).map(([id, x]) => [id, move(x)])) } : d)) };
}
// The usual fare came down once, so an airline from before that is no dearer or cheaper beside it than it was. Its service may need more cabin crew now, who join at no cost.
// It is laid out again among the other airlines, so it needs the world with the real players it has met.
function newFares(plain, save) {
  const { level } = plain.fares; if (save.fareLevel === level.number) return save; const world = worldFor(plain, save);
  // Only what the new crew rule adds. Everyone else is counted at midnight as always, when anyone missing is hired as well.
  const { personnel: mine } = save, { personnel: rules } = world, before = { ...world, personnel: { ...rules, service: { ...rules.service, front: Infinity, full: Infinity } } }, [was, is] = mine?.need ? [before, world].map((w) => needOf(w, save)) : [], more = (x) => ({ crew: x.crew + is.crew - was.crew, office: x.office + is.office - was.office });
  const now = { ...faresFrom(world, save, level.was), fareLevel: level.number, ...(is && { personnel: { ...mine, ...more(mine), need: { ...mine.need, ...more(mine.need) } } }) };
  return changeService(now, now.service, now.advancedTo, world).save;
}

// Saves from before service profiles get the first profile. The usual fare went up then, because bags and food bring in less, so their fares go up by the same share.
function withService(save, world) {
  if (save.service) return newFares(world, fillAll(world, { ...save, service: completeService(world, save.service) }));
  const service = firstService(world), now = fillAll(world, { ...faresFrom(world, save, world.fares.before), service, fareLevel: world.fares.level.number });
  // Seats still to be sold go on sale at the new fare. Anyone who has booked keeps their price.
  return changeService(now, service, now.advancedTo, world).save;
}

// Saves from before the books were kept get what is known: ticket money, and everything else in one figure.
function withBooks(save, world) {
  if (save.books) return save;
  const books = {}, zone = airportOf(world, save.airline.home).zone, split = (x) => ({ tickets: x.sales ?? 0, other: x.profit - (x.sales ?? 0) }), add = (ms, x) => { const day = localAt(ms, zone).day, book = (books[day] ??= { tickets: 0, other: 0 }); book.tickets += x.tickets; book.other += x.other; };
  for (const d of save.days ?? []) add(d.at, split(d));
  const flights = save.flights.map((f) => (f.left ? { ...f, money: f.money ?? split(f) } : f)); for (const f of flights) if (f.landed) add(f.landsAt, f.money);
  return { ...save, flights, books };
}

// Gives a number to any note that took its auction's id instead.
function numberNotes(save) { if (save.notes?.some((n) => !Number.isInteger(n.id))) save.notes = save.notes.map((n) => (Number.isInteger(n.id) ? n : { ...n, lot: n.id, id: (save.nextNoteId = (save.nextNoteId ?? 0) + 1) })); }

// Older saves have no fleet, flights or list of payments. The payments can be worked out: the starting money, then each deposit.
// Cabin prices were cut, so an airline from before gets a share of what it had paid for them back, once for each cut, less what it got back before. Cabin work is everything paid as a refit except engines, winglets, tanks and freighters.
function refundCabins(world, save) {
  const rule = world.cabin.priceCut; if (!rule || save.priceCut === rule.number) return save;
  const paid = -save.ledger.reduce((sum, x) => ((x.bill === 'refits' && x.work !== 'equipment') || x.bill === 'cabin-refund' ? sum + x.amount : sum), 0), back = Math.round(paid * rule.refundShare);
  if (back <= 0) return { ...save, priceCut: rule.number };
  return { ...save, priceCut: rule.number, cash: save.cash + back, ledger: [...save.ledger, { at: save.advancedTo ?? save.lastOpenedAt, kind: 'income', bill: 'cabin-refund', amount: back }] };
}
export function bringForward(save, world) {
  const fleet = save.fleet ?? [], paid = fleet.reduce((total, a) => total + a.deposit, 0);
  const ledger = [{ at: save.foundedAt, kind: 'founding', amount: save.cash + paid }, ...fleet.map((a) => ({ at: a.leasedAt, kind: 'deposit', amount: -a.deposit, aircraft: a.id }))];
  const { books, ...fresh } = freshPlans(save.foundedAt, save.airline.iata);
  const now = giveLetters(withService(withBooks({ nextAircraftId: 1, fleet, flights: [], ledger, ...fresh, ...save }, world), world), world.registrations); numberNotes(now); return refundCabins(world, save.pricing?.flights ? now : markOwn(world, now));
}

// Is this something we saved, with everything in it known to the game? Used for the save in this browser and for a backup file,
// so a damaged one is turned away instead of stopping the game.
const whole = Number.isInteger, real = Number.isFinite, words = (v) => typeof v === 'string' && v.trim() !== '', known = (list, id) => list.some((x) => x.id === id);
export function isUsableSave(save, version, world) {
  const { founding, airports, aircraft, cabin: parts, bills } = world;
  const places = new Set(airports.map((a) => a.iata)), place = (iata) => places.has(iata), all = (list, test) => Array.isArray(list) && list.every((x) => Boolean(x) && test(x)), optional = (list, test) => list === undefined || all(list, test);
  const isPart = (p) => known(parts.classes, p.class) && known(parts.seats, p.seat) && known(parts.layouts, p.layout) && known(parts.screens, p.screens) && known(parts.power, p.power) && whole(p.rows) && p.rows >= 0 && p.rows <= parts.maxRows && real(p.pitchM) && p.pitchM > 0 && (p.deck === undefined || p.deck === 1) && (p.before === undefined || known(parts.between, p.before));
  const isDesign = (d) => whole(d.id) && words(d.name) && known(aircraft, d.aircraft) && known(parts.front, d.front) && known(parts.rear, d.rear) && known(parts.wifi, d.wifi) && all(d.cabins, isPart) && d.cabins.length > 0 && (d.upper === undefined || (known(parts.front, d.upper.front) && known(parts.rear, d.upper.rear)));
  // One with passengers needs its fare and what has been booked as well, or the game could not carry on from it.
  const isFlight = (f) => words(f.id) && whole(f.number) && whole(f.aircraft) && place(f.from) && place(f.to) && [f.km, f.leavesAt, f.landsAt, f.plannedLeavesAt, f.plannedLandsAt, f.onSaleAt, f.lateMinutes, f.seats, f.sold, f.profit].every(real)
    && [f.joined, f.had, f.own].every((x) => x === undefined || whole(x)) && (f.join === undefined || (Boolean(f.join) && [f.join, ...Object.values(f.join.by ?? {})].every((x) => [x?.want, x?.each].every(real)) && Object.values(f.join.out ?? {}).every(real))) && (f.freight === undefined || (f.freight === true && !f.seats)) && (f.contract === undefined || (words(f.contract) && !f.seats && !f.freight)) && (!(f.seats || f.freight || f.contract) || (words(f.route) && [f.day, f.fare, f.each, f.held, f.heldSales, f.since, f.want].every(real))) && (f.money === undefined || isMoney(f.money))
    && (f.cabins === undefined || all(f.cabins, (c) => known(parts.classes, c.id) && [c.seats, c.fare, c.held, c.want].every(real))) && (f.by === undefined || (Boolean(f.by) && Object.entries(f.by).every(([kind, n]) => known(parts.classes, kind) && whole(n))));
  const isMoney = (x) => Boolean(x) && Object.entries(x).every(([kind, amount]) => known(bills, kind) && real(amount)), isBooks = (x) => Boolean(x) && Object.entries(x).every(([day, book]) => whole(Number(day)) && isMoney(book));
  // An outbid note once took its auction's id. Those are let in, and numbered again in bringForward.
  const isNote = (x) => (whole(x.id) || words(x.id)) && real(x.at) && words(x.kind), isCancelled = (x) => words(x.id) && place(x.from) && place(x.to) && [x.at, x.sold, x.plannedLeavesAt].every(real) && words(x.why);
  const isLeg = (x) => whole(x.n) && place(x.from) && place(x.to) && whole(x.at) && whole(x.shift) && whole(x.extra) && x.extra >= 0 && (x.pad === undefined || (whole(x.pad) && x.pad >= 0)) && Array.isArray(x.days) && x.days.every((d) => WEEK.includes(d)) && (x.follows === null || whole(x.follows)) && (x.with === undefined || x.with === null || whole(x.with)) && (x.times === undefined || Object.entries(x.times).every(([d, m]) => WEEK.includes(d) && whole(m) && m >= 0 && m < 24 * 60));
  const ofMine = (id) => (save.fleet ?? []).some((a) => a.id === id), isWeek = (t) => ofMine(t.aircraft) && all(t.legs, isLeg), isFares = (x) => Array.isArray(x.fares) && x.fares.length === 2 && x.fares.every((v) => real(v) && v > 0) && Array.isArray(x.ends) && x.ends.length === 2 && x.ends.every(place) && (x.byDay === undefined || Object.entries(x.byDay).every(([d, v]) => WEEK.includes(d) && real(v) && v > -100));
  const isRoute = (r) => words(r.id) && isFares(r) && (r.closed === undefined || real(r.closed)), isDraft = (d) => isWeek(d) && all(Object.values(d.fares ?? {}), isFares), isStation = (x) => place(x.iata) && real(x.openedAt);
  // Every flight with passengers needs its route, or the rules could not work out its fares.
  const joined = () => all(save.timetables ?? [], (t) => t.legs.every((x) => (save.routes ?? []).some((r) => r.ends.includes(x.from) && r.ends.includes(x.to)))) && all((save.flights ?? []).filter((f) => f.route), (f) => (f.landed || ofMine(f.aircraft)) && save.routes.some((r) => r.id === f.route));
  const isPayment = (x) => words(x.kind) && real(x.at) && real(x.amount) && (!['bill', 'spend', 'income'].includes(x.kind) || known(bills, x.bill));
  return Boolean(save && save.version === version && save.airline && !Object.keys(checkFounding(save.airline, founding, airports)).length && real(save.cash) && real(save.foundedAt) && (save.startedAt === undefined || real(save.startedAt)) && whole(save.nextCabinId)
    && all(save.cabins, isDesign) && optional(save.fleet, (a) => isUsableAircraft(world, a)) && optional(save.flights, isFlight) && optional(save.ledger, isPayment)
    && optional(save.routes, isRoute) && optional(save.stations, isStation) && optional(save.opened, words) && optional(save.timetables, (t) => isWeek(t) && real(t.since)) && optional(save.drafts, isDraft) && optional(save.queued, (q) => isWeek(q) && real(q.since) && real(q.cut)) && all(Object.values(save.weekNotes ?? {}), (x) => typeof x.name === 'string' && Array.isArray(x.labels) && x.labels.every(words)) && optional(save.weekViews, (x) => words(x.name) && typeof x.set === 'object') && joined() && (save.service === undefined || isUsableService(world, save.service))
    && optional(save.months, (x) => words(x.route) && [x.at, x.flights, x.seats, x.sold, x.late, x.sales, x.profit].every(real)) && optional(save.dayTotals, (x) => [x.at, x.flights, x.passengers, x.profit].every(real))
    && optional(save.notes, isNote) && optional(save.cancelled, isCancelled) && (save.books === undefined || isBooks(save.books)) && allUsable(world, save));
}

// Checks, hangars, workshops and spare engines. What this can plug into is listed at the top of sim/systems.js.
import { cleaned } from '../cabin-care.js';
import { DAY } from '../clock.js';
import { find } from '../cabin.js';
import { paint, typeFacts, typeOf } from '../fleet.js';
import { chance } from '../chance.js';
import { airportOf } from '../demand.js';
import { checkCost, checkNamed, dueAt, faultOn, hoursFor, hourlyUpkeep, isInCheck, kindsOf, needsBay, newRecord, planCheck, recordOf, ruleOf, sharesOf, stayOf, workOf, EVERY, limitOf, shopsOf } from '../maintenance.js';
import { firstBay, putStay, stayDue, toBook } from '../hangars.js';
import { caredFor } from '../personnel.js';
import { planAll } from '../planner.js';
import { enginesOn, upkeepTimes } from '../engines.js';
import { bookVisit, clearVisit, fillEngines, finishVisit, isUsableSet, keepSpare, lessWork } from '../engine-visits.js';
import { stateOf } from '../aircraft-market.js';
import { coverFor } from '../maintenance-plans.js';
import { carries, nextMidnight, planFor } from '../live.js';
import { flightsBetween } from '../timetable.js';
const RULES = ['care', 'early', 'prefer', 'cover'], MINUTE = 60 * 1000, windowMs = (world) => world.bookings.openDaysAhead * DAY;

// The save keeps planes: for each aircraft its hours and flights, when its small and medium checks were, job, the check that is booked, and stay, a medium or big one that is booked for later (sim/hangars.js). Then the rules the player set, hangars, contracts, stored engines and a log of what was done.
export const maintenance = {
  data: ['maintenance'], replaces: ['upkeep'],
  fill(world, save, mine) {
    const made = { rules: { ...world.maintenance.start }, hangars: [], contracts: [], engines: [], log: [], spares: [], covers: [], families: {}, limits: {}, airports: {}, nextId: 1, ...mine, planes: { ...mine?.planes } }, seen = { ...save, maintenance: made }; made.rules = { ...world.maintenance.start, ...made.rules };
    for (const plane of save.fleet) if (!made.planes[plane.id]) join(world, seen, plane, save.advancedTo ?? plane.leasedAt); fillEngines(world, seen, save.advancedTo ?? save.foundedAt);
    // A check for later that was booked before there was a calendar keeps its place and time.
    for (const r of Object.values(made.planes)) if (r.job && needsBay(world, r.job.kind) && !r.stay && r.job.startsAt > (save.advancedTo ?? 0) + DAY) Object.assign(r, { stay: r.job, job: null }); return made;
  },
  usable: (world, mine) => typeof mine.planes === 'object' && ['hangars', 'contracts', 'engines', 'log'].every((key) => mine[key] === undefined || Array.isArray(mine[key])) && Object.values(mine.planes).every((r) => [r.hours, r.cycles, r.small?.at, r.medium?.at].every(Number.isFinite)) && RULES.every((key) => !mine.rules || (key === 'cover' && mine.rules.cover === undefined) || world.maintenance[key].some((x) => x.id === mine.rules[key])) && Object.values(mine.families ?? {}).every((own) => Object.entries(own).every(([key, id]) => RULES.includes(key) && world.maintenance[key].some((x) => x.id === id)))
    && (mine.engines ?? []).every((s) => isUsableSet(world, s)) && Object.values(mine.planes).every((r) => [r.set, r.out?.set].every((s) => !s || isUsableSet(world, s)))
    && (mine.spares ?? []).every((s) => Number.isInteger(s.aircraft) && world.airports.some((a) => a.iata === s.iata))
    && (mine.hangars ?? []).every((h) => world.maintenance.hangars[h.kind]?.checks && Number.isInteger(h.bays)) && (mine.contracts ?? []).every((c) => shopsOf(world).some((w) => w.id === c.shop))
    && Object.values(mine.limits ?? {}).every((own) => Object.entries(own).every(([kind, most]) => world.maintenance.checks[kind] && Number.isFinite(most) && most > 0))
    && Object.values(mine.airports ?? {}).every((own) => (own.checks === undefined || world.maintenance.airportChecks.some((x) => x.id === own.checks)) && (own.who === undefined || world.maintenance.airportWho.some((x) => x.id === own.who))),
  daily(world, save, at, out) {
    const mine = (save.maintenance ??= maintenance.fill(world, save)), cared = new Set(caredFor(world, save));
    for (const plane of save.fleet) {
      if (!mine.planes[plane.id]) join(world, save, plane, at); const r = mine.planes[plane.id];
      if (r.job && r.job.until <= at) finish(world, save, plane, r, at, out);
      // The day a stay in a hangar starts, it is the work being done. A repair is finished first.
      if (r.stay && r.stay.startsAt < nextMidnight(world, save, at) && (!r.job || (r.job.kind !== 'repair' && r.job.startsAt > at))) { r.job = r.stay; delete r.stay; }
      if (r.visit && r.visit.until <= at) finishVisit(world, save, plane, at, out);
      // Nothing falls due on an aircraft without engines.
      if (r.bare) continue; if (!stayOf(world, r) && !cared.has(plane)) bookStay(world, save, plane, at, out); if (!r.job) book(world, save, plane, at, out); bookVisit(world, save, plane, at);
    }
    // The maintenance planners do theirs together, so one booking can make room for another. What they find no bay for is left to the game.
    if (cared.size) { planAll(world, save, at, out); for (const plane of cared) { const r = mine.planes[plane.id]; if (!r.bare && !stayOf(world, r)) bookStay(world, save, plane, at, out); } }
    // A spare that has been given a week isn't one any more, and one that ended up somewhere else flies back.
    mine.spares = mine.spares.filter((s) => save.fleet.some((a) => a.id === s.aircraft) && !save.timetables.some((t) => t.aircraft === s.aircraft && t.legs.length));
    for (const s of mine.spares) { const plane = save.fleet.find((a) => a.id === s.aircraft), { job } = mine.planes[s.aircraft]; if (plane.at !== s.iata && !job && !(plane.readyAt > at) && !save.flights.some((f) => f.aircraft === s.aircraft && !f.landed)) out.fly(s.aircraft, s.iata, at + world.flying.noticeMinutes * MINUTE); }
  },
  // Work is paid for at the midnight after it ends: from the log once it is done, and from the bookings while it is still to come.
  bills: (world, save, at, day) => [...workDue(save, at), ...(day > 0 && day % world.leases.rentEveryDays === 0 && save.maintenance ? [...save.maintenance.hangars.map((h) => ({ bill: 'maintenance', amount: hangarWeekly(world, h) })), ...save.maintenance.contracts.map((c) => ({ bill: 'maintenance', amount: contractWeekly(world, c) }))] : [])],
  landed(world, save, flight) { const r = save.maintenance?.planes[flight.aircraft]; if (!r) return; const hours = (flight.landsAt - flight.leavesAt) / DAY * 24; r.hours += hours; r.cycles += 1; if (r.set) { r.set.hours += hours; r.set.since += hours; } },
  changed(world, save, what, out) {
    const mine = save.maintenance; if (!mine) return;
    if (what.kind === 'aircraft-left') { const id = what.aircraft?.id ?? what.aircraft ?? what.id; keepSpare(world, save, mine.planes[id], what.aircraft?.registration, out.at); delete mine.planes[id]; }
    if (what.kind === 'week-started') { const plane = save.fleet.find((a) => a.id === what.aircraft); if (plane) clearVisit(save, plane, out.at); }
    for (const plane of save.fleet) if (!mine.planes[plane.id]) join(world, save, plane, out.at);
    if (what.kind === 'cancelled') breakDown(world, save, what.flight, what.flight.why, out);
  },
  // A spare flies instead of an aircraft that broke down, is in a check, or is stuck somewhere else because of it.
  standIn(world, save, flight, why, out) {
    const { faults, inCheck } = world.maintenance; if (![faults.why, inCheck, world.flying.cancelled.away].includes(why)) return null; const spare = coverFor(world, save, flight, out.at); if (!spare) return null;
    const plane = save.fleet.find((a) => a.id === flight.aircraft), mine = save.maintenance; breakDown(world, save, flight, why, out); mine.covers = [{ at: out.at, spare: spare.registration, plane: plane.registration, number: flight.number, from: flight.from, to: flight.to, why }, ...mine.covers].slice(0, world.maintenance.keepLog); return spare.id;
  },
  // Engine workshops are paid for a little with each flight, inside everyday upkeep. Older engines need one more often.
  costs(world, save, flight) { const set = enginesOn(world, save, flight.plane); return { upkeep: hourlyUpkeep(world, flight.craft) * flight.hours * (world.maintenance.shares.everyday + upkeepTimes(world, set, flight.leavesAt) - 1) }; },
  // Checks nobody has booked, while there is still time to choose. After that the game does it.
  notices(world, save, now) {
    const { warnDays } = world.maintenance.stays, list = toBook(world, save, now).filter((x) => x.due <= now + warnDays * DAY); if (!list.length) return []; const [{ plane, kind, due }] = list, days = Math.max(0, Math.floor((due - now) / DAY)), when = days > 1 ? `in ${days} days` : 'now';
    return [{ title: list.length > 1 ? `${list.length} Aircraft Need a Hangar Bay` : `${plane.registration} Needs a Hangar Bay`, text: `${list.length > 1 ? `The first is ${plane.registration}, whose` : 'Its'} ${checkNamed(world, kind).name} is due ${when}. Book it, or the game takes the first bay that is free, which costs more.`, page: `maintenance/plan/${plane.id}/${kind}` }];
  },
  problems: (world, save, { aircraft, legs }) => (legs.length && save.maintenance?.planes[aircraft]?.bare ? [{ title: 'No Engines', text: 'This aircraft has no engines. Put a set on it from its own page first.' }] : []),
  grounded: (world, save, plane, flight) => isInCheck(save, plane, flight),
  holds(world, save, plane, flight) {
    const r = save.maintenance?.planes[plane.id]; if (!r) return null; const { job } = r;
    if (r.bare && flight.leavesAt > r.bare) return { cancel: 'No Engines' };
    if (r.visit && flight.leavesAt >= r.visit.startsAt && flight.leavesAt < r.visit.until) return { until: r.visit.until, why: world.maintenance.inCheck };
    if (job && flight.leavesAt >= job.startsAt && flight.leavesAt < job.until) return { until: job.until, why: job.kind === 'repair' ? world.maintenance.faults.why : world.maintenance.inCheck };
    const fault = carries(flight) ? faultOn(world, save, plane, flight) : null; return fault ? { until: flight.leavesAt + fault.minutes * MINUTE, why: world.maintenance.faults.why } : null;
  },
  tells: {
    checked: (world, save, note, fmt) => ({ title: `${checkNamed(world, note.check).name} Done`, text: `${note.registration} is out of its ${checkNamed(world, note.check).name.toLowerCase()} by ${note.name}. It cost ${fmt.money(note.cost)}.`, page: 'maintenance' }),
    booked: (world, save, note, fmt) => ({ title: `${checkNamed(world, note.check).name} Booked`, text: `${note.registration} goes to ${note.name} on ${fmt.date(note.startsAt, airportOf(world, save.airline.home).zone)}, until ${fmt.date(note.until, airportOf(world, save.airline.home).zone)}. No flights are sold for those days.`, page: 'maintenance' }),
    planned: (world, save, note, fmt) => {
      const { zone } = airportOf(world, save.airline.home), on = (ms) => fmt.date(ms, zone), saves = note.saves > 0 ? `, which saves ${fmt.money(note.saves)}` : '', { swap, moved, out } = note;
      const why = swap ? `It swaps weeks with ${swap.registration} on ${on(swap.at)} to be there${saves}.` : moved ? `${moved.registration} moves to ${on(moved.at)} to make room${saves}.` : out ? `That is the cheapest way, counting ${fmt.count(out, 'flight', 'flights')} left out. None were on sale yet.` : 'It fits between its flights.';
      return { title: `${checkNamed(world, note.check).name} Planned`, text: `${note.registration} goes to ${note.name} in ${airportOf(world, note.iata).city} on ${on(note.startsAt)}, for ${fmt.money(note.cost)} in all. ${why}`, page: 'maintenance' };
    },
    'engines-away': (world, save, note, fmt) => ({ title: 'Engines at the Workshop', text: `${note.registration}’s engines are there until ${fmt.date(note.until, airportOf(world, save.airline.home).zone)}. ${note.how === 'spare' ? 'It flies on your spare set until then.' : note.how === 'check' ? 'It is done in the same stay as its check.' : `It flies on a hired set until then.${note.cost ? ` With so many hired at once, this one cost ${fmt.money(note.cost)} more.` : ''}`}`, page: 'engine-storage' }),
    fault: (world, save, note, fmt) => ({ title: 'Aircraft Broke Down', text: `${note.registration} has a serious fault at ${airportOf(world, note.iata).city}. The repair costs ${fmt.money(note.cost)}, and it can fly again on ${fmt.date(note.until, airportOf(world, save.airline.home).zone)}.`, page: 'maintenance' }),
  },
};

// A bad fault keeps the aircraft on the ground until it is mended.
function breakDown(world, save, f, why, out) {
  const r = save.maintenance.planes[f.aircraft]; if (!r || why !== world.maintenance.faults.why) return;
  const plane = save.fleet.find((a) => a.id === f.aircraft), fault = faultOn(world, save, plane, f); if (!fault) return; const until = f.plannedLeavesAt + fault.minutes * MINUTE, cost = Math.round(checkCost(world, save, plane, 'small', out.at) * world.maintenance.faults.repairShare * world.maintenance.callOut.price.small);
  if (r.job && needsBay(world, r.job.kind)) r.stay = r.job;
  r.job = { kind: 'repair', place: 'call-out', name: world.maintenance.callOut.name, iata: f.from, cost, startsAt: f.plannedLeavesAt, until, resumesAt: f.plannedLeavesAt }; out.tell('fault', { registration: plane.registration, iata: f.from, until, cost });
}
const workDue = (save, at) => (save.maintenance ? [...save.maintenance.log.filter((x) => x.paidAt === at && x.cost > 0), ...Object.entries(save.maintenance.planes).flatMap(([id, r]) => workOf(r).filter((job) => job.until <= at && job.until > at - DAY).map((job) => ({ aircraft: Number(id), cost: job.cost })))].map((x) => ({ bill: 'maintenance', amount: x.cost, aircraft: x.aircraft })) : []);
// Starts keeping count for an aircraft. One leased before this page existed is never close to its big check on the first day.
function join(world, save, plane, at) {
  if (plane.checkedAt === undefined) { const { checkedAt, checkDue } = stateOf(world, plane, at), most = world.maintenance.startsUsed.share * (checkDue - checkedAt); if (at - checkedAt > most) plane.checkedAt = Math.round(at - most); }
  save.maintenance.planes[plane.id] = newRecord(world, save, plane, at);
}
// Where an aircraft stands between its flights, from one moment on. With no week it stands still.
// Nights when its engines are changed are left out: visit is that work, or null to count them.
export function stopsOf(world, save, plane, from, until, visit = recordOf(save, plane)?.visit) {
  const known = save.flights.filter((f) => f.aircraft === plane.id && !f.landed).sort((a, b) => a.plannedLeavesAt - b.plannedLeavesAt), t = save.timetables.find((x) => x.aircraft === plane.id), plan = planFor(world, plane, save), sold = save.onSaleUntil ?? from + windowMs(world);
  const later = t?.legs.length ? flightsBetween(plan, t.legs, Math.max(sold, t.since), until).map((f) => ({ from: f.from, to: f.to, leavesAt: f.leavesAt, landsAt: f.landsAt })) : [], all = [...known.map((f) => ({ from: f.from, to: f.to, leavesAt: f.leavesAt, landsAt: f.landsAt })), ...later], gap = world.flying.boardingMinutes * MINUTE, stops = [];
  let here = plane.at, since = from;
  for (const f of all) { if (f.leavesAt - gap > since && f.leavesAt > from) stops.push({ at: here, from: since, until: f.leavesAt - gap }); here = f.to; since = Math.max(from, f.landsAt + gap); }
  if (!t?.legs.length) stops.push({ at: here, from: since, until: Infinity }); const free = visit && !visit.withCheck ? lessWork(stops, visit) : stops, stay = recordOf(save, plane)?.stay; return stay ? lessWork(free, { startsAt: stay.startsAt, until: stay.resumesAt }) : free;
}
export const soldUntil = (world, save, at) => save.onSaleUntil ?? at + windowMs(world);
export const weekOf = (world, save, plane, at) => { const t = save.timetables.find((x) => x.aircraft === plane.id); if (!t?.legs.length) return { hours: 0, cycles: 0 }; const list = flightsBetween(planFor(world, plane, save), t.legs, Math.max(at, t.since), Math.max(at, t.since) + world.leases.rentEveryDays * DAY); return { hours: list.reduce((n, f) => n + f.hours, 0), cycles: list.length }; };
// Which check the game would book next, if one is close enough: a medium or big one that nobody has booked in time, and small ones by the player's rule. One that a booked stay comes before is done there.
export function nextCheck(world, save, plane, at) {
  const r = recordOf(save, plane); if (r?.bare) return null; const stay = r?.stay, need = stay ? null : stayDue(world, save, plane, at); if (need && need.due <= at + world.maintenance.stays.bookDays * DAY) return need.kind;
  const shares = sharesOf(world, save, plane, at), from = 1 - ruleOf(world, save, 'early', plane).share, kind = kindsOf(world, save, plane).find((x) => !needsBay(world, x) && shares[x] >= from); return kind && !(stay && stay.startsAt <= dueAt(world, save, plane, kind, at, weekOf(world, save, plane, at))) ? kind : null;
}
function search(world, save, plane, kind, at, only, strict) {
  const long = hoursFor(world, save, plane, kind) * (world.maintenance.callOut.takes[kind] ?? 1), sold = soldUntil(world, save, at);
  return planCheck(world, save, plane, kind, stopsOf(world, save, plane, at, sold + world.maintenance.planDays * DAY + 2 * long * 60 * MINUTE), sold, only, strict);
}
// A check that is due, but isn't booked by itself because of the spending limit or an airport's rule: { kind, why, job }, or null. job is the cheapest one it could have.
export function waitingFor(world, save, plane, at) {
  const r = recordOf(save, plane), kind = r && !r.job ? nextCheck(world, save, plane, at) : null; if (!kind || search(world, save, plane, kind, at, null, true)) return null;
  const job = search(world, save, plane, kind, at, null, false); if (!job) return null; const limit = limitOf(world, save, plane, kind); return { kind, job, limit, why: limit !== null && job.cost > limit ? 'limit' : 'airport' };
}
function bookStay(world, save, plane, at, out) {
  const need = stayDue(world, save, plane, at), job = need && need.due <= at + world.maintenance.stays.bookDays * DAY ? firstBay(world, save, plane, need.kind, at) : null; if (!job) return;
  putStay(world, save, plane, { ...job, by: 'game' }, at); out.tell('booked', { check: need.kind, registration: plane.registration, name: job.name, startsAt: job.startsAt, until: job.until, by: 'game' });
}
function book(world, save, plane, at, out) {
  const kind = nextCheck(world, save, plane, at); if (!kind || needsBay(world, kind)) return null; const r = recordOf(save, plane), job = search(world, save, plane, kind, at, null, true); if (!job) return null;
  r.job = job; if (job.resumesAt > job.until || job.until - job.startsAt > DAY) out.tell('booked', { check: kind, registration: plane.registration, name: job.name, startsAt: job.startsAt, until: job.until }); return job;
}
function finish(world, save, plane, r, at, out) {
  const { job } = r, mine = save.maintenance, reset = () => ({ at: job.until, hours: r.hours, cycles: r.cycles }); r.job = null; const { id } = world.maintenance.engines.inspection;
  if (job.kind === id) r.inspect = reset(); else if (job.kind !== 'repair') { cleaned(save, plane.id); r.small = reset(); if (r.apart && job.kind !== 'small') r.inspect = reset(); if (job.kind !== 'small') r.medium = reset(); if (job.kind === 'big') plane.checkedAt = job.until; }
  mine.log = [{ at: job.until, paidAt: at, aircraft: plane.id, registration: plane.registration, kind: job.kind, name: job.name, cost: job.cost }, ...mine.log].slice(0, world.maintenance.keepLog);
  if (job.kind === 'medium' || job.kind === 'big') { paint(plane); out.tell('checked', { check: job.kind, registration: plane.registration, name: job.name, cost: job.cost }); }
}

// For ctx.act('maintenance', ...).
// A family without a rule of its own follows the airline's. value null takes its own rule away.
export function setRule(mine, key, value, family = null) {
  if (!family) { mine.rules = { ...mine.rules, [key]: value }; return; }
  const { [key]: _, ...rest } = mine.families[family] ?? {}, own = value ? { ...rest, [key]: value } : rest, { [family]: __, ...others } = mine.families; mine.families = Object.keys(own).length ? { ...others, [family]: own } : others;
}
// Has an aircraft's engines inspected apart from its small check, or together with it again.
export function setApart(world, save, planeId, apart) {
  const r = save.maintenance.planes[planeId], { id } = world.maintenance.engines.inspection; if (Boolean(r.apart) === apart) return {};
  if (apart) { r.apart = true; r.inspect = { ...r.small }; } else { delete r.apart; delete r.inspect; if (r.job?.kind === id && r.job.startsAt > save.advancedTo) r.job = null; } return {};
}
// The most to pay for one kind of check, for one family or for every aircraft. most null takes the limit away.
export function setLimit(world, mine, kind, most, family = null) {
  if (most !== null && !(Number.isFinite(most) && most > 0)) return { problem: { kind: 'limit' } }; const key = family ?? EVERY, own = { ...mine.limits[key] }; if (most === null) delete own[kind]; else own[kind] = Math.round(most);
  const { [key]: _, ...others } = mine.limits; mine.limits = Object.keys(own).length ? { ...others, [key]: own } : others; return {};
}
// One airport's own rule. key is checks or who, and the first choice of each is the same as having no rule.
export function setAirportRule(world, mine, iata, key, value) {
  const list = { checks: world.maintenance.airportChecks, who: world.maintenance.airportWho }[key], own = { ...mine.airports[iata] }; if (!list?.some((x) => x.id === value)) return { problem: { kind: 'rule' } }; if (value === list[0].id) delete own[key]; else own[key] = value;
  const { [iata]: _, ...others } = mine.airports; mine.airports = Object.keys(own).length ? { ...others, [iata]: own } : others; return {};
}
export const hangarPrice = (world, kind, body, bays) => Math.round(world.maintenance.hangars[kind].bay * world.maintenance.hangars.sizes[body] * bays);
export const hangarWeekly = (world, h) => Math.round(world.maintenance.hangars[h.kind].weekly * world.maintenance.hangars.sizes[h.body] * h.bays);
export const contractWeekly = (world, c) => { const shop = find(shopsOf(world), c.shop); return Math.round(Math.max(...shop.bodies.map((b) => world.maintenance.contract.weekly[b])) * (shop.airline ? world.maintenance.airlineBays.weeklyTimes : 1) * c.bays); };
// How many bays one airline can hold at a place. An airline rents out only the ones it can spare.
export const mostBaysAt = (world, shop) => (shop.airline ? Math.min(shop.bays, world.maintenance.contract.mostBays) : world.maintenance.contract.mostBays);
export function buildHangar(world, save, out, { kind, body, bays, iata }, now) {
  const rules = world.maintenance.hangars, cost = hangarPrice(world, kind, body, bays); if (!save.stations.some((s) => s.iata === iata) && iata !== save.airline.home) return { problem: { kind: 'station' } }; if (!Number.isInteger(bays) || bays < 1 || bays > rules.mostBays) return { problem: { kind: 'bays' } }; if (!out.canPay(cost)) return { problem: { kind: 'cash', short: cost - save.cash } };
  const mine = save.maintenance, id = mine.nextId++, [least, most] = rules.buildDays, days = Math.round(least + (most - least) * chance(`${save.seed}:hangar:${id}`, world.chance)); mine.hangars = [...mine.hangars, { id, kind, body, bays, iata, builtAt: now, cost, readyAt: now + days * DAY }]; out.pay('maintenance', cost, { hangar: id }); return { days };
}
export function sellHangar(world, save, out, id) {
  const mine = save.maintenance, h = mine.hangars.find((x) => x.id === id); if (!h || Object.values(mine.planes).flatMap(workOf).some((job) => job.place === `hangar-${id}`)) return { problem: { kind: 'busy' } };
  mine.hangars = mine.hangars.filter((x) => x !== h); out.receive('maintenance', h.cost * world.maintenance.hangars.sellShare, { hangar: id }); return {};
}
export function setContract(world, save, out, shop, bays) {
  const mine = save.maintenance, was = mine.contracts.find((c) => c.shop === shop), more = bays - (was?.bays ?? 0); if (!Number.isInteger(bays) || bays < 0 || bays > mostBaysAt(world, find(shopsOf(world), shop))) return { problem: { kind: 'bays' } };
  // An aircraft booked into a rented bay needs it until the work is done.
  if (more < 0 && find(shopsOf(world), shop).airline && Object.values(mine.planes).flatMap(workOf).filter((job) => job.place === shop).length > bays) return { problem: { kind: 'busy' } };
  const due = more > 0 ? contractWeekly(world, { shop, bays: more }) : 0; if (!out.canPay(due)) return { problem: { kind: 'cash', short: due - save.cash } };
  mine.contracts = [...mine.contracts.filter((c) => c !== was), ...(bays ? [{ shop, bays }] : [])]; if (due) out.pay('maintenance', due, { shop }); return {};
}

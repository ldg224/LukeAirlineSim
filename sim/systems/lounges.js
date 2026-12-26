// Lounges. What this can plug into is listed at the top of sim/systems.js.
import { airportOf, routeId } from '../demand.js';
import { craftOf } from '../fleet.js';
import { MINUTE, DAY, WEEK, localAt, weekday } from '../clock.js';
import { refMonday } from '../timetable.js';
import { gatePlan } from '../gates.js';
import { profileOn, routeHours } from '../service.js';
import { airlineOf } from '../airlines.js';
import { playerAlliance } from '../alliance.js';
import { guestsOf } from './partnerships.js';
import { hasLounge, loungeFacts, guestsFor, weeklyCost, loungeFor, isUsableDesign, refitCost, designOf, roleOf, comesFor, accessOf, ownFor, sharedBy, usualTerminal, tiersOf } from '../lounges.js';

const whole = Number.isInteger, due = (x, day) => x.open && day > x.since && !((day - x.since) % WEEK.length), dayLong = DAY / MINUTE;
const add = (list, value) => list.reduce((sum, x) => sum + value(x), 0);

// A normal week of flights at one airport: { at: minutes into the week, ends, hours, terminal, cabins: people likely to be in each }. They leave from it, or land there for an arrivals lounge.
export function flightsPast(world, save, iata, role, now) {
  const { zone } = airportOf(world, iata), crafts = new Map();
  return gatePlan(world, save, iata, refMonday(now) * DAY).map((t) => {
    if (!crafts.has(t.aircraft)) { const people = {}; for (const c of craftOf(world, save.fleet.find((a) => a.id === t.aircraft)).cabins) people[c.class] = (people[c.class] ?? 0) + c.seats * world.lounges.fullShare; crafts.set(t.aircraft, people); }
    const landing = role === 'arrivals', ends = landing ? [t.from, iata] : [iata, t.to], { day, minutes } = localAt(landing ? t.landsAt : t.leavesAt, zone), abroad = airportOf(world, ends[0]).country !== airportOf(world, ends[1]).country;
    return { at: WEEK.indexOf(weekday(day)) * dayLong + minutes, ends, hours: routeHours(world, ...ends), terminal: t.gate?.terminal ?? usualTerminal(world, iata, abroad), cabins: crafts.get(t.aircraft) };
  });
}
// Everyone who would visit one lounge in a week. It counts as open, so this also works for one that is only an idea. past is what flightsPast gave for its airport.
export function visitsTo(world, save, x, past) {
  const role = roleOf(world.lounges, x.role), list = [...(save.lounges?.list ?? []).filter((l) => l.id !== x.id), { ...x, open: true }], as = { ...save, lounges: { ...save.lounges, list } };
  return past.map((f) => {
    const profile = profileOn(world, save, ...f.ends), partOf = (kind) => ownFor(world, as, { at: x.at, role: x.role, terminal: f.terminal, rank: accessOf(world, save, profile, kind) }).find((y) => y.lounge.id === x.id)?.share ?? 0;
    return { at: f.at, n: add(Object.entries(f.cabins), ([kind, n]) => n * partOf(kind)) * comesFor(world, role, f.hours) };
  });
}
// Guests a week from airlines that pay to use one of our lounges, and from alliance members when its tier is open to them.
export const hostedIn = (world, save, id) => add((save.partnerships?.deals ?? []).filter((d) => d.kind === 'host' && d.lounge === id), (d) => d.guests);
export function alliedIn(world, save, x, now) {
  const tiers = tiersOf(world, save), rank = (l) => tiers.findIndex((t) => t.id === l.tier), can = (save.lounges?.list ?? []).filter((l) => l.at === x.at && l.role === x.role && l.open && tiers[rank(l)]?.allies), share = sharedBy(world, can.filter((l) => rank(l) === Math.max(...can.map(rank)))).find((y) => y.lounge.id === x.id)?.share;
  if (x.role === 'arrivals' || !share) return 0; const { day } = localAt(now, airportOf(world, save.airline.home).zone);
  return share * add((playerAlliance(world, save)?.members ?? []).filter((id) => !airlineOf(world, id).lounges.some((l) => l.airport === x.at)), (id) => guestsOf(world, save, id, x.at, day));
}
function count(world, save, x, now, past = flightsPast(world, save, x.at, x.role, now)) {
  const g = guestsFor(visitsTo(world, save, x, past), roleOf(world.lounges, x.role).stayMinutes), allied = alliedIn(world, save, x, now), others = hostedIn(world, save, x.id) + allied;
  Object.assign(x, { peak: Math.round(g.peak + others * world.partnerships.lounges.peakShare), guests: Math.round(g.week + others), allied: Math.round(allied) });
}
export const recount = (world, save, x) => count(world, save, x, save.advancedTo);
// Counts one airport again: which terminal each route uses, then the guests in every lounge there.
function settle(world, save, at, now) {
  const { lounges: mine } = save, here = mine.list.filter((x) => x.at === at), spots = {};
  if (!here.length) { delete mine.spots[at]; return; }
  const past = Object.fromEntries(world.lounges.roles.filter((r) => here.some((x) => x.role === r.id)).map((r) => [r.id, flightsPast(world, save, at, r.id, now)]));
  for (const [role, list] of Object.entries(past)) {
    const routes = new Map(); for (const f of list) { const id = routeId(...f.ends), seen = routes.get(id) ?? new Map(); seen.set(f.terminal, (seen.get(f.terminal) ?? 0) + 1); routes.set(id, seen); }
    spots[role] = Object.fromEntries([...routes].map(([id, seen]) => { const all = add([...seen.values()], (n) => n); return [id, [...seen].map(([terminal, n]) => [terminal, n / all])]; }));
  }
  mine.spots[at] = spots; for (const x of here) if (x.open) count(world, save, x, now, past[x.role]);
}
// The airline as it would be with one more lounge open, or one of its own changed. For looking only.
export function withLounge(world, save, x, now) {
  const { lounges: mine } = save, next = { ...save, lounges: { ...mine, spots: { ...mine.spots }, list: [...mine.list.filter((l) => l.id !== x.id).map((l) => ({ ...l })), { ...x, open: true, condition: 100, allied: 0 }] } }; settle(world, next, x.at, now); return next;
}
const places = (save) => [...new Set(save.lounges.list.map((x) => x.at))], sell = (save, at, out) => { const near = save.routes.filter((r) => r.ends.includes(at)).map((r) => r.id); if (near.length) out.resell(...near); };
const again = (world, save, out, at) => { settle(world, save, at, out.at); sell(save, at, out); }, againAll = (world, save, out) => places(save).forEach((at) => again(world, save, out, at));

// Lounges from before tiers let cabins in one by one. Each takes the lowest tier that fits, and the profiles say the rest, so the same people come in.
function ranked(world, save, mine) {
  const old = mine.list.filter((x) => x.cabins); if (!old.length) return; const { access, tiers } = world.lounges, classes = world.cabin.classes.map((c) => c.id), top = [...tiers].reverse(), usual = (kind) => access[kind] ?? null, rank = (id) => tiers.findIndex((t) => t.id === id);
  const lowest = (x) => Math.min(...x.cabins.map((c) => Math.max(0, rank(usual(c))))), inside = new Map(old.map((x) => [x, x.cabins])); for (const x of old) { x.tier = tiers[lowest(x)].id; delete x.cabins; }
  for (const kind of classes) {
    if ([...inside].every(([x, cabins]) => cabins.includes(kind) === rank(x.tier) <= rank(usual(kind)))) continue;
    const may = [...inside].filter(([, cabins]) => cabins.includes(kind)).map(([x]) => x.tier), best = top.find((t) => may.includes(t.id))?.id ?? null; for (const p of save.service?.profiles ?? []) p.cabins[kind].lounge = best;
  }
}

export const lounges = {
  data: ['lounges'],
  // tier is who may come in and terminal null is every terminal. spots is which terminals each route uses, at airports with a lounge.
  fill(world, save, mine) {
    const next = { list: [], nextId: 1, spots: {}, tiers: world.lounges.tiers.map((t) => ({ ...t })), ...mine };
    next.list = next.list.map((x) => ({ role: world.lounges.roles[0].id, terminal: null, showerGrade: 1, allied: 0, ...x })); next.nextTier ??= Math.max(...next.tiers.map((t) => t.id)) + 1; ranked(world, save, next); return next;
  },
  usable: (world, mine) => whole(mine.nextId) && Array.isArray(mine.list) && mine.list.every((x) => whole(x.id) && Boolean(airportOf(world, x.at)) && typeof x.name === 'string' && [x.opens, x.since, x.condition, x.peak, x.guests].every(Number.isFinite) && (Array.isArray(x.cabins) || Boolean(mine.tiers?.some((t) => t.id === x.tier))) && isUsableDesign(world, x)) && (mine.tiers === undefined || (Array.isArray(mine.tiers) && mine.tiers.length > 0 && mine.tiers.every((t) => whole(t.id) && typeof t.name === 'string') && new Set(mine.tiers.map((t) => t.id)).size === mine.tiers.length)),
  daily(world, save, at, out) {
    const { lounges: mine } = save; if (!mine) return; const changed = new Set(), weekly = new Set();
    for (const x of mine.list) {
      if (!x.open && out.day >= x.opens) { x.open = true; x.since = out.day; changed.add(x.at); out.tell('opened', { lounge: x.id, name: x.name, place: x.at }); }
      else if (due(x, out.day)) {
        const paid = x.allied * (world.partnerships.allianceGuest - loungeFacts(world, x).perGuest * world.economy.costTimes.service); if (paid > 0) out.receive('partners', paid); if (paid < 0) out.pay('partners', -paid);
        const was = x.condition; x.condition = Math.max(0, x.condition - world.lounges.wearAWeek); weekly.add(x.at); if (was >= world.lounges.tellBelow && x.condition < world.lounges.tellBelow) out.tell('worn', { lounge: x.id, name: x.name, place: x.at });
      }
    }
    for (const place of new Set([...changed, ...weekly])) settle(world, save, place, at); for (const place of changed) sell(save, place, out);
  },
  changed(world, save, what, out) { if (save.lounges && ['week-started', 'week-stopped'].includes(what.kind)) for (const at of places(save)) settle(world, save, at, out.at); },
  bills: (world, save, at, day) => (save.lounges?.list ?? []).filter((x) => due(x, day)).map((x) => ({ bill: 'lounges', amount: weeklyCost(world, loungeFacts(world, x), x.guests) })),
  // Food and drink for the people from this flight who come in, where they leave and where they land. sold may be a guess.
  costs(world, save, f, sold) {
    if (!hasLounge(world, save, f.from, f.to)) return null;
    const { craft } = f, ends = [f.from, f.to], hours = routeHours(world, ...ends), kinds = [...new Set(craft.cabins.map((c) => c.class))], people = (kind) => f.by?.[kind] ?? (sold * add(craft.cabins.filter((c) => c.class === kind), (c) => c.seats)) / craft.seats;
    const cost = add(world.lounges.roles, (role) => add(kinds, (kind) => (loungeFor(world, save, { at: role.id === 'arrivals' ? f.to : f.from, role: role.id, kind, ends })?.perGuest ?? 0) * people(kind)) * comesFor(world, role, hours));
    return cost ? { lounges: cost * world.economy.costTimes.service } : null;
  },
  notices: (world, save) => (save.lounges?.list ?? []).filter((x) => x.open && x.condition < world.lounges.tellBelow).map((x) => ({ title: `${x.name} Is Worn`, text: 'Guests notice. A refit makes it new again.', page: 'lounges' })),
  tells: {
    opened: (world, save, note) => ({ title: 'Lounge Open', text: `${note.name} in ${airportOf(world, note.place).city} has opened its doors.`, page: 'lounges' }),
    worn: (world, save, note) => ({ title: 'Lounge Getting Worn', text: `${note.name} in ${airportOf(world, note.place).city} needs a refit.`, page: 'lounges' }),
  },
};

// A lounge for every terminal takes a place in each of them.
export const roomAt = (world, mine, at, terminal) => mine.list.filter((x) => x.at === at && (x.terminal === null || terminal === null || x.terminal === terminal)).length < world.lounges.mostAtTerminal;
const noTier = (mine, tier) => !mine.tiers.some((t) => t.id === tier);
export function buildLounge(world, save, mine, out, { at, name, tier, role, terminal, design }) {
  const { cost, days, seats } = loungeFacts(world, { ...design, role }); if (!isUsableDesign(world, design) || !seats || noTier(mine, tier)) return { problem: { kind: 'design' } }; if (!roomAt(world, mine, at, terminal)) return { problem: { kind: 'most' } }; if (!out.canPay(cost)) return { problem: { kind: 'cash' } };
  mine.list.push({ id: mine.nextId, at, name, tier, role, terminal, ...designOf(design), built: out.day, opens: out.day + days, since: out.day, open: false, condition: 100, peak: 0, guests: 0, allied: 0 }); mine.nextId += 1; out.pay('lounges', cost); return {};
}
export function refitLounge(world, save, mine, out, id, { name, tier, role, design }) {
  const x = mine.list.find((l) => l.id === id), cost = refitCost(world, x, design), { days, seats } = loungeFacts(world, { ...design, role }); if (!isUsableDesign(world, design) || !seats || noTier(mine, tier)) return { problem: { kind: 'design' } }; if (!out.canPay(cost)) return { problem: { kind: 'cash' } };
  Object.assign(x, designOf(design), { name, tier, role, open: false, opens: out.day + days, condition: 100 }); out.pay('lounges', cost); again(world, save, out, x.at); return {};
}
export function closeLounge(world, save, mine, out, id) { const x = mine.list.find((l) => l.id === id); mine.list = mine.list.filter((l) => l !== x); again(world, save, out, x.at); }
// Its name, tier and role can change on any day.
export function admit(world, save, mine, out, id, { name, tier, role }) { const x = mine.list.find((l) => l.id === id); if (noTier(mine, tier)) return { problem: { kind: 'design' } }; Object.assign(x, { name, tier, role }); again(world, save, out, x.at); return {}; }

export function addTier(world, mine, name) { if (!name.trim()) return { problem: { kind: 'name' } }; if (mine.tiers.length >= world.lounges.mostTiers) return { problem: { kind: 'tiers' } }; mine.tiers.push({ id: mine.nextTier, name: name.trim(), allies: false }); mine.nextTier += 1; return {}; }
export function changeTier(world, save, mine, out, id, { name, allies }) { if (name !== undefined && !name.trim()) return { problem: { kind: 'name' } }; const t = mine.tiers.find((x) => x.id === id); if (name !== undefined) t.name = name.trim(); if (allies !== undefined) { t.allies = allies; againAll(world, save, out); } return {}; }
// by is 1 for a higher rank, or -1 for a lower one.
export function moveTier(world, save, mine, out, id, by) {
  const from = mine.tiers.findIndex((t) => t.id === id), to = from + by; if (!mine.tiers[to]) return {}; keepAccess(world, save); [mine.tiers[from], mine.tiers[to]] = [mine.tiers[to], mine.tiers[from]]; againAll(world, save, out); return {};
}
// Cabins that used a deleted tier move to the one below it.
export function deleteTier(world, save, mine, out, id) {
  if (mine.list.some((x) => x.tier === id) || mine.tiers.length < 2) return { problem: { kind: 'used' } }; keepAccess(world, save); const below = mine.tiers[mine.tiers.findIndex((t) => t.id === id) - 1]?.id ?? null;
  setAccess(save, (p, kind) => (p.cabins[kind].lounge === id ? below : p.cabins[kind].lounge)); mine.tiers = mine.tiers.filter((t) => t.id !== id); againAll(world, save, out); return {};
}
// Before the ranks change, writes down the tier each cabin uses now, so nobody gains or loses a lounge by accident.
function keepAccess(world, save) { const tiers = tiersOf(world, save); setAccess(save, (p, kind) => tiers[accessOf(world, save, p, kind)]?.id ?? null); }
// Profiles are shared with the airline as it was before, so a change makes new ones.
function setAccess(save, tier) { save.service = { ...save.service, profiles: save.service.profiles.map((p) => ({ ...p, cabins: Object.fromEntries(Object.entries(p.cabins).map(([kind, c]) => [kind, { ...c, lounge: tier(p, kind) }])) })) }; }

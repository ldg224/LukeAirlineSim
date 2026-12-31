// Codeshares between two real players in one alliance. The records are kept with the contracts (sim/agreements.js) and answered the same way, and deal in the terms tells them apart.
// Each game works out its own side from its own flights and the other's card. The trips themselves are found and shared out in sim/connections.js.
import { isAirline, playerOf, STATES } from './agreements.js';
import { DAY, MINUTE, WEEK, localAt, momentOf, weekday } from './clock.js';
import { airportOf, routeId } from './demand.js';
import { kindOf } from './living-costs.js';
import { marketAt, marketOf } from './live.js';
import { allies } from './partnerships.js';
import { legsOf, reallyFlown } from './players.js';
import { usualTimes } from './service.js';

const real = Number.isFinite, DEAL = 'codeshare';

// ---- Terms and records ----
export const termsFor = (commission) => ({ deal: DEAL, commission });
function readShareTerms({ partnerships: { commission: { least, most, step } } }, raw) { const { deal, commission: c } = raw ?? {}; return deal === DEAL && real(c) && c >= least && c <= most && Number.isInteger((c - least) / step) ? termsFor(c) : null; }
export const isShareTerms = (world, raw) => Boolean(readShareTerms(world, raw));
// The latest it can last, which is what the store keeps it until.
export const shareOver = (world, until) => until + world.codeshares.mostWeeks * WEEK.length * DAY;
// One record from the store, or null when it isn't one of these or can't be used.
export function readShare(world, raw) {
  try {
    const { slot, version, state, from, to, made, until, over, answered, notice, by, text } = raw; if (!isAirline(from) || !isAirline(to) || playerOf(from) === playerOf(to) || !STATES.includes(state) || !slot.startsWith(`${playerOf(from)}-`) || ![made, until, over].every(real) || text.length > world.agreements.mostLetters) return null;
    const terms = readShareTerms(world, JSON.parse(text)); if (!terms || over !== shareOver(world, until) || (state === 'signed' && !real(answered)) || (notice !== undefined && (!real(notice) || ![from, to].includes(by)))) return null;
    return { ref: `${slot}.${made}`, slot, version, state, from, to, made, until, over, ...(answered !== undefined && { answered }), ...(notice !== undefined && { notice, by }), terms };
  } catch { return null; }
}

// ---- Dates ----
// The first midnight after a moment, by the clock contracts share, so both games come to the same.
const midnightAfter = (world, ms) => momentOf(localAt(ms, world.agreements.zone).day + 1, 0, world.agreements.zone);
export function shareSpan(world, c) { if (c.state !== 'signed') return null; const begins = midnightAfter(world, c.answered); return { begins, ends: c.notice === undefined ? c.over : Math.max(begins, Math.min(c.over, midnightAfter(world, c.notice + world.codeshares.noticeDays * DAY))) }; }
// Where it stands: offered, late (nobody answered in time), declined, withdrawn, signed (not begun yet), running or over.
export function shareStanding(world, c, now) { if (c.state === 'offered') return now > c.until ? 'late' : 'offered'; if (c.state !== 'signed') return c.state; const { begins, ends } = shareSpan(world, c); return now >= ends || begins >= ends ? 'over' : now >= begins ? 'running' : 'signed'; }
export const isLive = (world, c, now) => ['offered', 'signed', 'running'].includes(shareStanding(world, c, now));
export const partnerIn = (c, me) => (c.from === me ? c.to : c.from);

// ---- Who shares with whom ----
// Whether both have been in one alliance ever since they agreed. An airline that leaves and comes back has to ask again.
export function isBound(save, c) {
  if (c.state !== 'signed') return true; const [a, b] = [c.from, c.to].map((id) => save.alliance?.members.find((m) => m.airline === id)); return Boolean(a && b && a.group === b.group && a.since <= c.answered && b.since <= c.answered);
}
// The airlines this one shares codes with at a moment: [{ id, home, commission, ref }]. Two that said yes to each other's offers have one codeshare, the one agreed first.
export function partnersAt(world, save, at) {
  const { list } = save.codeshares ?? {}, me = save.living?.me; if (!list?.length || !me) return []; const friends = allies(world, save), out = [];
  for (const c of list.filter((x) => x.state === 'signed').sort((a, b) => a.answered - b.answered || (a.ref < b.ref ? -1 : 1))) {
    const id = partnerIn(c, me); if (out.some((x) => x.id === id) || !friends.includes(id) || !save.living.airlines[id] || !isBound(save, c)) continue; const { begins, ends } = shareSpan(world, c);
    if (at >= begins && at < ends) out.push({ id, home: airportOf(world, save.living.airlines[id].face.home).country, commission: c.terms.commission, ref: c.ref });
  }
  return out;
}
// Partners on a day, for what goes by whole days.
export const partnersOn = (world, save, day) => partnersAt(world, save, day * DAY + DAY / 2);
// Why an offer can't be made, or null. list is every codeshare the player has, and bound says whether one is still between members of one alliance.
export function shareProblem(world, list, me, to, terms, now, bound = () => true) {
  if (!isShareTerms(world, terms)) return 'terms'; if (playerOf(to) === playerOf(me)) return 'notAlly'; const same = list.filter((c) => [c.from, c.to].includes(me) && partnerIn(c, me) === to && isLive(world, c, now) && bound(c));
  return same.some((c) => c.state === 'signed') ? 'sharing' : same.length ? 'shareWaiting' : null;
}
// As if one had been agreed long ago, to see what it would bring.
export function asIfShared(save, to, commission) {
  const me = save.living.me, long = (m) => ([me, to].includes(m.airline) ? { ...m, since: 0 } : m);
  return { ...save, alliance: { ...save.alliance, friends: [...new Set([...save.alliance.friends, to])], members: save.alliance.members.map(long) }, codeshares: { ...save.codeshares, list: [...save.codeshares.list.filter((c) => partnerIn(c, me) !== to), { ref: 'if', state: 'signed', from: me, to, made: 0, until: 0, answered: 0, over: Infinity, terms: termsFor(commission) }] } };
}
// The same airline without its codeshare with one partner.
export const withoutShare = (save, id) => ({ ...save, codeshares: { ...save.codeshares, list: save.codeshares.list.filter((c) => partnerIn(c, save.living.me) !== id) } });

// ---- The partner's flights ----
// Everything partners sell seats on that leaves on one day, in the shape sim/connections.js wants, with shared for whose it is and room for how many seats are likely to be free. Only the last cabin is sold on joint trips.
// normal is their usual week, without what was cancelled or moved on one date.
export function sharedOn(world, save, partners, day, normal = false) {
  if (!partners.length) return []; const ids = new Set(partners.map((p) => p.id)), economy = world.cabin.classes.at(-1).id;
  const all = normal ? Object.entries(save.living.airlines).flatMap(([id, { face, planes }]) => planes.flatMap((plane) => legsOf(world, id, face.iata, plane, day).map((x) => ({ ...x, seats: x.seats ?? kindOf(world, plane).seats })))) : reallyFlown(world, save, day, day).filter((x) => x.late !== null && !x.freight);
  return all.flatMap((f) => {
    const id = f.for ?? f.airline; if (!f.seats || !ids.has(id)) return []; const { plane, from, to, minutes } = f, here = airportOf(world, from), leavesAt = f.leavesAt ?? momentOf(day, f.leaves, here.zone), landsAt = f.landsAt ?? leavesAt + minutes * MINUTE, last = kindOf(world, plane).classes.at(-1); if (!last) return [];
    const { km, abroad } = marketOf(world, from, to), on = save.living.airlines[id].routes[routeId(from, to)], seats = Math.min(last.seats, f.seats), usual = marketAt(world, save, from, to, leavesAt, day, normal).fare(here, leavesAt), fare = Math.round((usual * (on?.fare ?? 100) * (last.id === economy ? 1 : usualTimes(world, last.id, from, to))) / 100);
    return [{ n: `${f.airline} ${f.n}`, number: f.number, flown: f.n, id: `${f.airline} ${plane.registration} ${f.n} ${normal ? weekday(day) : day}`, shared: id, flier: f.airline, from, to, day, km, abroad, leavesAt, landsAt, leaves: localAt(leavesAt, here.zone).minutes, lands: localAt(landsAt, airportOf(world, to).zone).minutes, fare, pay: 0, times: 1, seats: f.seats, cabins: [{ id: last.id, seats, fare }], room: seats * (1 - (on?.filled ?? world.codeshares.usualFull) / 100) }];
  });
}
// What partners' weeks look like now, by airport, so that a change on a card can be seen: airports > text.
export function sharedLook(world, save) {
  const out = new Map(), me = save.living?.me; for (const c of save.codeshares?.list ?? []) {
    if (c.state !== 'signed') continue; const id = partnerIn(c, me), x = save.living.airlines[id]; if (!x) continue;
    for (const p of x.planes) for (const leg of p.legs ?? []) for (const iata of [leg.from, leg.to]) out.set(iata, [...(out.get(iata) ?? []), [p.type, leg, p.off?.filter((y) => y.n === leg.n) ?? [], x.routes[routeId(leg.from, leg.to)]?.fare]]);
  }
  return new Map([...out].map(([iata, all]) => [iata, JSON.stringify(all)]));
}

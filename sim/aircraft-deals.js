// Aircraft that go straight from one real player to another: sold, leased out, or with the rest of a lease passed on. The records are kept with the contracts (sim/agreements.js) and answered the same way, and deal in the terms tells them apart.
// from is always the airline that has the aircraft and to the one that gets it. Either can start: the owner offers it, or the other airline asks for it (asked). In the store the one who sent it is always from, and deal is buy or rent when it was asked for, so readDeal turns those round.
// What moves and what is paid follows from the record and the time alone, so both games come to the same whoever opens first.
import { isAirline, playerOf, STATES } from './agreements.js';
import { pricesOf } from './market.js';
import { DAY, HOUR, WEEK } from './clock.js';
import { airportOf } from './demand.js';
import { isUsableEquipment } from './equipment.js';
import { aircraftFrom, plain } from './players.js';

export const KINDS = ['sell', 'lease', 'pass'], ASKS = { buy: 'sell', rent: 'lease' };
// The same terms as the owner would have offered them.
export const asOffered = (terms) => (Object.hasOwn(ASKS, terms?.deal) ? { ...terms, deal: ASKS[terms.deal] } : terms);
// Who sent it, and who has to answer.
export const senderOf = (d) => (d.asked ? d.to : d.from), answererOf = (d) => (d.asked ? d.from : d.to);
const whole = Number.isInteger, real = Number.isFinite, weekMs = WEEK.length * DAY, percent = (amount, n) => Math.round((amount * n) / 100);

// ---- Terms ----
// { deal, aircraft, at } and what it costs: price to buy it, weekly and weeks to lease it, or weekly, deposit, leasedAt and lease for one whose lease is passed on. aircraft is as on a card (sim/players.js), with its winglets and tanks, and at is where it stands.
export function aircraftIn(world, raw) {
  const x = aircraftFrom(world, raw); if (!x) return null; const more = { ...(raw.winglets === true && { winglets: true }), ...(raw.tanks > 0 && { tanks: raw.tanks }) };
  return isUsableEquipment(world, x.type, more) ? { ...x, engines: { ...x.engines, first: raw.engines.first === true }, ...more } : null;
}
// What the game says it is worth, and its usual rent for a week: { value, weekly }.
export const usualFor = (world, aircraft, at) => pricesOf(world, aircraft, at);
// The least and the most that may be asked, in whole dollars.
export function rangeFor(world, terms, at) { const { deal, aircraft } = asOffered(terms); const usual = usualFor(world, aircraft, at)[deal === 'sell' ? 'value' : 'weekly'], { least, most } = world.aircraftDeals.price; return { usual, least: percent(usual, least), most: percent(usual, most) }; }
// Only what is known is taken over, because it comes from another player. null when any of it is wrong. now is when it was offered.
export function readDealTerms(world, raw, now) {
  if (!KINDS.includes(raw?.deal) || typeof raw.at !== 'string' || !airportOf(world, raw.at)) return null; const { deal, at } = raw, aircraft = aircraftIn(world, raw.aircraft); if (!aircraft) return null;
  const base = { deal, aircraft, at }, amount = deal === 'sell' ? raw.price : raw.weekly, { least, most } = rangeFor(world, base, now); if (!whole(amount) || amount < Math.max(1, least)) return null;
  // The rent of a lease that is passed on is what the leasing company asks. It never goes up, so it can be well over the usual one for an aircraft as old as this.
  if (deal === 'pass') {
    const { deposit, leasedAt, lease } = raw; if (!whole(deposit) || deposit < 0 || !real(leasedAt) || leasedAt > now || !real(lease?.until) || !(lease.years > 0)) return null;
    return { ...base, weekly: amount, deposit, leasedAt, lease: { until: lease.until, years: lease.years, yearly: true, lessor: plain(lease.lessor ?? '', world.players.card.letters) } };
  }
  if (amount > most) return null; if (deal === 'sell') return { ...base, price: amount }; return world.aircraftDeals.weeks.includes(raw.weeks) ? { ...base, weekly: amount, weeks: raw.weeks } : null;
}
// The latest anything can still happen under it, which is what the store keeps it until.
export const dealOver = (until, terms) => until + (terms.deal === 'lease' ? terms.weeks * weekMs : DAY);
const offeredAt = (world, until) => until - world.agreements.answerDays * DAY;
// One record from the store, or null when it isn't one of these or can't be used.
export function readDeal(world, raw) {
  try {
    const { slot, version, state, made, until, over, answered, notice, by, text } = raw; if (!isAirline(raw.from) || !isAirline(raw.to) || playerOf(raw.from) === playerOf(raw.to) || !STATES.includes(state) || !slot.startsWith(`${playerOf(raw.from)}-`) || ![made, until, over].every(real) || text.length > world.agreements.mostLetters) return null;
    const sent = JSON.parse(text), asked = Object.hasOwn(ASKS, sent?.deal), [from, to] = asked ? [raw.to, raw.from] : [raw.from, raw.to], terms = readDealTerms(world, asOffered(sent), offeredAt(world, until)); if (!terms || over !== dealOver(until, terms) || (state === 'signed' && !real(answered))) return null;
    // Only the renter can end a lease early. The store would take that from the owner too, so it is left out here.
    return { ref: `${slot}.${made}`, slot, version, state, from, to, ...(asked && { asked }), made, until, over, ...(answered !== undefined && { answered }), ...(terms.deal === 'lease' && real(notice) && by === to && { notice }), terms };
  } catch { return null; }
}

// ---- Dates and money ----
// When a lease begins and ends: { begins, last, ends }, where last is the end that was agreed. null for anything else.
export function leaseSpan(d) { if (d.state !== 'signed' || d.terms.deal !== 'lease') return null; const begins = d.answered, last = begins + d.terms.weeks * weekMs; return { begins, last, ends: d.notice === undefined ? last : Math.max(begins, Math.min(last, d.notice)) }; }
// Where it stands: offered, late (nobody answered in time), declined, withdrawn, running (a lease) or done.
export function dealStanding(d, now) { if (d.state === 'offered') return now > d.until ? 'late' : 'offered'; if (d.state !== 'signed') return d.state; const span = leaseSpan(d); return span && now < span.ends ? 'running' : 'done'; }
// What the renter has paid the owner by a moment: { rent, fee }. Each week is paid as it begins. fee is for handing it back early, and is never for more weeks than are left.
export function paidBy(world, d, at) {
  const { begins, ends } = leaseSpan(d), { weekly, weeks } = d.terms, weeksBy = (ms) => Math.min(weeks, Math.max(1, Math.ceil((ms - begins) / weekMs))); if (at < begins) return { rent: 0, fee: 0 };
  const begun = Math.min(weeks, Math.floor((at - begins) / weekMs) + 1), used = weeksBy(ends); return { rent: weekly * Math.min(begun, used), fee: at >= ends ? weekly * Math.min(weeks - used, world.aircraftDeals.breakWeeks) : 0 };
}
// What handing it back at a moment would cost.
export const breakFee = (world, d, at) => paidBy(world, { ...d, notice: at }, at).fee;
// The last moment a flight can land before it has to go back.
export const clearBy = (world, until) => until - world.aircraftDeals.clearHours * HOUR;
// What the airline that gets it pays straight away.
export const firstDue = ({ deal, price, weekly, deposit }) => ({ sell: price, buy: price, lease: weekly, rent: weekly, pass: deposit })[deal];

// ---- Who may do what ----
export const isWaiting = (d, now) => dealStanding(d, now) === 'offered';
// Is one of this airline's own aircraft promised to somebody? It can't be used until that is answered. One that somebody only asked for goes on flying.
export const isPromised = (save, plane) => Boolean(plane && save.deals?.list.some((d) => !d.asked && d.from === save.living?.me && d.terms.aircraft.registration === plane.registration && isWaiting(d, save.advancedTo)));
// The deal an aircraft is rented under, or undefined.
export const rentedUnder = (plane) => plane?.lease?.deal;
// Why an offer can't be made, or null. list is every deal the player has with others, and places everything in the player's places, contracts too.
export function dealProblem(world, list, me, to, terms, now) {
  if (!isAirline(to) || playerOf(to) === playerOf(me)) return 'self'; if (!readDealTerms(world, asOffered(terms), now)) return 'terms'; if (JSON.stringify(terms).length > world.agreements.mostLetters) return 'big';
  return list.some((d) => senderOf(d) === me && isWaiting(d, now) && d.terms.aircraft.registration === terms.aircraft.registration) ? 'waiting' : null;
}
// Why the other airline can't say yes, or null. The aircraft has to be the one on its owner's card. cash is what is in the bank.
export function takeProblem(d, now, owner, cash) {
  if (!isWaiting(d, now)) return 'late'; const { aircraft } = d.terms, there = [...(owner?.planes ?? []), ...(owner?.freight ?? [])].find((p) => p.registration === aircraft.registration);
  return !there || there.type !== aircraft.type || Math.abs(there.built - aircraft.built) > DAY ? 'unseen' : firstDue(d.terms) > cash ? 'cash' : null;
}

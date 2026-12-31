// Aircraft that change hands between real players, as this airline last heard of them, and what is done about each. The rules both games go by are in sim/aircraft-deals.js. What this can plug into is listed at the top of sim/systems.js.
// The save keeps list, every deal this airline is in; told, its own offers that it has been told nobody answered; moved, how far each has come: 'out' (the aircraft left), 'in' (it came), 'back' (a lease is over) or 'none' (it wasn't there any more);
// paid, what has been booked of each lease's rent and fee; lent, the aircraft that are leased out, whole, as they left; and returned, what the ones that went back were like: { ref, hours, cycles, checkedAt, at, when }.
// handed is what the ones others asked for were like as they left: { ref, at, aircraft }. The airline that asked takes the aircraft, and pays, once it sees that on the owner's card, so nothing that is gone already can arrive.
// Each step is written down in the same save as its money, so a second tab, another device or an old backup can't do it twice.
import { aircraftIn, answererOf, breakFee, clearBy, dealStanding, firstDue, isPromised, isWaiting, leaseSpan, paidBy, readDealTerms, rentedUnder, senderOf, takeProblem } from '../aircraft-deals.js';
import { isAirline, playerOf, STATES } from '../agreements.js';
import { enginesAdd, ageOf, forSale, stateOf } from '../aircraft-market.js';
import { airlineOf } from '../airlines.js';
import { DAY } from '../clock.js';
import { airportOf } from '../demand.js';
import { enginesOn } from '../engines.js';
import { typeFacts, typeOf } from '../fleet.js';
import { inShared } from '../living-skies.js';
import { cantSell } from './market.js';

const real = Number.isFinite, otherIn = (d, me) => (d.from === me ? d.to : d.from), nameOf = (world, id) => airlineOf(world, id)?.name ?? 'Another Airline';
const isFlying = (save, id) => save.flights.some((f) => f.aircraft === id && f.left && !f.landed), byLetters = (save, d) => save.fleet.find((p) => p.registration === d.terms.aircraft.registration);
const tell = (out, kind, d, me, more = {}) => out.tell(kind, { agreement: d.ref, airline: otherIn(d, me), registration: d.terms.aircraft.registration, type: d.terms.aircraft.type, deal: d.terms.deal, ...(d.asked && { asked: true }), ...more });

// One of this airline's aircraft as an offer describes it.
export function aircraftFor(world, save, plane, at) {
  const { built, checkedAt } = stateOf(world, plane, at), type = typeOf(world, plane), used = save.maintenance?.planes[plane.id], set = enginesOn(world, save, plane) ?? {};
  return { registration: plane.registration, type, built: Math.round(built), checkedAt: Math.round(checkedAt), hours: Math.round((plane.hours ?? 0) + (used?.hours ?? 0)), cycles: Math.round((plane.cycles ?? 0) + (used?.cycles ?? 0)), engines: { make: set.make ?? plane.engines, built: Math.round(set.built ?? built), hours: Math.round(set.hours ?? plane.hours ?? 0), first: set.first ?? !plane.engineBuilt }, came: plane.came ?? world.cabin.starts.find((s) => s.aircraft === type).id, ...(plane.cabin && { cabin: structuredClone(plane.cabin) }), ...(plane.winglets && { winglets: true }), ...(plane.tanks && { tanks: plane.tanks }) };
}
// Why an aircraft can't be offered to anybody now, or null. kind is how it would be: 'sell', 'lease' or 'pass'.
export function cantOffer(world, save, plane, kind, now) {
  if (!inShared(save) || plane.freighter || plane.offer) return 'type'; if (rentedUnder(plane)) return 'rented'; if (forSale(save, plane.id)) return 'selling'; if (plane.goesBack) return 'leaving'; if (Boolean(plane.bought) === (kind === 'pass')) return plane.bought ? 'owned' : 'leased';
  const care = save.maintenance?.planes[plane.id]; if (care?.out) return 'engines'; if (plane.readyAt > now || [care?.job, care?.visit].some((j) => j && j.startsAt <= now && j.until > now)) return 'work';
  const no = cantSell(world, save, { ...plane, bought: true }); return no ?? (save.queued.some((t) => t.aircraft === plane.id && t.legs.length) ? 'busy' : null);
}
// The terms of an offer. ask is { deal, amount, weeks }.
export function termsFor(world, save, plane, { deal, amount, weeks }, now) {
  const base = { deal, aircraft: aircraftFor(world, save, plane, now), at: plane.at }; if (deal === 'sell') return { ...base, price: amount }; if (deal === 'lease') return { ...base, weekly: amount, weeks };
  const { until, years, lessor } = plane.lease; return { ...base, weekly: plane.weekly, deposit: plane.deposit, leasedAt: plane.leasedAt, lease: { until, years, yearly: true, lessor } };
}

// ---- Asking for somebody else's ----
const theirs = (save, owner, registration) => save.living?.airlines[owner]?.planes.find((p) => p.registration === registration);
const alike = (a, b) => a.type === b.type && Math.abs(a.built - b.built) <= DAY;
// Why this airline can't ask for another player's aircraft, or null. A card from before v1.10.0 doesn't say whether its owner owns it, so it can't be asked for until they have opened the game.
export function cantAsk(world, save, owner, registration, now) {
  if (!inShared(save) || !save.deals) return 'type'; if (playerOf(owner) === playerOf(save.living.me)) return 'own'; const there = save.living.airlines[owner], plane = theirs(save, owner, registration);
  if (!plane) return there?.freight?.some((p) => p.registration === registration) ? 'type' : 'gone'; if (plane.held === 'lease') return 'leased'; if (plane.held === 'rent') return 'rented'; if (plane.held !== 'own') return 'unsure';
  return save.deals.list.some((d) => d.asked && d.to === save.living.me && d.terms.aircraft.registration === registration && isWaiting(d, now)) ? 'waiting' : null;
}
// The terms of asking for it. ask is { deal: 'buy' or 'rent', amount, weeks }. null when its owner doesn't have it any more.
export function askTermsFor(world, save, owner, registration, { deal, amount, weeks }) {
  const p = theirs(save, owner, registration); if (!p) return null; const { type, built, checkedAt, hours, cycles, engines, came, cabin } = p;
  return { deal, aircraft: { registration, type, built, checkedAt, hours, cycles, engines, came, ...(cabin && { cabin }) }, at: p.at, ...(deal === 'buy' ? { price: amount } : { weekly: amount, weeks }) };
}
// The money for everything it has asked for already is spoken for.
export function askProblem(world, save, owner, terms, now) {
  const no = cantAsk(world, save, owner, terms.aircraft.registration, now); if (no) return no;
  return firstDue(terms) + save.deals.list.filter((d) => d.asked && d.to === save.living.me && isWaiting(d, now)).reduce((n, d) => n + firstDue(d.terms), 0) > save.cash ? 'cash' : null;
}
// Why the owner can't say yes to somebody who asked, or null. What they get has to be what they saw, but for the flying it has done since.
function cantGive(world, save, d, now) {
  if (!isWaiting(d, now)) return 'late'; const plane = byLetters(save, d); if (!plane) return 'gone'; const no = cantOffer(world, save, plane, d.terms.deal, now); if (no) return no;
  const is = aircraftIn(world, aircraftFor(world, save, plane, now)), was = d.terms.aircraft; return is && alike(is, was) && is.engines.make === was.engines.make && JSON.stringify(is.cabin ?? is.came) === JSON.stringify(was.cabin ?? was.came) ? null : 'changed';
}

// ---- Carrying them out ----
function leaves(save, plane) { save.fleet = save.fleet.filter((p) => p !== plane); for (const key of ['timetables', 'queued', 'drafts']) save[key] = save[key].filter((t) => t.aircraft !== plane.id); }
function joins(world, save, out, d, at) {
  const { terms: t } = d, { engines, registration, ...x } = structuredClone(t.aircraft), years = ageOf(world, x.built, at), adds = engines.first ? 0 : enginesAdd(world, x.type, years, ageOf(world, engines.built, at));
  const own = { sell: () => ({ weekly: 0, deposit: 0, leasedAt: at, bought: { price: t.price, engines: adds } }), pass: () => ({ weekly: t.weekly, deposit: t.deposit, leasedAt: t.leasedAt, lease: { ...t.lease } }), lease: () => { const { begins, ends } = leaseSpan(d); return { weekly: t.weekly, deposit: 0, leasedAt: begins, lease: { until: ends, years: (t.weeks * world.leases.rentEveryDays) / world.orders.yearDays, lessor: nameOf(world, d.from), deal: d.ref } }; } }[t.deal]();
  // It comes without its old owner's paint, as from the shared Used Market.
  const plane = { id: save.nextAircraftId++, ...x, registration, engines: engines.make, ...(engines.first ? {} : { engineBuilt: engines.built }), wears: null, at: t.at, dealt: d.answered, ...own }; save.fleet = [...save.fleet, plane];
  if (t.deal === 'sell') out.pay('aircraft-bought', t.price, { aircraft: plane.id }); if (t.deal === 'pass') out.pay('deposits', t.deposit, { aircraft: plane.id }); return plane;
}
// The aircraft that comes back is the one that left, with the hours and checks it has had since. The renter's card says what those are, and where it is. Only what can be true is taken over.
function comesBack(world, save, d, at) {
  const { plane } = save.deals.lent[d.ref], there = save.living.airlines[d.to], left = save.deals.handed?.find((x) => x.ref === d.ref), was = left?.aircraft ?? d.terms.aircraft, said = there?.returned?.find((x) => x.ref === d.ref) ?? there?.planes.find((p) => p.registration === was.registration) ?? {}, more = (key) => (real(said[key]) && said[key] >= was[key] ? said[key] : was[key]), { ends } = leaseSpan(d), taken = save.fleet.some((p) => p.id === plane.id);
  const back = { ...plane, ...(taken && { id: save.nextAircraftId++ }), hours: more('hours'), cycles: more('cycles'), checkedAt: Math.min(ends, more('checkedAt')), at: airportOf(world, said.at) ? said.at : left?.at ?? d.terms.at, dealt: ends }; delete back.readyAt; save.fleet = [...save.fleet, back]; const { [d.ref]: _, ...lent } = save.deals.lent; save.deals.lent = lent; return back;
}
// Books whatever of the rent and the fee hasn't been, so it comes out right however late either side hears. Something paid too early, because notice hadn't been heard of, comes back.
function rent(world, save, out, d, me, at) {
  const { rent: due, fee } = paidBy(world, d, at), all = due + fee, more = all - (save.deals.paid[d.ref] ?? 0); if (!more) return; const about = { registration: d.terms.aircraft.registration, agreement: d.ref };
  if (d.from === me) { if (more > 0) out.receive('leased-out', more, about); else out.pay('leased-out', -more, about); } else if (more > 0) out.pay('leases', more, about); else out.receive('leases', -more, about); save.deals.paid = { ...save.deals.paid, [d.ref]: all };
}
// Everything that should have happened by a moment. Whatever has been done already is left alone. slack is for something just agreed, by the store's clock.
export function carryOut(world, save, out, at, slack = 0) {
  const mine = save.deals, me = save.living?.me; if (!mine || !me) return; const move = (d, to) => { mine.moved = { ...mine.moved, [d.ref]: to }; };
  for (const d of [...mine.list].filter((x) => x.state === 'signed').sort((a, b) => a.answered - b.answered)) {
    if (d.answered > at + slack) continue; const when = Math.max(at, d.answered), span = leaseSpan(d), over = Boolean(span) && span.ends <= at + slack, { terms: t } = d;
    if (d.from === me) {
      if (!mine.moved[d.ref]) {
        const plane = byLetters(save, d); if (!plane || (d.asked && !plane.bought)) { move(d, 'none'); continue; } if (isFlying(save, plane.id)) continue;
        if (t.deal === 'sell') out.receive('aircraft-sold', t.price, { aircraft: plane.id, registration: plane.registration, cost: plane.bought?.price ?? t.price, boughtAt: plane.leasedAt });
        if (t.deal === 'pass') out.receive('deposits-back', plane.deposit, { registration: plane.registration, deposit: plane.deposit }); if (t.deal === 'lease') mine.lent = { ...mine.lent, [d.ref]: { plane: structuredClone(plane) } };
        if (d.asked) mine.handed = [...(mine.handed ?? []), { ref: d.ref, at: plane.at, aircraft: aircraftFor(world, save, plane, when) }];
        leaves(save, plane); move(d, 'out');
      }
      if (span && mine.moved[d.ref] !== 'none') rent(world, save, out, d, me, when); if (over && mine.lent[d.ref]) { const back = comesBack(world, save, d, when); move(d, 'back'); tell(out, 'back', d, me, { aircraft: back.id, place: back.at, early: d.notice !== undefined }); }
    } else {
      if (mine.moved[d.ref] === 'none') continue; let got = d;
      if (d.asked && !mine.moved[d.ref]) {
        const left = save.living.airlines[d.from]?.handed?.find((x) => x.ref === d.ref), aircraft = left && aircraftIn(world, left.aircraft); if (!aircraft || aircraft.registration !== t.aircraft.registration || !alike(aircraft, t.aircraft)) { if (over) move(d, 'none'); continue; } got = { ...d, terms: { ...t, aircraft, at: left.at } };
      }
      if (!mine.moved[d.ref]) { if (over) move(d, 'back'); else { const plane = joins(world, save, out, got, when); move(d, 'in'); tell(out, 'arrived', d, me, { aircraft: plane.id, place: plane.at }); } }
      if (span) rent(world, save, out, d, me, when);
      if (over && mine.moved[d.ref] === 'in') {
        const plane = save.fleet.find((p) => rentedUnder(p) === d.ref); if (plane && isFlying(save, plane.id)) continue;
        if (plane) { const { hours, cycles, checkedAt } = aircraftFor(world, save, plane, when); mine.returned = [...mine.returned, { ref: d.ref, hours, cycles, checkedAt, at: plane.at, when }]; leaves(save, plane); } move(d, 'back'); tell(out, 'returned', d, me);
      }
    }
  }
}
// One that is signed and not finished is kept even if its record can't be found.
const isUnfinished = (mine, d) => Boolean(mine.lent[d.ref]) || (d.state === 'signed' && d.terms.deal === 'lease' && mine.moved[d.ref] === 'in');
const known = (all, list) => Object.fromEntries(Object.entries(all).filter(([ref]) => list.some((d) => d.ref === ref)));

export const deals = {
  data: ['aircraft-deals'],
  fill: (world, save, mine) => (mine || world.agreements.on ? { list: [], told: [], moved: {}, paid: {}, lent: {}, returned: [], handed: [], ...mine } : undefined),
  usable: (world, mine) => [mine.list, mine.told, mine.returned, mine.handed ?? []].every(Array.isArray) && [mine.moved, mine.paid, mine.lent].every((x) => x && typeof x === 'object') && mine.list.every((d) => typeof d.ref === 'string' && STATES.includes(d.state) && isAirline(d.from) && isAirline(d.to) && [d.made, d.until, d.over].every(real) && (d.state !== 'signed' || real(d.answered)) && Boolean(readDealTerms(world, d.terms, d.until - world.agreements.answerDays * DAY))) && Object.values(mine.paid).every(real) && Object.values(mine.lent).every((x) => typeof x.plane?.registration === 'string') && mine.returned.every((x) => typeof x.ref === 'string' && [x.hours, x.cycles, x.checkedAt].every(real)) && (mine.handed ?? []).every((x) => typeof x.ref === 'string' && typeof x.at === 'string' && typeof x.aircraft?.registration === 'string'),
  // Nothing goes on sale with an aircraft that is promised to somebody, or that wouldn't be down in good time before a rented one goes back.
  grounded: (world, save, plane, { landsAt }) => isPromised(save, plane) || (Boolean(rentedUnder(plane)) && landsAt > clearBy(world, plane.lease.until)),
  daily(world, save, at, out) {
    const mine = save.deals, me = save.living?.me; if (!mine || !me) return; carryOut(world, save, out, at);
    for (const d of mine.list) if (senderOf(d) === me && dealStanding(d, at) === 'late' && !mine.told.includes(d.ref)) { mine.told = [...mine.told, d.ref]; tell(out, 'late', d, me); }
    const { endingDays } = world.aircraftDeals; for (const plane of save.fleet) if (rentedUnder(plane)) { const days = (plane.lease.until - at) / DAY; if (days <= endingDays && days > endingDays - 1) out.tell('ending', { aircraft: plane.id, registration: plane.registration, until: plane.lease.until }); }
  },
  // What is leased out is still this airline's.
  owns: (world, save) => Object.values(save.deals?.lent ?? {}).filter(({ plane }) => plane.bought).map(({ plane }) => ({ bill: 'aircraft-bought', cost: plane.bought.price, at: plane.leasedAt, kind: 'aircraft', name: plane.registration, aircraft: plane.id })),
  tells: Object.fromEntries(Object.entries({
    offer: [(n, x) => `${n} Offers You ${x.registration}`, (n, x) => `${n} ${{ sell: 'would sell you', lease: 'would lease you', pass: 'would pass on its lease of' }[x.deal]} ${x.registration}, ${x.what}. Read the offer and say yes or no.`],
    asked: [(n, x) => `${n} Wants ${x.registration}`, (n, x) => `${n} would ${x.deal === 'sell' ? 'buy' : 'lease'} your ${x.what}, ${x.registration}. Read the offer and say yes or no.`],
    signed: [(n) => `${n} Said Yes`, (n, x) => (x.asked ? `${x.registration} is on its way to you.` : `${x.registration} goes to ${n}.`)],
    declined: [(n) => `${n} Said No`, (n, x) => (x.asked ? `${n} is keeping ${x.registration}. You can make another offer.` : `${n} doesn’t want ${x.registration}. It is free to fly again.`)],
    withdrawn: [(n) => `${n} Took Its Offer Back`, (n, x) => (x.asked ? `${n} no longer wants ${x.registration}.` : `${x.registration} is no longer on offer to you.`)],
    late: [(n) => `${n} Didn’t Answer`, (n, x) => (x.asked ? `Your offer for ${x.registration} has run out. You can make another one.` : `Your offer of ${x.registration} has run out. It is free to fly again.`)],
    arrived: [(n, x) => `${x.registration} Has Joined Your Airline`, (n, x) => `The ${x.what} from ${n} is waiting at ${x.place}.`, 'aircraft'],
    back: [(n, x) => `${x.registration} Is Back`, (n, x) => `${n}’s lease ${x.early ? 'ended early' : 'is over'}. The aircraft is at ${x.place}, ready to fly.`, 'aircraft'],
    returned: [(n, x) => `${x.registration} Has Gone Back`, (n, x) => `Your lease is over, and ${n} has its aircraft again.`],
  }).map(([kind, [title, text, page]]) => [kind, (world, save, note) => {
    const about = { ...note, what: typeFacts(world, note.type).name, place: note.place && (airportOf(world, note.place).city || airportOf(world, note.place).name) }, name = nameOf(world, note.airline); return { title: title(name, about), text: text(name, about), page: page ? `${page}/${note.aircraft}` : `contracts/${note.agreement}`, ...(['offer', 'asked'].includes(kind) && { agreement: note.agreement }) };
  }]).concat([['ending', (world, save, note, fmt) => ({ title: `${note.registration} Goes Back Soon`, text: `Its lease ends on ${fmt.date(note.until, airportOf(world, save.airline.home).zone)}. No flights are sold for its last day.`, page: `aircraft/${note.aircraft}` })]])),
};

// Puts what was found online in place of what the airline had heard, with a message for everything the other side did, and then does what follows. live is true when that is now, and false when an airline that was shut hears at the moment it was last flown.
export function learnDeals(world, save, out, found, me, live = false) {
  const mine = save.deals, had = new Map(mine.list.map((d) => [d.ref, d]));
  for (const d of found) {
    const was = had.get(d.ref); if (!was) { if (answererOf(d) === me && dealStanding(d, out.at) === 'offered') tell(out, d.asked ? 'asked' : 'offer', d, me); continue; }
    if (was.state !== d.state) { if (senderOf(d) === me && ['signed', 'declined'].includes(d.state)) tell(out, d.state, d, me); if (answererOf(d) === me && d.state === 'withdrawn') tell(out, 'withdrawn', d, me); }
  }
  mine.list = [...found.map((d) => structuredClone(d)), ...mine.list.filter((d) => !found.some((x) => x.ref === d.ref) && isUnfinished(mine, d))];
  // A renter that gave notice has it until then, whatever the aircraft was told when it came.
  for (const plane of save.fleet) { const d = mine.list.find((x) => x.ref === rentedUnder(plane)); if (d) plane.lease = { ...plane.lease, until: leaseSpan(d).ends }; }
  mine.handed = (mine.handed ?? []).filter((x) => mine.list.some((d) => d.ref === x.ref)); mine.moved = known(mine.moved, mine.list); mine.paid = known(mine.paid, mine.list); mine.returned = mine.returned.filter((x) => mine.list.some((d) => d.ref === x.ref)); mine.told = mine.told.filter((ref) => mine.list.some((d) => d.ref === ref));
  carryOut(world, save, out, out.at, live ? world.aircraftDeals.slackMs : 0); return {};
}
// Why this airline can't say yes to an offer, or null.
export const cantTake = (world, save, d, now) => (d.asked ? cantGive(world, save, d, now) : takeProblem(d, now, save.living.airlines[d.from], save.cash));
// Why a rented aircraft can't go back now, or null, and what it would cost: { why, fee }.
export function backEarly(world, save, d, now) {
  const plane = save.fleet.find((p) => rentedUnder(p) === d.ref), fee = breakFee(world, d, now); if (!plane) return { why: 'late', fee }; const no = cantSell(world, save, { ...plane, bought: true }), care = save.maintenance?.planes[plane.id];
  return { fee, why: no ?? (save.queued.some((t) => t.aircraft === plane.id && t.legs.length) ? 'busy' : plane.readyAt > now || care?.out ? 'work' : fee > save.cash ? 'cash' : null) };
}

import { cabinFacts, cabinKey, isUsableCabin } from './fitting.js';

// Leasing aircraft. Each offer is one particular aircraft, so it leaves the market once it is yours.
export const depositFor = (offer, leases) => offer.weekly * leases.depositWeeks;
export const offersLeft = (save, leases) => leases.offers.filter((o) => !save.fleet.some((a) => a.offer === o.id));

export function checkLetters(letters, prefix, rules, fleet) {
  if (!new RegExp(rules.pattern).test(letters)) return `Use ${rules.letters} letters.`;
  return fleet.some((a) => a.registration === prefix + letters) ? 'You already have an aircraft with those letters.' : '';
}

// The airline's radio code if it is free, then the next letters along.
export function suggestLetters(start, prefix, rules, fleet) {
  const all = rules.alphabet, stem = start.slice(0, -1), from = all.indexOf(start.slice(-1));
  for (let i = 0; i < all.length; i++) { const letters = stem + all[(from + i) % all.length]; if (!checkLetters(letters, prefix, rules, fleet)) return letters; }
  return '';
}

export function leaseAircraft(save, offer, registration, now, leases) {
  const deposit = depositFor(offer, leases);
  if (deposit > save.cash || !offersLeft(save, leases).includes(offer)) return null;
  return { ...save, cash: save.cash - deposit, nextAircraftId: save.nextAircraftId + 1,
    ledger: [...save.ledger, { at: now, kind: 'deposit', amount: -deposit, aircraft: save.nextAircraftId }],
    fleet: [...save.fleet, { id: save.nextAircraftId, offer: offer.id, registration, leasedAt: now, deposit, weekly: offer.weekly, at: offer.at }] };
}

// Everything known about one aircraft: the listing it came from, what it costs to run, the cabin fitted to it and which one it is.
export function craftOf(world, plane) {
  const offer = world.leases.offers.find((o) => o.id === plane.offer);
  return { ...world.aircraftRunning.aircraft.find((a) => a.id === plane.offer), ...offer, ...(plane.cabin ? cabinFacts(world, plane.cabin) : {}), plane: plane.id, registration: plane.registration };
}
// Two aircraft with the same key are flown, filled and turned round in the same way, so what is worked out for one is kept for the other. Put in anything craftOf reads.
export const craftKey = (plane) => [plane.id, plane.registration, plane.offer, plane.cabin ? cabinKey(plane.cabin) : ''].join();
// Is this an aircraft the game saved?
export const isUsableAircraft = (world, a) => { const { airports, leases } = world; return Number.isInteger(a.id) && leases.offers.some((o) => o.id === a.offer) && typeof a.registration === 'string' && a.registration.trim() !== '' && airports.some((x) => x.iata === a.at) && [a.leasedAt, a.deposit, a.weekly].every(Number.isFinite)
  && (a.readyAt === undefined || Number.isFinite(a.readyAt)) && (a.cabin == null || (a.cabin.aircraft === typeOf(world, a) && isUsableCabin(world, a.cabin))); };
export const typeOf = (world, plane) => world.leases.offers.find((o) => o.id === plane.offer)?.type;

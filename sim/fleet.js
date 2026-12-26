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

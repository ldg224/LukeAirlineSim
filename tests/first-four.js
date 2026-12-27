// Gives a made-up airline one of the first four aircraft the game had, the way older airlines got them. The game itself no longer offers them.
export function leaseAircraft(save, offer, registration, now, leases) {
  const deposit = offer.weekly * leases.depositWeeks;
  return { ...save, cash: save.cash - deposit, nextAircraftId: save.nextAircraftId + 1,
    ledger: [...save.ledger, { at: now, kind: 'deposit', amount: -deposit, aircraft: save.nextAircraftId }],
    fleet: [...save.fleet, { id: save.nextAircraftId, offer: offer.id, registration, leasedAt: now, deposit, weekly: offer.weekly, at: offer.at }] };
}

// Founding an airline. Returns plain data that can be saved as it is.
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

export function foundAirline(input, now, { economy, version }) {
  return {
    version,
    foundedAt: now,
    lastOpenedAt: now,
    airline: { name: input.name.trim(), iata: input.iata, icao: input.icao, home: input.home, colour: input.colour },
    cash: economy.startingCash,
    currency: economy.currency,
    nextCabinId: 1,
    cabins: [],
    nextAircraftId: 1,
    fleet: [],
    flights: [],
    ledger: [{ at: now, kind: 'founding', amount: economy.startingCash }],
  };
}

// Older saves have no fleet, flights or list of payments. The payments can be worked out: the starting money, then each deposit.
export function bringForward(save) {
  const fleet = save.fleet ?? [], paid = fleet.reduce((total, a) => total + a.deposit, 0);
  const ledger = [{ at: save.foundedAt, kind: 'founding', amount: save.cash + paid }, ...fleet.map((a) => ({ at: a.leasedAt, kind: 'deposit', amount: -a.deposit, aircraft: a.id }))];
  return { nextAircraftId: 1, fleet, flights: [], ledger, ...save };
}

// Is this something we saved, with everything in it known to the game? Used for the save in this browser and for a backup file,
// so a damaged one is turned away instead of stopping the game.
const whole = Number.isInteger, real = Number.isFinite, words = (v) => typeof v === 'string' && v.trim() !== '', known = (list, id) => list.some((x) => x.id === id);
export function isUsableSave(save, version, { founding, airports, aircraft, cabin: parts, leases, bills }) {
  const place = (iata) => airports.some((a) => a.iata === iata), all = (list, test) => Array.isArray(list) && list.every((x) => Boolean(x) && test(x)), optional = (list, test) => list === undefined || all(list, test);
  const isPart = (p) => known(parts.classes, p.class) && known(parts.seats, p.seat) && known(parts.layouts, p.layout) && known(parts.screens, p.screens) && known(parts.power, p.power) && whole(p.rows) && p.rows >= 0 && p.rows <= parts.maxRows && real(p.pitchM) && p.pitchM > 0;
  const isDesign = (d) => whole(d.id) && words(d.name) && known(aircraft, d.aircraft) && known(parts.front, d.front) && known(parts.rear, d.rear) && known(parts.wifi, d.wifi) && all(d.cabins, isPart) && d.cabins.length > 0;
  const isAircraft = (a) => whole(a.id) && known(leases.offers, a.offer) && words(a.registration) && place(a.at) && [a.leasedAt, a.deposit, a.weekly].every(real);
  const isFlight = (f) => whole(f.aircraft) && place(f.from) && place(f.to) && [f.km, f.leavesAt, f.landsAt, f.lateMinutes, f.seats, f.sold, f.profit].every(real);
  const isPayment = (x) => words(x.kind) && real(x.at) && real(x.amount) && (x.kind !== 'bill' || known(bills, x.bill));
  return Boolean(save && save.version === version && save.airline && !Object.keys(checkFounding(save.airline, founding, airports)).length && real(save.cash) && real(save.foundedAt) && whole(save.nextCabinId)
    && all(save.cabins, isDesign) && optional(save.fleet, isAircraft) && optional(save.flights, isFlight) && optional(save.ledger, isPayment));
}

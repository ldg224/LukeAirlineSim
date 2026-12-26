// Founding an airline. Returns plain data that can be saved as it is.
export function checkFounding(input, rules, airports) {
  const problems = {};
  const name = (input.name ?? '').trim();
  if (name.length < rules.name.min || name.length > rules.name.max) problems.name = `Use ${rules.name.min} to ${rules.name.max} characters.`;
  if (!new RegExp(rules.iataPattern).test(input.iata ?? '')) problems.iata = 'Use 2 characters with at least one letter, such as Q7.';
  if (!new RegExp(rules.icaoPattern).test(input.icao ?? '')) problems.icao = 'Use 3 letters.';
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
  };
}

// Saves made before aircraft could be leased have no fleet yet.
export const bringForward = (save) => ({ nextAircraftId: 1, fleet: [], ...save });

// Is this something we saved? Used when a backup file is brought back.
export function isUsableSave(save, version, airports) {
  return Boolean(save && save.version === version && save.airline?.name && Number.isFinite(save.cash) && Number.isFinite(save.foundedAt)
    && Array.isArray(save.cabins) && (save.fleet === undefined || Array.isArray(save.fleet)) && Number.isInteger(save.nextCabinId) && /^#[0-9a-f]{6}$/i.test(save.airline.colour ?? '') && airports.some((a) => a.iata === save.airline.home));
}

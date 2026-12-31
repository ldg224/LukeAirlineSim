// Which overseas flights an airline may sell, and how many are left after the real airlines' flights.
// Limits are a week, each way: one out-and-back flight in an aircraft with 100 seats takes 100 seats, not 200.
import { yearlyPassengers } from './demand.js';

const add = (list, value) => list.reduce((total, x) => total + value(x), 0);
const most = (list, value) => list.reduce((top, x) => (top === null || value(x) > value(top) ? x : top), null);
const both = (members, a, b) => members.includes(a) && members.includes(b);

// Looking things up by code is asked for on every route, so the lists are sorted out once for each set of data.
const sorted = new WeakMap();
function lookUp(world) {
  if (sorted.has(world)) return sorted.get(world);
  // Some islands are flown to under another country's agreements.
  const country = (code) => world.rights.countryFor[code] ?? code;
  const airports = new Map(world.airports.map((a) => [a.iata, a])), flown = new Map();
  const open = world.internationalAirports.airports.filter((a) => airports.has(a.iata)).map((a) => airports.get(a.iata));
  for (const codes of [...world.overseasFlownToday.pairs, ...Object.entries(world.overseasShared.pairs).flatMap(([a, to]) => Object.keys(to).map((b) => [a, b]))]) {
    const pair = codes.map((c) => airports.get(c)); if (pair.includes(undefined)) continue;
    const key = pair.map((a) => country(a.country)).sort().join('-');
    flown.set(key, [...(flown.get(key) ?? []), pair]);
  }
  // Domestic and overseas counts are kept apart in one file and together in the other, so the larger is the better guide.
  const people = new Map();
  for (const a of [...world.airportTraffic.airports, ...world.airportTrafficWorld.airports]) people.set(a.iata, Math.max(people.get(a.iata) ?? 0, a.passengersAYear ?? 0));
  // The first agreement or limit found between two countries counts, so they are read from the last to the first.
  const agreed = new Map([...world.rights.openAgreements].reverse().flatMap((g) => g.members.flatMap((x) => g.members.map((y) => [`${x}-${y}`, g])))), limited = new Map([...world.rights.limits].reverse().map((l) => [`${l.home}-${l.to}`, l]));
  const found = { agreed, limited, country, airports, open, takesOverseas: new Set(open.map((a) => a.iata)), flown, people, allowances: new Map() };
  sorted.set(world, found);
  return found;
}

// A place in a rule is a list of airports, a named group, or 'others': everywhere the rule before it leaves out.
function placeMatches(world, rules, i, end, iata) {
  const place = rules[i][end];
  if (place === undefined) return true;
  if (place === 'others') return !placeMatches(world, rules, i - 1, end, iata);
  return (Array.isArray(place) ? place : world.rights.airportGroups[place]).includes(iata);
}

const UNITS = { seatsAWeekLeft: 'seats', flightsAWeekLeft: 'flights', b747EquivalentsAWeekLeft: 'b747' };
function listedLimit(world, limit, near, far) {
  const { country, open } = lookUp(world), { rules } = limit;
  const i = rules.findIndex((_, n) => placeMatches(world, rules, n, 'from', near.iata) && placeMatches(world, rules, n, 'abroad', far.iata));
  if (i < 0) return { allowed: false, why: 'not-in-agreement' };
  const rule = rules[i], id = `${limit.home}-${limit.to}`;
  if (rule.unlimited) return { allowed: true, unlimited: true, why: rules.length > 1 ? 'no-limit-between-these-airports' : 'no-limit', id };
  const sharing = (end, of) => (rule[end] === undefined ? [] : open.filter((a) => country(a.country) === of && placeMatches(world, rules, i, end, a.iata)).map((a) => a.iata));
  const field = Object.keys(UNITS).find((f) => f in rule);
  return { allowed: true, unlimited: false, left: rule[field], unit: UNITS[field], group: `${id}-${i}`, from: sharing('from', limit.home), abroad: sharing('abroad', limit.to),
    evidence: limit.workedOut ? 'worked-out' : 'published', source: limit.source, asAt: limit.asAt, over: rule.toleranceSeats ?? 0 };
}

// Where no agreement could be found, the allowance follows how much is flown between the two countries now.
function allowance(world, home, to) {
  const { country, airports, flown, allowances } = lookUp(world), rule = world.rightsEstimates, key = [home, to].sort().join('-');
  if (!allowances.has(key)) {
    const seatsAWeek = (people) => people / rule.weeksAYear / 2 / rule.loadFactor, pairs = flown.get(key);
    // A country's islands share one limit, so its busiest main airport speaks for all of them.
    const mains = (code) => Object.entries(world.internationalAirports.mainAirport).filter(([c]) => country(c) === code).map(([, iata]) => airports.get(iata));
    const people = ([a, b]) => yearlyPassengers(world, a, b).people, couldBe = (pair) => { const y = yearlyPassengers(world, ...pair); return y.flown ? y.people : (y.people / world.demand.notFlownTodayTimes) * rule.notFlownTimes; };
    const seats = seatsAWeek(pairs ? add(pairs, people) : Math.max(...mains(home).flatMap((a) => mains(to).map((b) => couldBe([a, b])))));
    allowances.set(key, { left: seats < rule.thinBelowSeatsAWeek ? rule.thinFlights : Math.max(rule.usualFlights, Math.round((rule.shareOfSeatsFlown * seats) / rule.seatsAFlight)), evidence: pairs?.some((p) => p.every((x) => world.overseasFlownToday.readFor.includes(x.country))) ? 'real-flights' : 'similar-pairs' });
  }
  return { allowed: true, unlimited: false, unit: 'flights', group: `${home}-${to}-estimate`, from: [], abroad: [], source: 'estimate', asAt: rule.readOn, over: 0, ...allowances.get(key) };
}

// What the airline may fly between two airports. In a limit, from and abroad list the airports sharing it at each end; an empty list means all of them.
export function limitFor(world, homeCountry, from, to) {
  const { country, takesOverseas, agreed, limited } = lookUp(world), { sameCountry, singleMarket } = world.rights;
  const home = country(homeCountry), [a, b] = [from, to].map((x) => country(x.country));
  // Some places are one country for flying rights, though each has its own agreements with everyone else.
  const own = [home, ...sameCountry.filter((g) => g.includes(home)).flat()], isOwn = (c) => own.includes(c);
  const market = singleMarket.find((g) => both(g, a, b) && g.includes(home));
  if (!isOwn(a) && !isOwn(b) && !market) return { allowed: false, why: 'between-foreign-countries' };
  if (a !== b && !(takesOverseas.has(from.iata) && takesOverseas.has(to.iata))) return { allowed: false, why: 'no-international-airport' };
  if (isOwn(a) && isOwn(b)) return { allowed: true, unlimited: true, why: 'same-country', id: home };
  if (market) return { allowed: true, unlimited: true, why: 'single-market', id: market.join('-') };
  const [near, far] = isOwn(a) ? [from, to] : [to, from], [h, t] = isOwn(a) ? [a, b] : [b, a];
  const limit = limited.get(`${h}-${t}`);
  if (limit) return listedLimit(world, limit, near, far);
  const agreement = agreed.get(`${h}-${t}`);
  return agreement ? { allowed: true, unlimited: true, why: 'open-agreement', id: agreement.id } : allowance(world, h, t);
}

// How much of a limit some out-and-back flights take, in the limit's own unit.
export function usedBy(limit, aircraft, flightsAWeek) {
  if (!limit.allowed || limit.unlimited) return 0;
  return flightsAWeek * { seats: aircraft.seats, flights: 1, b747: aircraft.b747Equivalents }[limit.unit];
}

// Somewhere to go when a limit is full: the home country's busiest airport that has no limit to the same place.
export function wayForward(world, homeCountry, from, to) {
  const { country, open, people } = lookUp(world), home = country(homeCountry), far = country(from.country) === home ? to : from;
  if (country(far.country) === home) return null;
  return most(open.filter((a) => country(a.country) === home && limitFor(world, homeCountry, a, far).unlimited), (a) => people.get(a.iata) ?? 0);
}

// The numbers a flight is also sold under by a codeshare partner, in words. An airline that flies something always has its own number first.
import { esc, flightNumber, placeName } from './dom.js';
import { airlineOf } from '../sim/airlines.js';
import { localAt } from '../sim/clock.js';
import { alsoSoldAs, codesNow } from '../sim/codeshare-numbers.js';
import { airportOf } from '../sim/demand.js';

const nameOf = (world, save, id) => esc(id ? airlineOf(world, id)?.name ?? 'Another Airline' : save.airline.name);
// flight is { airline, n, from, to }, with airline null for one of ours, and at the moment it leaves. One that is flown for somebody else has none.
export const codesOn = ({ world, save }, { airline = null, n, from, to }, at) => alsoSoldAs(world, save, { airline, n, from, to }, localAt(at, airportOf(world, from).zone).day);
export const alsoText = ({ world, save }, codes) => (codes.length ? `Also sold as ${codes.map((x) => `${flightNumber(x.number)} by ${nameOf(world, save, x.airline)}`).join(' and ')}` : '');
export const operatedBy = ({ world, save }, airline, number) => `Operated by ${nameOf(world, save, airline)} as ${flightNumber(number)}`;
// Our numbers on partners' flights, for All Flights: [{ code, text, from, to }].
export const partnerNumbers = ({ world, save, now }) => codesNow(world, save, now()).map((x) => ({ ...x, number: `${save.airline.iata}${x.code}`, text: operatedBy({ world, save }, x.airline, `${save.living.airlines[x.airline].face.iata}${x.n}`), way: [x.from, x.to].map((iata) => esc(placeName(airportOf(world, iata)))).join(' to ') }));

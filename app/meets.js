// People who change planes: which of the airline's flights meet, and who makes which trip.
import { esc, flightNumber, placeName } from './dom.js';
import { airlineOf } from '../sim/airlines.js';
import { MINUTE, WEEK } from '../sim/clock.js';
import { airportOf } from '../sim/demand.js';

const few = (fmt, people) => (Math.round(people) ? fmt.whole(Math.round(people)) : 'Under 1');
// One side of a flight number's connections. A flight just too close to change to says by how much.
export function meetRows({ world, save, fmt }, rows, side, shown, oneDay = false) {
  const city = (iata) => esc(placeName(airportOf(world, iata))), code = esc(save.airline.iata);
  return `<ul class="net-meets">${rows.slice(0, shown).map((r) => `<li class="${r.short ? 'is-short' : ''}">${r.shared ? `<b class="net-partner">${flightNumber(r.n)}</b>` : `<a href="#${r.ref ? `contracts/${esc(r.ref)}` : `flight-numbers/${r.n}`}">${code} ${r.n}</a>`}<span>${side === 'before' ? `From ${city(r.from)}` : `To ${city(r.to)}`}${r.shared ? `<small>With ${esc(airlineOf(world, r.shared)?.name ?? 'Your Partner')}</small>` : ''}<small>${r.short ? `${fmt.whole(r.short)} Min Too Short to Change` : `${fmt.lasts(r.wait * MINUTE)} to Change${oneDay || r.days.length === WEEK.length ? '' : `, ${fmt.count(r.days.length, 'Day', 'Days')} a Week`}`}</small></span><b>${r.short ? '-' : few(fmt, r.people)}</b></li>`).join('')}</ul>`;
}
// The whole trips people make with one flight on the way.
export function tripRows({ world, fmt }, trips, shown) {
  const city = (iata) => esc(placeName(airportOf(world, iata)));
  return `<ul class="net-meets">${trips.slice(0, shown).map(({ way, people, partner }) => `<li><span>${city(way[0].from)} to ${city(way.at(-1).to)}<small>Through ${way.slice(1).map((f) => city(f.from)).join(' and ')}${partner ? `, with ${esc(airlineOf(world, partner)?.name ?? 'Your Partner')}` : ''}</small></span><b>${few(fmt, people)}</b></li>`).join('')}</ul>`;
}

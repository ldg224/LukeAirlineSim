// The words for one thing the player's airline did, for News and Airline History.
import { esc, placeName } from './dom.js';
import { typeOf } from '../sim/airlines.js';
import { airportOf } from '../sim/demand.js';
import { craftOf } from '../sim/fleet.js';

export function eventWords({ world, save }, x) {
  const city = (c) => esc(placeName(airportOf(world, c)));
  if (x.kind === 'founded') return { title: 'Airline Founded', text: `${esc(save.airline.name)} opened its doors.` };
  if (x.kind === 'aircraft') return { title: 'Aircraft Joined', text: `<a href="#aircraft/${x.aircraft.id}">${esc(x.aircraft.registration)}</a>, ${esc(typeOf(world, craftOf(world, x.aircraft)?.id)?.name ?? craftOf(world, x.aircraft)?.name ?? '')}.` };
  if (x.kind === 'route') return { title: 'Route Opened', text: `<a href="#market-overview/${x.route.id}">${x.route.ends.map(city).join(' to ')}</a>.` };
  if (x.kind === 'anniversary') return { title: x.years ? `${x.years} ${x.years > 1 ? 'Years' : 'Year'} Old` : `${esc(x.name)} Old`, text: `${esc(save.airline.name)} ${{ flying: 'is still flying', still: 'had no flights that week', never: 'hadn’t flown yet' }[x.going]}.` };
  return { title: esc(x.name), text: 'Milestone reached.' };
}

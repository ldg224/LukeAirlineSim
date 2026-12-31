// The big warning on every page that shows a flight its aircraft can no longer reach: which ones, by how much, and when they stop.
import { esc, icon, placeName } from './dom.js';
import { farFlights } from '../sim/live.js';
import { airportOf } from '../sim/demand.js';
import { MINUTE } from '../sim/clock.js';

// aircraft and route pick the flights of one of them. here is true on the page where the week can be changed.
export function farWarning({ world, save, fmt, home }, { aircraft, route, here = false } = {}) {
  const list = farFlights(world, save).filter((x) => (aircraft === undefined || x.plane.id === aircraft) && (route === undefined || x.route === route)); if (!list.length) return '';
  const at = list[0].at + MINUTE, when = `${fmt.time(at, home.zone)} on ${fmt.date(at, home.zone)}`, name = (id) => id.split('-').map((c) => esc(placeName(airportOf(world, c)))).join(' to ');
  return `<section class="far-box" role="alert">${icon('circle-alert')}<div><h2>${list.length > 1 ? 'These Flights Are Too Far' : 'This Flight Is Too Far'}</h2><p>${list.length > 1 ? 'They stop' : 'It stops'} flying at <b>${when}</b>. Range now comes from what an aircraft weighs and the fuel it can lift. Passengers who have booked are looked after for free.</p>
    <ul>${list.map((x) => `<li><span><b>${name(x.route)}</b><small>${esc(x.plane.registration)}, ${fmt.km(x.over)} too far</small></span>${here ? '' : `<a class="button" href="#schedules/${x.plane.id}">Change Its Week</a>`}</li>`).join('')}</ul></div></section>`;
}

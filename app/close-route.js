// Closing a route, from its own page. It says first what will stop and what that costs, and nothing changes until the player presses Close Route.
import { esc, icon, placeName } from './dom.js';
import { closeRoute } from '../sim/close-route.js';
import { airportOf, routeId } from '../sim/demand.js';

export function askToClose(ctx, ends) {
  const { world, fmt } = ctx, id = routeId(...ends), city = (iata) => esc(placeName(airportOf(world, iata))), name = `${city(ends[0])} to ${city(ends[1])}`, code = esc(ctx.save.airline.iata), box = document.createElement('dialog'), from = document.activeElement;
  // Worked out on a copy, so looking changes nothing.
  const trial = closeRoute(ctx.save, id, ctx.now(), world), { dropped, others = [] } = trial, count = (save) => save.timetables.reduce((n, t) => n + t.legs.reduce((sum, x) => sum + x.days.length, 0), 0), fewer = trial.problem ? 0 : count(ctx.save) - count(trial.save);
  const row = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`, rows = trial.problem ? '' : [fewer && row('Flights That Stop', `${fmt.whole(fewer)} a Week`), dropped.lost && row(dropped.cost ? 'Passengers Already Booked' : 'Passengers Rebooked for Free', fmt.whole(dropped.lost)), dropped.moved && dropped.cost && row('Moved to Your Other Flights', fmt.whole(dropped.moved)), dropped.cost && row(dropped.moved ? 'Cost to Look After the Rest' : 'Cost to Look After Them', fmt.money(dropped.cost))].filter(Boolean).join('');
  box.className = 'gates-box'; box.setAttribute('aria-labelledby', 'close-title');
  box.innerHTML = `<header><h2 id="close-title">Close ${name}?</h2><button type="button" data-keep aria-label="Cancel">${icon('x')}</button></header>
    ${trial.problem ? `<p>An aircraft on this route can't carry on with the rest of its week without it. Change its week in Schedules first, then close the route.</p><p class="actions"><a class="button is-main" href="#schedules" data-keep>Open Schedules</a></p>` : `<p>${fewer ? 'Today\'s flights still go, then it stops.' : 'It has no flights to stop.'} It comes off your Routes page, and its past results stay in Finance.</p>
    ${others.length ? `<p>These flights are part of the same trips, so they stop too: ${others.map((x) => `${code} ${x.n} from ${city(x.from)} to ${city(x.to)}`).join(', ')}.</p>` : ''}${rows ? `<dl>${rows}</dl>` : ''}<p>Opening it again costs ${fmt.money(world.flying.routeFee)}.</p>
    <p class="actions"><button type="button" class="button is-main" data-close-now>Close Route</button><button type="button" class="button" data-keep>Keep It</button></p>`}`;
  box.onclick = (e) => {
    const now = e.target.closest('[data-close-now]'); if (!now && e.target !== box && !e.target.closest('[data-keep]')) return; box.close(); if (!now) return;
    const done = closeRoute(ctx.save, id, ctx.now(), world); if (done.problem) { ctx.notice('The route could not be closed. Change its flights in Schedules first.'); return; }
    Object.assign(ctx.save, done.save); ctx.keep(); ctx.refreshMenu(); ctx.notice(`${placeName(airportOf(world, ends[0]))} to ${placeName(airportOf(world, ends[1]))} is closed.`); ctx.go('#routes');
  };
  box.onclose = () => { box.remove(); if (from?.isConnected) from.focus({ preventScroll: true }); };
  document.body.append(box); box.showModal(); return () => box.remove();
}

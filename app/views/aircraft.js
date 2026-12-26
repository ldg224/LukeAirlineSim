// Aircraft: one of your aircraft with its facts and photo, the cabin it has and could have, giving it up, then every aircraft you have.
import { esc, icon, photo, placeName } from '../dom.js';
import { listingOf } from '../../sim/fleet.js';
import { leavingOf, stateOf } from '../../sim/aircraft-market.js';
import { healthOf } from '../../sim/maintenance.js';
import { giveUp } from '../../sim/systems/orders.js';
import { distanceKm } from '../../sim/geo.js';
import { showCabin } from './aircraft-cabin.js';

export const styles = ['cabins', 'aircraft-cabin.tokens', 'aircraft-cabin', 'aircraft-market.tokens', 'aircraft-market'];

export function show(root, ctx, id) {
  const { world, save, fmt, home } = ctx, airport = (iata) => world.airports.find((a) => a.iata === iata), plane = save.fleet.find((a) => String(a.id) === id) ?? save.fleet[0];
  if (!plane) { root.innerHTML = `<div class="page"><section class="card am-step"><h1>No Aircraft Yet</h1><p class="dim">Your aircraft will be listed here. In the menu under Fleet, Used Market has aircraft you can fly today, and Order New has them straight from the maker.</p></section></div>`; return; }
  const about = listingOf(world, plane), state = { ...stateOf(world, plane, ctx.now()), condition: healthOf(world, save, plane, ctx.now()) }, where = airport(plane.at), stranded = distanceKm(where, home, world.astronomy) > about.rangeKm, shot = world.photos[about.photo];
  const reach = world.airports.filter((a) => a !== home && distanceKm(home, a, world.astronomy) <= about.rangeKm && a.runways.some((r) => r.lengthM >= about.runwayM)).length;
  // An aircraft in the air is on its way somewhere, not parked where it last landed.
  const flying = (a) => save.flights.find((f) => f.aircraft === a.id && f.left && !f.landed), trip = flying(plane), spot = trip ? airport(trip.to) : where, whereIs = (a) => { const f = flying(a); return `${f ? 'flying to' : 'at'} ${esc(placeName(airport(f ? f.to : a.at)))}`; };
  const row = (name, value) => `<tr><th scope="row">${name}</th><td>${value}</td></tr>`, date = (at) => fmt.date(at, home.zone);
  const item = (a) => { const l = listingOf(world, a), pic = world.photos[l.photo]; return `<li><a href="#aircraft/${a.id}" ${a === plane ? 'aria-current="true"' : ''}>${pic ? `<img src="${esc(pic.file)}" alt="">` : '<span class="am-noshot"></span>'}<span><b>${esc(a.registration)}</b><small>${esc(l.name)}, ${whereIs(a)}</small></span><span><b>${a.weekly ? fmt.money(a.weekly) : 'Owned'}</b><small>${a.weekly ? esc(world.leases.rentPer) : ''}</small></span></a></li>`; };
  const look = world.orders.used.conditionLooks, kind = state.condition >= look[0] ? 'is-good' : state.condition >= look[1] ? 'is-warn' : 'is-bad';

  root.innerHTML = `<div class="page"><div class="${shot ? 'split' : ''}">${shot ? photo(shot, 'lease-photo') : ''}
    <section class="card lease"><header><h1>${esc(plane.registration)}</h1><p class="dim">${esc(about.name)}, ${plane.bought ? 'bought' : 'leased'} ${date(plane.leasedAt)}</p></header>
      <table class="facts"><tbody>${row('Built', about.built)}${row('Condition', `<span class="am-condition"><span class="meter ${kind}"><i style="--v:${state.condition}"></i></span><b>${fmt.percent(state.condition)}</b></span>`)}${row('Next Big Check', date(state.checkDue))}${row('Engines', esc(about.engines))}${row('Range', `${fmt.km(about.rangeKm)}, reaching ${fmt.count(reach, 'airport', 'airports')} from ${esc(placeName(home))}`)}${row('Runway Needed', fmt.m(about.runwayM))}${row(trip ? 'Flying To' : 'Parked At', `${esc(placeName(spot))} (${esc(spot.iata)})${stranded ? `<small class="bad">Too far to fly to ${esc(placeName(home))} in one go</small>` : ''}`)}${plane.weekly ? row('Rent', `${fmt.money(plane.weekly)} ${esc(world.leases.rentPer)}`) : ''}</tbody></table>
      <p class="hint">This aircraft is invented for the game, and its figures are estimates.</p></section></div><section class="card ac" data-fitting></section><section class="card am-step" data-leaving></section>
    <div class="fleet-lists"><section class="card"><header class="card-head"><h2>Your Aircraft</h2></header><ul class="fleet">${save.fleet.map(item).join('')}</ul></section></div></div>`;
  showCabin(root.querySelector('[data-fitting]'), ctx, plane);

  const box = root.querySelector('[data-leaving]'); let asking = false;
  function leaving(problem = '') {
    const q = leavingOf(world, save, plane, ctx.now()), sell = q.kind === 'sell', short = Math.max(0, -q.amount - save.cash), word = sell ? 'Sell' : 'Hand Back';
    const cost = sell ? `A buyer would pay ${fmt.money(q.amount)} today.` : `${q.weeksLeft ? `The lease runs until ${date(q.until)}. Leaving now costs ${fmt.money(q.fee)}, and your ${fmt.money(plane.deposit)} deposit comes back.` : `The lease is over, so it costs nothing and your ${fmt.money(plane.deposit)} deposit comes back.`} ${q.amount >= 0 ? `You would receive ${fmt.money(q.amount)}.` : `You would pay ${fmt.money(-q.amount)}.`}`;
    box.innerHTML = `<h2>${sell ? 'Sell It' : 'Hand It Back'}</h2><p>${cost}</p>${asking ? `<p><b>${esc(plane.registration)} leaves your airline for good and its flights stop.${q.booked ? ` ${fmt.count(q.booked, 'flight', 'flights')} already on sale will be cancelled.` : ''}</b></p>` : ''}<p class="problem" role="alert">${problem || (q.flying ? 'It is in the air. Wait until it lands.' : short ? `You are ${fmt.money(short)} short.` : '')}</p>
      <p class="actions">${asking ? `<button type="button" class="button is-bad" data-yes ${q.flying || short ? 'disabled' : ''}>${word} ${esc(plane.registration)}</button><button type="button" class="button" data-no>Keep It</button>` : `<button type="button" class="button" data-ask ${q.flying || short ? 'disabled' : ''}>${icon('arrow-right')}${sell ? 'Sell Aircraft' : 'Hand Back Aircraft'}</button>`}</p>`;
    const on = (key, run) => { const b = box.querySelector(`[data-${key}]`); if (b) b.onclick = run; };
    on('ask', () => { asking = true; leaving(); box.querySelector('[data-no]').focus(); }); on('no', () => { asking = false; leaving(); box.querySelector('[data-ask]')?.focus(); });
    on('yes', () => { const done = ctx.act('orders', (_, mine, out) => giveUp(world, mine, out, plane.id, ctx.now())); if (done.problem) { asking = false; leaving(done.problem.kind === 'flying' ? 'It is in the air. Wait until it lands.' : 'You do not have enough cash.'); return; } ctx.notice(`${plane.registration} has left your airline.`); ctx.go('#aircraft'); ctx.redraw(); });
  }
  leaving();
}

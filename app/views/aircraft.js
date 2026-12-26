// Aircraft: one photo with its facts beside it, the cabin it has and could have, then the aircraft you have and the ones you could lease.
import { esc, photo, placeName } from '../dom.js';
import { offersLeft, depositFor, checkLetters, suggestLetters, leaseAircraft } from '../../sim/fleet.js';
import { distanceKm } from '../../sim/geo.js';
import { showCabin } from './aircraft-cabin.js';

export const styles = ['cabins', 'aircraft-cabin.tokens', 'aircraft-cabin'];

export function show(root, ctx, id) {
  const { world, save, fmt, home, go } = ctx, { leases, registrations: rules } = world;
  const airport = (iata) => world.airports.find((a) => a.iata === iata), offerOf = (key) => leases.offers.find((o) => o.id === key);
  const left = offersLeft(save, leases), mine = save.fleet.find((a) => String(a.id) === id) ?? (id ? undefined : save.fleet[0]);
  const offer = mine ? offerOf(mine.offer) : left.find((o) => o.id === id) ?? left[0] ?? offerOf(save.fleet[0].offer);
  const owned = mine ?? save.fleet.find((a) => a.offer === offer.id), prefix = rules.prefixes[home.country];
  const deposit = depositFor(offer, leases), short = deposit - save.cash, where = airport(owned?.at ?? offer.at), stranded = distanceKm(where, home, world.astronomy) > offer.rangeKm;
  const reach = world.airports.filter((a) => a !== home && distanceKm(home, a, world.astronomy) <= offer.rangeKm && a.runways.some((r) => r.lengthM >= offer.runwayM)).length;
  // An aircraft in the air is on its way somewhere, not parked where it last landed.
  const flying = (a) => save.flights.find((f) => f.aircraft === a.id && f.left && !f.landed), trip = owned && flying(owned), spot = trip ? airport(trip.to) : where, whereIs = (a) => { const f = flying(a); return `${f ? 'flying to' : 'at'} ${esc(placeName(airport(f ? f.to : a.at)))}`; };
  const row = (name, value) => `<tr><th scope="row">${name}</th><td>${value}</td></tr>`;
  const item = (o, a) => `<li><a href="#aircraft/${a ? a.id : o.id}" ${o === offer ? 'aria-current="true"' : ''}><img src="${esc(world.photos[o.photo].file)}" alt=""><span><b>${esc(a ? a.registration : o.name)}</b><small>${a ? `${esc(o.name)}, ${whereIs(a)}` : `${fmt.whole(o.seats)} seats, built ${o.built}`}</small></span><span><b>${fmt.money(o.weekly)}</b><small>${esc(leases.rentPer)}</small></span></a></li>`;
  const list = (title, items) => (items ? `<section class="card"><header class="card-head"><h2>${title}</h2></header><ul class="fleet">${items}</ul></section>` : '');

  root.innerHTML = `<div class="page"><div class="split">${photo(world.photos[offer.photo], 'lease-photo')}
    <section class="card lease"><header><h1>${esc(owned ? owned.registration : offer.name)}</h1><p class="dim">${owned ? `${esc(offer.name)}, leased ${fmt.date(owned.leasedAt, home.zone)}` : `For lease, ${offer.years} years`}</p></header>
      <table class="facts"><tbody>${row('Built', offer.built)}${row('Flown', `${fmt.whole(offer.hours)} hours, ${fmt.whole(offer.cycles)} landings`)}${row('Engines', esc(offer.engines))}${owned ? '' : row('Seats', esc(offer.layout))}${row('Range', `${fmt.km(offer.rangeKm)}, reaching ${fmt.count(reach, 'airport', 'airports')} from ${esc(placeName(home))}`)}${row('Runway Needed', fmt.m(offer.runwayM))}${row(trip ? 'Flying To' : 'Parked At', `${esc(placeName(spot))} (${esc(spot.iata)})${stranded ? `<small class="bad">Too far away to fly to ${esc(placeName(home))}</small>` : ''}`)}${row('Rent', `${fmt.money(offer.weekly)} ${esc(leases.rentPer)}`)}${row('Deposit', `${fmt.money(deposit)}${owned ? ', paid' : ''}`)}</tbody></table>
      ${owned ? '' : `<form novalidate><label for="letters">Registration</label><div class="reg"><span>${esc(prefix)}</span><input id="letters" maxlength="${rules.letters}" autocomplete="off" spellcheck="false" value="${esc(suggestLetters(save.airline.icao, prefix, rules, save.fleet))}" aria-describedby="letters-problem"></div><p class="problem" id="letters-problem"></p>
        <button type="submit" class="button is-main" ${short > 0 ? 'disabled' : ''}>Lease It for ${fmt.money(deposit)}</button><p class="hint">${short > 0 ? `You are ${fmt.money(short)} short of the deposit.` : 'You pay the deposit now. Rent starts with its first flight.'}</p></form>`}
      <p class="hint">This listing is invented for the game, and its figures are estimates.</p></section></div>${owned ? '<section class="card ac" data-fitting></section>' : ''}
    <div class="fleet-lists">${list('Your Aircraft', save.fleet.map((a) => item(offerOf(a.offer), a)).join(''))}${list('For Lease', left.map((o) => item(o)).join(''))}</div></div>`;
  if (owned) showCabin(root.querySelector('[data-fitting]'), ctx, owned);
  const form = root.querySelector('.lease form'), box = root.querySelector('#letters'), problem = root.querySelector('.problem');
  if (!form) return;
  box.oninput = () => { box.value = box.value.toUpperCase().replace(/[^A-Z]/g, ''); problem.textContent = ''; };
  form.onsubmit = (e) => {
    e.preventDefault(); problem.textContent = checkLetters(box.value, prefix, rules, save.fleet);
    box.setAttribute('aria-invalid', Boolean(problem.textContent)); if (problem.textContent) { box.focus(); return; }
    const done = ctx.act('orders', (_, mine) => { const next = leaseAircraft(mine, offer, prefix + box.value, ctx.now(), leases); return next ? Object.assign(mine, next) && {} : { problem: { kind: 'cash' } }; });
    if (done.problem) { problem.textContent = 'This aircraft can no longer be leased. Check your cash and try again.'; return; }
    ctx.notice(`${prefix + box.value} is yours.`); go(`#aircraft/${save.fleet.at(-1).id}`);
  };
}

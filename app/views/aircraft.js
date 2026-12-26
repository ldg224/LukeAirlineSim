// Aircraft: the ones you have, and the ones you could lease. One photo, and one plain sheet of facts beside it.
import { esc, placeName } from '../dom.js';
import { offersLeft, depositFor, checkLetters, suggestLetters, leaseAircraft } from '../../sim/fleet.js';
import { distanceKm } from '../../sim/geo.js';

export function showAircraft(root, ctx, id) {
  const { world, save, fmt, home, go } = ctx, { leases, registrations: rules } = world;
  const airport = (iata) => world.airports.find((a) => a.iata === iata), offerOf = (key) => leases.offers.find((o) => o.id === key);
  const left = offersLeft(save, leases), mine = save.fleet.find((a) => String(a.id) === id);
  const offer = mine ? offerOf(mine.offer) : left.find((o) => o.id === id) ?? left[0] ?? offerOf(save.fleet[0].offer);
  const owned = mine ?? save.fleet.find((a) => a.offer === offer.id), p = world.photos[offer.photo], prefix = rules.prefixes[home.country];
  const deposit = depositFor(offer, leases), short = deposit - save.cash, where = airport(owned?.at ?? offer.at);
  const reach = world.airports.filter((a) => a !== home && distanceKm(home, a, world.astronomy) <= offer.rangeKm && a.runways.some((r) => r.lengthM >= offer.runwayM)).length;
  const row = (name, value) => `<tr><th scope="row">${name}</th><td>${value}</td></tr>`;
  const item = (o, a) => `<li><a href="#aircraft/${a ? a.id : o.id}" ${o === offer ? 'aria-current="true"' : ''}><img src="${esc(world.photos[o.photo].file)}" alt=""><span><b>${esc(a ? a.registration : o.name)}</b>${a ? esc(o.name) : `${fmt.whole(o.seats)} seats, built ${o.built}`}</span><span>${fmt.money(o.weekly)}</span></a></li>`;

  root.innerHTML = `<div class="listing"><img class="listing-photo" src="${esc(p.file)}" alt="${esc(p.alt)}" style="--focus:${esc(p.focus)}">
  <div class="sheet"><p class="sheet-top"><a href="#dashboard">${esc(save.airline.name)}</a><span>${fmt.money(save.cash)}</span></p>
    <h1>${esc(owned ? owned.registration : offer.name)}</h1><p>${owned ? `${esc(offer.name)}, leased ${fmt.date(owned.leasedAt, home.zone)}` : `For lease, ${offer.years} years`}</p>
    <table><tbody>${row('Built', offer.built)}${row('Flown', `${fmt.whole(offer.hours)} hours, ${fmt.whole(offer.cycles)} landings`)}${row('Engines', esc(offer.engines))}${row('Seats', esc(offer.layout))}${row('Range', fmt.km(offer.rangeKm))}${row('Runway needed', fmt.m(offer.runwayM))}${row(`From ${esc(placeName(home))}`, `${fmt.count(reach, 'airport', 'airports')} in range`)}${row('Parked at', `${esc(placeName(where))} (${esc(where.iata)})`)}${row('Rent', `${fmt.money(offer.weekly)} a week`)}${row('Deposit', `${fmt.money(deposit)}${owned ? ', paid' : ''}`)}</tbody></table>
    ${owned ? '' : `<form novalidate><label for="letters">Registration</label><div class="reg"><span>${esc(prefix)}</span><input id="letters" maxlength="${rules.letters}" autocomplete="off" spellcheck="false" value="${esc(suggestLetters(save.airline.icao, prefix, rules, save.fleet))}" aria-describedby="letters-problem"></div><p class="problem" id="letters-problem"></p>
      <button type="submit" ${short > 0 ? 'disabled' : ''}>Pay ${fmt.money(deposit)} and lease it</button><p class="sheet-note">${short > 0 ? `You are ${fmt.money(short)} short of the deposit.` : 'Rent starts with its first flight.'}</p></form>`}
    ${save.fleet.length ? `<h2>Yours</h2><ul>${save.fleet.map((a) => item(offerOf(a.offer), a)).join('')}</ul>` : ''}${left.length ? `<h2>For lease, rent a week</h2><ul>${left.map((o) => item(o)).join('')}</ul>` : ''}
    <p class="sheet-note">The photo is ${esc(p.shows)}, by <a href="${esc(p.page)}" target="_blank" rel="noopener">${esc(p.by)}</a>, <a href="${esc(p.licenceUrl)}" target="_blank" rel="noopener">${esc(p.licence)}</a>, ${esc(p.changes)}. The listing is invented and its figures are estimates.</p></div></div>`;
  const form = root.querySelector('form'), box = root.querySelector('#letters'), problem = root.querySelector('.problem');
  if (!form) return;
  box.oninput = () => { box.value = box.value.toUpperCase().replace(/[^A-Z]/g, ''); problem.textContent = ''; };
  form.onsubmit = (e) => {
    e.preventDefault(); problem.textContent = checkLetters(box.value, prefix, rules, save.fleet);
    box.setAttribute('aria-invalid', Boolean(problem.textContent)); if (problem.textContent) { box.focus(); return; }
    const next = leaseAircraft(save, offer, prefix + box.value, ctx.now(), leases); if (!next) return;
    Object.assign(save, next); ctx.keep(); go(`#aircraft/${next.fleet.at(-1).id}`);
  };
}

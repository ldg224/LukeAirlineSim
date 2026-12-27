// The first part of an airport's page: who lives near it, who is based there, its gates in short, its runways and its rules. #airports/PER opens it.
import { esc, icon, placeName } from '../dom.js';
import { named } from '../tail.js';
import { segment } from '../money.js';
import { airportPhoto } from '../airport-photo.js';
import { createLiveMap } from '../livemap.js';
import { credit } from './country-places.js';
import { gatesNow } from './airport-gates.js';
import { airlinesIn } from '../../sim/airlines.js';
import { gateAirport, rentOf } from '../../sim/gates.js';
import { distanceKm } from '../../sim/geo.js';
import { citiesIn } from '../../sim/places.js';
import { slotAirport } from '../../sim/slots.js';

const plain = (s) => String(s ?? '').toLowerCase(), ORDERS = { people: ['Most People', (p, q) => q.c.people - p.c.people], km: ['Closest', (p, q) => p.km - q.km], name: ['A to Z', (p, q) => p.c.name.localeCompare(q.c.name)] };
const GATES = [['you', 'Yours'], ['offered', 'For Rent'], ['theirs', 'Other Airlines'], ['shared', 'Shared']];

// mine is the player's other airlines, as id => airline. Gives back what to do when the page closes.
export function overviewPart(box, ctx, a, here, mine) {
  const { world, save, fmt } = ctx, page = world.airportPages, { servesKm } = world.countryPages, km = (to) => distanceKm(a, to, world.astronomy), row = (name, value, note = '') => `<div><dt>${name}</dt><dd>${value}${note ? `<small>${note}</small>` : ''}</dd></div>`, part = (name, body, lead = '') => `<div><h2>${name}</h2>${lead ? `<p class="dim">${lead}</p>` : ''}${body}</div>`;
  // No total: some big cities are listed beside their own suburbs, which would count those people twice.
  const towns = citiesIn(world).map((c) => ({ c, km: km(c) })).filter((x) => x.km <= servesKm), town = ({ c, km: far }) => `<li><a href="#countries/${c.country}/city/${c.id}">${esc(c.name)}</a><small>${fmt.km(far)}</small><span>${fmt.whole(c.people)}</span></li>`, inOrder = (by) => [...towns].sort((p, q) => ORDERS[by][1](p, q) || p.c.name.localeCompare(q.c.name));
  const people = towns.length ? part('People Nearby', `<ul>${inOrder('people').slice(0, page.townsShown).map(town).join('')}</ul>${towns.length > page.townsShown ? `<button type="button" class="button port-all" data-towns>Show All ${fmt.whole(towns.length)}</button>` : ''}`, `The biggest towns and cities within ${fmt.km(servesKm)}.`) : part('People Nearby', '', `No town of about 5,000 people or more within ${fmt.km(servesKm)}.`);

  const week = (id) => here?.airlines.get(id)?.flights ?? 0, based = [...(save.airline.home === a.iata ? [{ x: save.airline, id: null, own: true }] : []), ...[...mine].filter(([, x]) => x.home === a.iata).map(([id, x]) => ({ x, id, own: true })), ...airlinesIn(world).filter((x) => x.bases?.[a.iata]).sort((p, q) => q.bases[a.iata] - p.bases[a.iata]).map((x) => ({ x, id: x.id }))];
  const airlines = part('Airlines Based Here', based.length ? `<ul>${based.map(({ x, id, own }) => `<li>${own ? named(x) : `<a href="#airlines/${id}">${named(x)}</a>`}<span>${fmt.count(week(id), 'Flight', 'Flights')} a Week</span></li>`).join('')}</ul>` : '', based.length ? '' : 'None. Every airline here is based somewhere else.');

  const list = gatesNow(world, save, a.iata), kinds = GATES.map(([kind, name]) => [kind, name, list.filter((g) => g.kind === kind || (kind === 'you' && g.kind === 'short')).length]).filter(([, , n]) => n), rents = list.filter((g) => g.kind === 'offered').map((g) => rentOf(world, g)), guessed = list.some((g) => g.guessed);
  const some = kinds.length > 1, gates = part('Gates', some ? `<p class="port-gates" aria-hidden="true">${kinds.map(([kind, , n]) => `<i class="is-${kind}" style="--v:${n}"></i>`).join('')}</p><dl>${kinds.map(([kind, name, n]) => row(`<i class="gate-key is-${kind}"></i>${name}`, fmt.whole(n))).join('')}${rents.length ? row('Rent From', `${fmt.money(Math.min(...rents))} a Week`) : ''}</dl>` : '', `${fmt.count(list.length, 'gate', 'gates')}${some ? '' : ', shared by every airline'}${!gateAirport(world, a.iata) ? '. The number is our estimate' : guessed ? '. Some are our estimate' : ''}.`);

  const runways = part('Runways', a.runways.length ? `<dl>${a.runways.map((r) => row(esc(r.name ?? 'Runway'), r.lengthM ? fmt.m(r.lengthM) : 'Length Not Recorded', esc(page.surfaces[plain(r.surface)] ?? 'Surface Not Recorded'))).join('')}</dl>` : '', a.runways.length ? '' : 'Nobody has recorded a runway here.');
  const ban = world.curfews.curfews.find((c) => c.iata === a.iata), abroad = world.internationalAirports.airports.find((x) => x.iata === a.iata), slots = slotAirport(world, a.iata), change = world.connections.leastMinutes;
  const rules = part('Good to Know', `<dl>${row('Night Ban', ban ? `${ban.from} to ${ban.until}` : 'None Known', ban ? `No take-off or landing${ban.internationalArrivalsFrom ? `. Flights from overseas may land from ${ban.internationalArrivalsFrom}` : ''}${ban.confirmed ? '' : '. Not confirmed'}` : '')}${row('Slots Needed', !slots ? 'No' : slots.needs === 'all' ? 'For Every Flight' : 'For Flights Overseas')}${row('Overseas Flights', abroad ? (abroad.overseasFlightsNow ? 'Yes' : 'Allowed, but None Now') : 'No')}${row('Time to Change Planes', `${fmt.whole(change.inside)} Minutes`, abroad ? `${fmt.whole(change.abroad)} when a flight goes overseas` : '')}${row('Height Above Sea', a.elevationM === null || a.elevationM === undefined ? 'Not Recorded' : fmt.m(a.elevationM))}</dl>`);
  const near = world.airports.filter((x) => x !== a).map((x) => ({ x, far: km(x) })).filter(({ far }) => far <= page.nearbyKm).sort((p, q) => p.far - q.far).slice(0, page.nearbyShown);
  const ports = part('Airports Close By', near.length ? `<ul>${near.map(({ x, far }) => `<li><span class="chip">${x.iata}</span><a href="#airports/${x.iata}">${esc(placeName(x))}</a><span>${fmt.km(far)}</span></li>`).join('')}</ul>` : '', near.length ? '' : `None within ${fmt.km(page.nearbyKm)}.`);

  box.innerHTML = `<div class="port-about"><div class="port-photo"></div>${people}${airlines}${gates}${runways}${rules}${ports}${towns.length ? credit : ''}</div><dialog class="gates-box port-towns" aria-labelledby="towns-title"></dialog>`;
  const all = box.querySelector('.port-towns'), show = (by) => { all.innerHTML = `<header><div><h2 id="towns-title">People Near ${esc(placeName(a))}</h2><p>Within ${fmt.km(servesKm)}, in a straight line.</p></div><button type="button" data-close aria-label="Close">${icon('x')}</button></header>${segment('by', Object.entries(ORDERS).map(([key, [name]]) => [key, name]), by, 'Order')}<ul>${inOrder(by).map(town).join('')}</ul>`; };
  box.addEventListener('click', (e) => { const d = e.target.closest('button')?.dataset; if (e.target === all || d?.close !== undefined) all.close(); else if (d?.towns !== undefined) { show('people'); all.showModal(); } else if (d?.by) { show(d.by); all.querySelector(`[data-by="${d.by}"]`).focus(); } });
  // The airport from above, or a small drawn map of the area when there is no picture.
  const { satellite } = world.settings, picture = box.querySelector('.port-photo'), { photo } = page; let close = () => {};
  const drawn = () => { picture.className = 'live-map'; picture.innerHTML = ''; const map = createLiveMap(picture, { ...world, settings: { ...world.settings, liveMap: { ...world.settings.liveMap, ...page.map } } }); map.draw({ places: [a, ...near.map(({ x }) => x)], routes: [], flying: [], label: `Map of ${placeName(a)} and the airports close by` }); close = () => map.destroy(); };
  if (satellite.key) close = airportPhoto(picture, { place: a, highM: Math.max(photo.leastM, ...a.runways.map((r) => r.lengthM ?? 0)) * photo.runwayTimes, satellite, earthM: world.gates.map.earthM, label: `${a.name} from above`, onFail: drawn }); else drawn();
  return () => close();
}

// The first screen: name the airline, give it codes and choose its home airport.
import { esc, photo, icon, logo, placeName } from '../dom.js';
import { bindPicker, searchAirports } from '../picker.js';
import { unpack } from '../pack.js';
import { checkFounding, checkTaken, foundAirline, isUsableSave } from '../../sim/airline.js';
import { countriesIn } from '../../sim/geo.js';
import { codesFor, homesFor } from '../../sim/starting.js';

export function showFounding(root, { world, now, replaceSave, startAirline, notice, fmt }) {
  const rules = world.founding, input = { name: '', iata: '', icao: '', home: '', colour: rules.colour }, ids = ['name', 'iata', 'icao', 'home'];
  const field = (id, label, hint, extra) => `<div class="field"><label for="${id}">${label}</label>${extra}<p class="hint" id="${id}-hint">${hint}</p><p class="problem" id="${id}-problem"></p></div>`;
  const free = (id) => `<span class="found-codes" data-free="${id}"></span>`, { areas } = rules.homes, [near] = world.leases.offers; let area = areas[0].name;
  root.innerHTML = `<main class="found">${photo(world.photos[rules.photo], 'found-photo')}
  <form class="found-form" novalidate>${logo(world.settings.game.name)}<h1>Start Your Airline</h1>
    <p class="lead">Pick a home anywhere in ${esc(world.region.name)}: ${fmt.whole(world.airports.length)} airports in ${fmt.whole(countriesIn(world.airports))} countries and territories.</p>
    ${field('name', 'Airline Name', 'You can change this later.', `<input id="name" autocomplete="off" maxlength="${rules.name.max}" aria-describedby="name-hint name-problem">`)}
    <div class="field-row">${field('iata', 'Flight Code', `${fmt.whole(rules.iataLength)} characters, used in flight numbers<span data-example></span>.${free('iata')}`, `<input id="iata" class="code-input" autocomplete="off" maxlength="${rules.iataLength}" aria-describedby="iata-hint iata-problem">`)}
    ${field('icao', 'Radio Code', `${fmt.whole(rules.icaoLength)} letters, used by air traffic control.${free('icao')}`, `<input id="icao" class="code-input" autocomplete="off" maxlength="${rules.icaoLength}" aria-describedby="icao-hint icao-problem">`)}</div>
    ${field('home', 'Home Airport', 'Search by city, airport, country or code.', `<div class="picker search">${icon('search')}<input id="home" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="home-list" aria-describedby="home-hint home-problem"><ul id="home-list" role="listbox" aria-label="Matching airports" hidden></ul></div>`)}
    <section class="found-homes"><h2>Good Places to Start</h2><div class="segment" role="group" aria-label="Part of the region">${areas.map((x) => `<button type="button" data-area="${esc(x.name)}">${esc(x.name)}</button>`).join('')}</div><div class="found-cards" data-homes></div><p class="hint">Routes one ${esc(near.name)} could fill with a flight a day each way, beside the airlines there now. Estimates.</p></section>
    <button class="button is-main" type="submit">Start with ${fmt.money(world.economy.startingCash)}</button>
    <p class="hint">Already have an airline? <label class="link-label">Bring Back a Backup<input type="file" id="restore" accept="application/json,.json" class="only-read"></label></p>
  </form></main>`;
  const $ = (s) => root.querySelector(s), homeBox = $('#home');
  let tried = false;
  const check = () => {
    // Something another airline has is said at once. The rest waits until the player tries to start.
    const taken = checkTaken(world, input), problems = { ...checkFounding(input, rules, world.airports), ...taken }, shown = tried ? problems : taken;
    for (const id of ids) { $(`#${id}-problem`).textContent = shown[id] ?? ''; $(`#${id}`).setAttribute('aria-invalid', Boolean(shown[id])); }
    $('[data-example]').textContent = input.iata.length === rules.iataLength ? `, such as ${input.iata} ${world.flying.firstNumber}` : ''; return problems;
  };
  // Codes follow the name until the player writes their own. More shows the next few.
  const own = { iata: false, icao: false }, from = { iata: 0, icao: 0 };
  const offer = (id) => {
    const list = codesFor(world, input.name, id), { each } = rules.codes; if (from[id] >= list.length) from[id] = 0; if (!own[id]) { input[id] = list[0] ?? ''; $(`#${id}`).value = input[id]; }
    $(`[data-free="${id}"]`).innerHTML = list.length ? `${list.slice(from[id], from[id] + each).map((c) => `<button type="button" data-code="${id}" data-value="${c}" aria-pressed="${c === input[id]}">${c}</button>`).join('')}${list.length > each ? `<button type="button" data-next="${id}" aria-label="More codes">More</button>` : ''}` : '';
  };
  const drawHomes = () => {
    root.querySelectorAll('[data-area]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.area === area)));
    $('[data-homes]').innerHTML = homesFor(world, area).map((x) => `<button type="button" data-home="${x.airport.iata}" aria-pressed="${x.airport.iata === input.home}"><b>${esc(placeName(x.airport))}</b><span>${x.routes ? `${fmt.count(x.routes, 'route', 'routes')} to fill` : 'Quiet, for small aircraft'}</span><small>${fmt.short(x.people).replace(/^\D+/, '')} passengers a year${x.domestic ? ' inside the country' : ''}. ${x.based ? `${fmt.count(x.based, 'airline', 'airlines')} based here` : 'No airline based here'}${x.slots ? '. Needs slots' : ''}${x.gates ? `. ${fmt.count(x.gates, 'gate', 'gates')} to rent` : ''}. ${fmt.money(x.weekly)} a week to be here</small></button>`).join('');
  };
  const setHome = (a) => { input.home = a.iata; homeBox.value = `${placeName(a)} (${a.iata})`; check(); drawHomes(); };
  $('form').onclick = (e) => {
    const b = e.target.closest('button'), d = b?.dataset; if (!d) return;
    if (d.code) { own[d.code] = true; input[d.code] = d.value; $(`#${d.code}`).value = d.value; check(); offer(d.code); $(`[data-value="${d.value}"][data-code="${d.code}"]`).focus(); } else if (d.next) { from[d.next] += rules.codes.each; offer(d.next); $(`[data-next="${d.next}"]`).focus(); }
    else if (d.area) { area = d.area; drawHomes(); } else if (d.home) { setHome(world.airports.find((a) => a.iata === d.home)); $(`[data-home="${d.home}"]`).focus(); }
  };
  $('#name').oninput = (e) => { input.name = e.target.value; from.iata = from.icao = 0; offer('iata'); offer('icao'); check(); }; drawHomes();
  for (const id of ['iata', 'icao']) $(`#${id}`).oninput = (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); input[id] = e.target.value; own[id] = Boolean(input[id]); check(); };
  bindPicker(homeBox, $('#home-list'), { find: (text) => searchAirports(world, text), nothing: 'No airport matches. Try a city or a 3-letter code.', onType: () => { input.home = ''; check(); drawHomes(); },
    onPick: ({ value: a }) => setHome(a) });
  $('#restore').onchange = async (e) => {
    try { const s = unpack(await e.target.files[0].text()); if (!isUsableSave(s, world.settings.game.saveVersion, world)) throw new Error(); replaceSave(s); } catch { notice(`That file is not a ${world.settings.game.name} backup.`); e.target.value = ''; }
  };
  $('form').onsubmit = (e) => {
    e.preventDefault(); tried = true; const problems = check(), first = ids.find((id) => problems[id]);
    if (first) { $(`#${first}`).focus(); return; }
    startAirline(foundAirline(input, now(), { economy: world.economy, version: world.settings.game.saveVersion }));
  };
}

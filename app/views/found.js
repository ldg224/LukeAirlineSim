// The first screen: name the airline, give it codes and choose its home airport.
import { esc, photo, icon, logo, placeName } from '../dom.js';
import { bindPicker, searchAirports } from '../picker.js';
import { unpack } from '../pack.js';
import { checkFounding, checkTaken, foundAirline, isUsableSave } from '../../sim/airline.js';
import { countriesIn } from '../../sim/geo.js';

export function showFounding(root, { world, now, replaceSave, startAirline, notice, fmt }) {
  const rules = world.founding, input = { name: '', iata: '', icao: '', home: '', colour: rules.colour }, ids = ['name', 'iata', 'icao', 'home'];
  const field = (id, label, hint, extra) => `<div class="field"><label for="${id}">${label}</label>${extra}<p class="hint" id="${id}-hint">${hint}</p><p class="problem" id="${id}-problem"></p></div>`;
  root.innerHTML = `<main class="found">${photo(world.photos[rules.photo], 'found-photo')}
  <form class="found-form" novalidate>${logo(world.settings.game.name)}<h1>Start Your Airline</h1>
    <p class="lead">Pick a home anywhere in ${esc(world.region.name)}: ${fmt.whole(world.airports.length)} airports in ${fmt.whole(countriesIn(world.airports))} countries and territories.</p>
    ${field('name', 'Airline Name', 'You can change this later.', `<input id="name" autocomplete="off" maxlength="${rules.name.max}" aria-describedby="name-hint name-problem">`)}
    <div class="field-row">${field('iata', 'Flight Code', `${fmt.whole(rules.iataLength)} characters, used in flight numbers.`, `<input id="iata" class="code-input" autocomplete="off" maxlength="${rules.iataLength}" aria-describedby="iata-hint iata-problem">`)}
    ${field('icao', 'Radio Code', `${fmt.whole(rules.icaoLength)} letters, used by air traffic control.`, `<input id="icao" class="code-input" autocomplete="off" maxlength="${rules.icaoLength}" aria-describedby="icao-hint icao-problem">`)}</div>
    ${field('home', 'Home Airport', 'Search by city, airport, country or code.', `<div class="picker search">${icon('search')}<input id="home" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="home-list" aria-describedby="home-hint home-problem"><ul id="home-list" role="listbox" aria-label="Matching airports" hidden></ul></div>`)}
    <button class="button is-main" type="submit">Start with ${fmt.money(world.economy.startingCash)}</button>
    <p class="hint">Already have an airline? <label class="link-label">Bring Back a Backup<input type="file" id="restore" accept="application/json,.json" class="only-read"></label></p>
  </form></main>`;
  const $ = (s) => root.querySelector(s), homeBox = $('#home');
  let tried = false;
  const check = () => {
    // Something another airline has is said at once. The rest waits until the player tries to start.
    const taken = checkTaken(world, input), problems = { ...checkFounding(input, rules, world.airports), ...taken }, shown = tried ? problems : taken;
    for (const id of ids) { $(`#${id}-problem`).textContent = shown[id] ?? ''; $(`#${id}`).setAttribute('aria-invalid', Boolean(shown[id])); }
    return problems;
  };
  $('#name').oninput = (e) => { input.name = e.target.value; check(); };
  for (const id of ['iata', 'icao']) $(`#${id}`).oninput = (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); input[id] = e.target.value; check(); };
  bindPicker(homeBox, $('#home-list'), { find: (text) => searchAirports(world, text), nothing: 'No airport matches. Try a city or a 3-letter code.', onType: () => { input.home = ''; check(); },
    onPick: ({ value: a }) => { input.home = a.iata; homeBox.value = `${placeName(a)} (${a.iata})`; check(); } });
  $('#restore').onchange = async (e) => {
    try { const s = unpack(await e.target.files[0].text()); if (!isUsableSave(s, world.settings.game.saveVersion, world)) throw new Error(); replaceSave(s); } catch { notice(`That file is not a ${world.settings.game.name} backup.`); e.target.value = ''; }
  };
  $('form').onsubmit = (e) => {
    e.preventDefault(); tried = true; const problems = check(), first = ids.find((id) => problems[id]);
    if (first) { $(`#${first}`).focus(); return; }
    startAirline(foundAirline(input, now(), { economy: world.economy, version: world.settings.game.saveVersion }));
  };
}

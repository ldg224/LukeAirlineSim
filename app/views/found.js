// The first screen: name the airline, give it codes, a home and a colour.
import { esc, photo, icon, placeName } from '../dom.js';
import { bindPicker } from '../picker.js';
import { checkFounding, foundAirline, isUsableSave } from '../../sim/airline.js';
import { applyAccent } from '../colour.js';

export function showFounding(root, { world, now, replaceSave, notice, fmt }) {
  const rules = world.founding, input = { name: '', iata: '', icao: '', home: '', colour: rules.colours[0].value };
  applyAccent(input.colour, world.settings.contrast);
  const field = (id, label, hint, extra) => `<div class="field"><label for="${id}">${label}</label>${extra}<p class="hint" id="${id}-hint">${hint}</p><p class="problem" id="${id}-problem"></p></div>`;
  root.innerHTML = `<main class="found">${photo(world.photos[world.founding.photo], 'found-photo')}
  <form class="found-form" novalidate><p class="game-name">${icon('plane-takeoff')}${esc(world.settings.game.name)}</p><h1>Found your airline</h1>
    <p class="lead">Pick a home anywhere in ${esc(world.region.name)}: ${fmt.whole(world.airports.length)} airports in ${fmt.whole(new Set(world.airports.map((a) => a.country)).size)} countries and territories.</p>
    ${field('name', 'Airline name', 'You can change this later.', `<input id="name" autocomplete="off" maxlength="${rules.name.max}" aria-describedby="name-hint name-problem">`)}
    <div class="field-row">${field('iata', 'Flight code', '2 characters, used in flight numbers.', '<input id="iata" class="code-input" autocomplete="off" maxlength="2" aria-describedby="iata-hint iata-problem">')}
    ${field('icao', 'Radio code', '3 letters, used by air traffic control.', `<input id="icao" class="code-input" autocomplete="off" maxlength="${1 + 2}" aria-describedby="icao-hint icao-problem">`)}</div>
    ${field('home', 'Home airport', 'Search by city, airport, country or code.', `<div class="picker search">${icon('search')}<input id="home" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="home-list" aria-describedby="home-hint home-problem"><ul id="home-list" role="listbox" hidden></ul></div>`)}
    <fieldset class="field"><legend>Airline colour</legend><div class="swatches">${rules.colours.map((c, i) => `<label class="swatch" style="--v:${c.value}"><input type="radio" name="colour" value="${c.value}" ${i ? '' : 'checked'}><span class="only-read">${esc(c.name)}</span></label>`).join('')}
      <label class="swatch-own">Your own<input type="color" id="own-colour" value="${rules.colours[0].value}"></label></div></fieldset>
    <div class="nameplate" aria-hidden="true"><span class="badge" data-plate="iata"></span><strong data-plate="name"></strong><span data-plate="home"></span></div>
    <button class="button is-main" type="submit">Found airline with ${fmt.money(world.economy.startingCash)}</button>
    <p class="hint">Already have one? <label class="link-label">Bring back a backup file<input type="file" id="restore" accept="application/json,.json" class="only-read"></label></p>
  </form></main>`;
  const $ = (s) => root.querySelector(s), list = $('#home-list'), homeBox = $('#home');
  let tried = false;
  const plate = () => {
    $('[data-plate="iata"]').textContent = input.iata || '?'; $('[data-plate="name"]').textContent = input.name.trim() || 'Your airline';
    const a = world.airports.find((x) => x.iata === input.home); $('[data-plate="home"]').textContent = a ? `Based in ${a.city || a.name}` : 'No home airport yet';
  };
  const check = () => {
    const problems = checkFounding(input, rules, world.airports);
    for (const id of ['name', 'iata', 'icao', 'home']) { $(`#${id}-problem`).textContent = tried ? problems[id] ?? '' : ''; $(`#${id}`).setAttribute('aria-invalid', Boolean(tried && problems[id])); }
    return problems;
  };
  const choose = (a) => { input.home = a.iata; homeBox.value = `${placeName(a)} (${a.iata})`; plate(); check(); };
  $('#name').oninput = (e) => { input.name = e.target.value; plate(); check(); };
  for (const id of ['iata', 'icao']) $(`#${id}`).oninput = (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); input[id] = e.target.value; plate(); check(); };
  bindPicker(homeBox, list, world, { onPick: choose, onType: () => { input.home = ''; plate(); check(); } });
  const paint = (value) => { input.colour = value; applyAccent(value, world.settings.contrast); };
  root.querySelectorAll('[name="colour"]').forEach((r) => { r.onchange = () => { paint(r.value); $('#own-colour').value = r.value; }; });
  $('#own-colour').oninput = (e) => { root.querySelectorAll('[name="colour"]').forEach((r) => { r.checked = r.value === e.target.value; }); paint(e.target.value); };
  $('#restore').onchange = async (e) => {
    try { const s = JSON.parse(await e.target.files[0].text()); if (!isUsableSave(s, world.settings.game.saveVersion, world.airports)) throw new Error(); replaceSave(s); } catch { notice('That file is not a LukeAirlineSim backup.'); e.target.value = ''; }
  };
  $('form').onsubmit = (e) => {
    e.preventDefault(); tried = true; const problems = check(), first = ['name', 'iata', 'icao', 'home'].find((id) => problems[id]);
    if (first) { $(`#${first}`).focus(); return; }
    replaceSave(foundAirline(input, now(), { economy: world.economy, version: world.settings.game.saveVersion }));
  };
  plate();
}

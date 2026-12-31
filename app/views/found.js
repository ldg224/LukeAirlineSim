// The first screen: name the airline, give it codes and choose its home airport.
import { esc, photo, icon, logo, placeName } from '../dom.js';
import { bindPicker, searchAirports } from '../picker.js';
import { tail } from '../tail.js';
import { LATER, logoFrom, uploadLogo } from '../your-logo.js';
import { colourFor } from '../../sim/airline-colour.js';
import { airlinesIn } from '../../sim/airlines.js';
import { openBackup, wrongBackup } from '../sisters.js';
import { mayLiveIn } from '../../sim/systems/sisters.js';
import { checkFounding, checkTaken, foundAirline } from '../../sim/airline.js';
import { typeFacts } from '../../sim/fleet.js';
import { countriesIn } from '../../sim/geo.js';
import { codesFor, homesFor } from '../../sim/starting.js';

export function showFounding(root, { world, now, takeNames, replaceSave, startAirline, notice, fmt, parent, past, sisters }) {
  // With a parent, it founds another airline of the player's, with money from that one and a home where it may fly.
  const { leastMove } = world.sisters, mayLive = (a) => !parent || mayLiveIn(world, parent.airline.home, a.iata), family = parent ? [parent.airline, ...parent.sisters.others] : [], same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const ours = (input) => Object.fromEntries(['name', 'iata', 'icao'].flatMap((key) => (input[key] && family.some((x) => same(x[key], input[key])) ? [[key, 'One of your airlines has this already.']] : [])));
  const amountNow = () => Math.round(Number(root.querySelector('#amount')?.value)), amountWrong = () => { if (!parent) return ''; const n = amountNow(); return !(n >= leastMove) ? `Move ${fmt.money(leastMove)} or more.` : n > parent.cash ? `${parent.airline.name} has ${fmt.money(parent.cash)}.` : ''; };
  const rules = world.founding, input = { name: '', iata: '', icao: '', home: '', colour: colourFor(world, [], airlinesIn(world).map((x) => x.colour)) }, ids = ['name', 'iata', 'icao', 'logo', 'home']; let later = false;
  const field = (id, label, hint, extra) => `<div class="field"><label for="${id}">${label}</label>${extra}<p class="hint" id="${id}-hint">${hint}</p><p class="problem" id="${id}-problem"></p></div>`;
  const free = (id) => `<span class="found-codes" data-free="${id}"></span>`, areas = rules.homes.areas.filter((x) => homesFor(world, x.name).some((y) => mayLive(y.airport))), first = typeFacts(world, rules.firstTypes[0]); let area = areas[0].name;
  root.innerHTML = `<main class="found">${photo(world.photos[rules.photo], 'found-photo')}
  <form class="found-form" novalidate>${logo(world.settings.game.name)}<h1>${parent ? 'Start Another Airline' : 'Start Your Airline'}</h1>
    <p class="lead">${parent ? `It gets its own aircraft, staff and accounts. Its home can be anywhere ${esc(parent.airline.name)} flies without crossing a border it needs rights for.` : past ? world.players.on ? `The whole world is open now, and every player starts again together. Start a new one here. It replaces ${esc(past)}.` : `${esc(past)} flew before The Great Reset, when nearly every aircraft in the world went overseas. Every airline starts again from nothing, so start a new one here. It replaces ${esc(past)}.` : `Pick a home anywhere in ${esc(world.region.name)}: ${fmt.whole(world.airports.length)} airports in ${fmt.whole(countriesIn(world.airports))} countries and territories.`}</p>
    ${field('name', 'Airline Name', 'You can change this later.', `<input id="name" autocomplete="off" maxlength="${rules.name.max}" aria-describedby="name-hint name-problem">`)}
    <div class="field-row">${field('iata', 'Flight Code', `${fmt.whole(rules.iataLength)} characters, used in flight numbers<span data-example></span>.`, `<input id="iata" class="code-input" autocomplete="off" maxlength="${rules.iataLength}" aria-describedby="iata-hint iata-problem">${free('iata')}`)}
    ${field('icao', 'Radio Code', `${fmt.whole(rules.icaoLength)} letters, used by air traffic control.`, `<input id="icao" class="code-input" autocomplete="off" maxlength="${rules.icaoLength}" aria-describedby="icao-hint icao-problem">${free('icao')}`)}</div>
    <div class="field found-logo" role="group" aria-labelledby="logo-title"><b id="logo-title">Airline Logo</b><div data-logo-now></div><p class="hint">Every player sees it beside your name. A square picture with a clear background looks best.</p><p class="problem" id="logo-problem"></p></div>
    ${field('home', 'Home Airport', 'Search by city, airport, country or code.', `<div class="picker search">${icon('search')}<input id="home" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="home-list" aria-describedby="home-hint home-problem"><ul id="home-list" role="listbox" aria-label="Matching airports" hidden></ul></div>`)}
    <section class="found-homes"><h2>Good Places to Start</h2><div class="segment" role="group" aria-label="Part of the world">${areas.map((x) => `<button type="button" data-area="${esc(x.name)}">${esc(x.name)}</button>`).join('')}</div><div class="found-cards" data-homes></div><p class="hint">Routes one ${esc(first.name)} could fill with a flight a day each way${world.living.on ? ' from the first day' : ', beside the airlines there now'}. Estimates. <span data-weekly></span></p></section>
    ${parent ? field('amount', 'Money to Move Across', `It comes from ${esc(parent.airline.name)}, which has ${fmt.money(parent.cash)}. You can move more later.`, `<input id="amount" type="number" inputmode="numeric" min="${leastMove}" value="${leastMove}" aria-describedby="amount-hint amount-problem">`) : ''}<div class="found-go"><button class="button is-main" type="submit">${parent ? 'Start This Airline' : `Start with ${fmt.money(world.economy.startingCash)}`}</button></div>
    ${parent ? '<p class="hint"><a href="#your-airlines">Go Back Without Starting One</a></p>' : `<p class="hint">Already have an airline? <label class="link-label">Bring Back a Backup<input type="file" id="restore" accept="application/json,.json" class="only-read"></label></p>`}
  </form></main>`;
  const $ = (s) => root.querySelector(s), homeBox = $('#home');
  let tried = false; const lost = {};
  const check = () => {
    // Something another airline has is said at once. The rest waits until the player tries to start.
    const taken = { ...Object.fromEntries(Object.entries(lost).filter(([id, was]) => was === input[id]).map(([id]) => [id, 'Another player has just taken this. Choose another.'])), ...checkTaken(world, input), ...ours(input) }, problems = { ...checkFounding(input, rules, world.airports), ...(input.logo || later ? {} : { logo: `Upload a logo, or press ${LATER}.` }), ...taken }, shown = tried ? problems : taken;
    for (const id of ids) { $(`#${id}-problem`).textContent = shown[id] ?? ''; $(`#${id}`).setAttribute('aria-invalid', Boolean(shown[id])); }
    $('[data-example]').textContent = input.iata.length === rules.iataLength ? `, such as ${input.iata} ${world.flying.firstNumber}` : ''; if (parent) { const wrong = amountWrong(); $('#amount-problem').textContent = wrong; $('#amount').setAttribute('aria-invalid', Boolean(wrong)); } return problems;
  };
  // A logo is needed, unless the player asks to be reminded the next time the game is opened (app/your-logo.js).
  const logoRow = $('[data-logo-now]'), drawLogo = (at) => { logoRow.innerHTML = `${input.logo ? tail(input) : ''}<p class="actions">${uploadLogo(input.logo)}${input.logo ? '' : `<button type="button" class="button" data-later aria-pressed="${later}">${icon('check')}${LATER}</button>`}</p>`; logoRow.querySelector('input').id = 'logo'; logoRow.querySelector('input').setAttribute('aria-describedby', 'logo-problem'); if (at) logoRow.querySelector(at).focus({ preventScroll: true }); };
  logoRow.onclick = (e) => { if (e.target.closest('[data-later]')) { later = !later; drawLogo('[data-later]'); check(); } };
  logoRow.onchange = async (e) => { const made = await logoFrom({ world, notice }, e.target); if (made && root.contains(logoRow)) { Object.assign(input, made); drawLogo('input'); check(); } }; drawLogo();
  // Codes follow the name until the player writes their own. More shows the next few.
  const own = { iata: false, icao: false }, from = { iata: 0, icao: 0 };
  const offer = (id) => {
    const list = codesFor(world, input.name, id), { each } = rules.codes; if (from[id] >= list.length) from[id] = 0; if (!own[id]) { input[id] = list[0] ?? ''; $(`#${id}`).value = input[id]; }
    $(`[data-free="${id}"]`).innerHTML = list.length ? `${list.slice(from[id], from[id] + each).map((c) => `<button type="button" data-code="${id}" data-value="${c}" aria-pressed="${c === input[id]}">${c}</button>`).join('')}${list.length > each ? `<button type="button" data-next="${id}" aria-label="More codes">More</button>` : ''}` : '';
  };
  const drawHomes = () => {
    root.querySelectorAll('[data-area]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.area === area)));
    // Nearly every home has the same weekly bill, so it is said once below them, and only a home that differs says its own.
    const list = homesFor(world, area).filter((x) => mayLive(x.airport)), [[usual, same]] = [...Map.groupBy(list, (x) => x.weekly)].sort(([, a], [, b]) => b.length - a.length);
    $('[data-weekly]').textContent = `Being there costs ${fmt.money(usual)} a week${same.length < list.length ? ', unless a home says otherwise' : ''}.`;
    $('[data-homes]').innerHTML = list.map((x) => `<button type="button" data-home="${x.airport.iata}" aria-pressed="${x.airport.iata === input.home}"><b>${icon('check')}${esc(placeName(x.airport))}</b><span>${x.routes ? fmt.count(x.routes, 'Route to Fill', 'Routes to Fill') : 'Quiet, for Small Aircraft'}</span><small>${fmt.short(x.people).replace(/^\D+/, '')} passengers a year${x.domestic ? ' inside the country' : ''}${world.living.on ? ' before The Great Reset' : ''}. ${x.based ? `${fmt.count(x.based, 'airline', 'airlines')} based here` : 'No airline based here'}${x.slots ? '. Every flight needs a booked time' : ''}${x.gates ? `. ${fmt.count(x.gates, 'gate', 'gates')} to rent` : ''}.</small><small>${x.weekly === usual ? '' : `${fmt.money(x.weekly)} a Week to Be Here`}</small></button>`).join('');
  };
  const setHome = (a) => { input.home = a.iata; homeBox.value = `${placeName(a)} (${a.iata})`; check(); drawHomes(); };
  $('form').onclick = (e) => {
    const b = e.target.closest('button'), d = b?.dataset; if (!d) return;
    if (d.code) { own[d.code] = true; input[d.code] = d.value; $(`#${d.code}`).value = d.value; check(); offer(d.code); $(`[data-value="${d.value}"][data-code="${d.code}"]`).focus(); } else if (d.next) { from[d.next] += rules.codes.each; offer(d.next); $(`[data-next="${d.next}"]`).focus(); }
    else if (d.area) { area = d.area; drawHomes(); } else if (d.home) { setHome(world.airports.find((a) => a.iata === d.home)); $(`[data-home="${d.home}"]`).focus(); }
  };
  $('#name').oninput = (e) => { input.name = e.target.value; from.iata = from.icao = 0; offer('iata'); offer('icao'); check(); }; drawHomes();
  for (const id of ['iata', 'icao']) $(`#${id}`).oninput = (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); input[id] = e.target.value; own[id] = Boolean(input[id]); check(); };
  bindPicker(homeBox, $('#home-list'), { find: (text) => searchAirports(world, text).filter(({ value }) => mayLive(value)), nothing: 'No airport matches. Try a city or a 3-letter code.', onType: () => { input.home = ''; check(); drawHomes(); },
    onPick: ({ value: a }) => setHome(a) });
  if (parent) $('#amount').oninput = check; else $('#restore').onchange = async (e) => {
    try { await replaceSave(openBackup(world, await e.target.files[0].text())); } catch (error) { notice(wrongBackup(world, error)); e.target.value = ''; }
  };
  // The list of airlines is a few minutes old at most, so the online store has the last word on who was first.
  const stillFree = async (at) => { if (!takeNames) return true; const gone = await takeNames(input, at); for (const id of gone) lost[id] = input[id]; if (gone.length) { check(); $(`#${gone[0]}`)?.focus(); } return !gone.length; };
  $('form').onsubmit = async (e) => {
    e.preventDefault(); const start = $('[type="submit"]'); if (start.disabled) return; tried = true; const problems = check(), first = ids.find((id) => problems[id]);
    if (first) { $(`#${first}`).focus(); return; }
    if (parent) { if (amountWrong()) { $('#amount').focus(); return; } start.disabled = true; try { if (!(await stillFree(now()))) { start.disabled = false; return; } const done = await sisters.start(input, amountNow()); if (done.problem) { start.disabled = false; notice('That airline couldn’t be started. Check the money and try again.'); } } catch (error) { console.error(error); start.disabled = false; notice(error.message); } return; }
    const at = now(); start.disabled = true; try { if (!(await stillFree(at))) { start.disabled = false; return; } } catch (error) { console.error(error); start.disabled = false; notice(error.message); return; }
    startAirline(foundAirline(input, at, { economy: world.economy, version: world.settings.game.saveVersion, living: world.living, players: world.players, airports: world.airports }));
  };
}

// The airline itself (name, codes, description, logo, home and hubs), how it is run, light or dark, backups and credits.
import { esc, icon, pageHead, placeName } from '../dom.js';
import { backupOf, openBackup, wrongBackup } from '../sisters.js';
import { segment } from '../money.js';
import { smallPicture } from '../pictures.js';
import { tail } from '../tail.js';
import { bindPicker, searchAirports } from '../picker.js';
import { checkFounding, checkTaken } from '../../sim/airline.js';
import { airportOf } from '../../sim/demand.js';
import { hotelsWeekly, needOf } from '../../sim/personnel.js';
import { moveHome, nextNumber } from '../../sim/systems/company.js';
import { typeOf } from '../../sim/fleet.js';

export const styles = ['settings.tokens', 'settings'];

export function show(root, ctx) {
  const { world, save, fmt, keep, notice, replaceSave, now, home, redraw, theme, setTheme, online } = ctx, rules = world.founding, game = world.settings.game, own = world.airlineRules, city = (iata) => esc(placeName(airportOf(world, iata)));
  let a = save.airline, mineNow = save.company;
  const credit = (c) => `<tr><th scope="row">${esc(c.what)}</th><td><a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.who)}</a></td><td>${esc(c.licence)}</td></tr>`;
  // What it is on the left, what you can change on the right.
  const row = (name, about, body, more = '') => `<section class="set-row" ${more}><div><h2>${name}</h2>${about ? `<p class="lead">${about}</p>` : ''}</div><div class="set-body">${body}</div></section>`;
  root.innerHTML = `<div class="page">${pageHead('Settings', `${esc(a.name)} started on ${fmt.date(save.foundedAt, home.zone)} in ${city(a.began ?? home.iata)}.`)}
  <div class="card set-list"><form class="set-row" data-airline novalidate><div><h2>Your Airline</h2><p class="lead">The name and codes passengers see.</p></div><div class="set-body"><div class="form-grid"><p class="field"><label for="name">Name</label><input id="name" maxlength="${rules.name.max}" value="${esc(a.name)}"></p><p class="field"><label for="iata">Flight Code</label><input id="iata" class="code-input" maxlength="${rules.iataLength}" value="${esc(a.iata)}"></p><p class="field"><label for="icao">Radio Code</label><input id="icao" class="code-input" maxlength="${rules.icaoLength}" value="${esc(a.icao)}"></p><p class="field set-about"><label for="about">Description</label><textarea id="about" rows="4" maxlength="${own.descriptionMost}" aria-describedby="about-hint">${esc(mineNow.about ?? '')}</textarea><small class="hint" id="about-hint">What your airline is about. Up to ${fmt.whole(own.descriptionMost)} characters.</small></p></div><p class="problem" role="alert"></p><p class="actions"><button class="button" type="submit">Save Changes</button></p></div></form>
  ${row('Logo', 'Shown beside your name in lists. A square picture with a clear background looks best.', '<div class="set-logo" data-logo-now></div>')}
  ${row('Home Base', `${city(home.iata)} (${home.iata}). New aircraft arrive here, and crews need no hotel. You can move to any airport in ${esc(world.region.countries[home.country])}, for free.`, `<div class="picker search">${icon('search')}<input id="new-home" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="new-home-list" aria-label="Find a new home base" placeholder="City, Airport or Code"><ul id="new-home-list" role="listbox" aria-label="Matching airports" hidden></ul></div><div data-move></div>`)}
  ${row('Hubs', `The airports your airline is built around, most important at the top. Up to ${fmt.whole(own.hubsMost)}.`, `<div data-hubs></div>`)}
  ${row('Fleet Numbers', `Numbers new aircraft as they join. The ones you have keep theirs.`, `<div data-numbers></div>`)}
  ${row('Travel Agents', `Agents bring in people who don't book with you directly, most of all on flights overseas, and charge for each one. Without them, selling a ticket costs about ${fmt.percent(own.agents.saves)} less, but about ${fmt.percent(1 - own.agents.homeTimes)} fewer people choose you at home and ${fmt.percent(1 - own.agents.overseasTimes)} fewer overseas. Estimates.`, `<div>${segment('agents', [['yes', 'Sell Through Agents'], ['no', 'Sell Direct Only']], mineNow.noAgents ? 'no' : 'yes', 'Travel agents')}</div>`)}
  ${online ? '<section class="set-row is-account" data-account></section>' : ''}${row('Backup', `${online ? 'Your airline is saved to your account as you play. A backup is an extra copy of your own, as it is right now.' : 'Your airline is kept in this browser only. Clearing browser data removes it, so download a backup now and then.'}`, `<p class="actions"><button type="button" class="button" data-backup>${icon('download')}Download Backup</button><label class="button">${icon('upload')}Bring Back a Backup<input type="file" accept="application/json,.json" class="only-read" data-restore></label></p>`)}
  ${row('Light or Dark', '', `<p class="actions"><span class="segment" role="group" aria-label="Light or dark"><button type="button" data-theme-is="light">${icon('sun')}Light</button><button type="button" data-theme-is="dark">${icon('moon')}Dark</button></span></p>`)}
  ${row('Start Again', '', `<div data-end></div>`)}</div>
  <section class="card side-card"><h2>Credits and Sources</h2><table class="credits"><tbody>${world.credits.map(credit).join('')}${Object.values(world.photos).map((p) => credit({ what: p.alt, who: `Photo by ${p.by}`, licence: `${p.licence}, ${p.changes}`, url: p.page })).join('')}</tbody></table><p class="hint">Aircraft photos show the type, in the colours of the airline that flies it. This game is not connected with any airline or manufacturer.</p></section></div>`;
  const $ = (s) => root.querySelector(s), marks = () => root.querySelectorAll('[data-theme-is]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeIs === theme())));
  root.querySelectorAll('[data-theme-is]').forEach((b) => { b.onclick = () => { setTheme(b.dataset.themeIs); marks(); }; }); marks();
  $('[data-airline]').onsubmit = async (e) => {
    e.preventDefault(); const next = { ...a, name: $('#name').value, iata: $('#iata').value.toUpperCase(), icao: $('#icao').value.toUpperCase() }, about = $('#about').value.trim();
    const [first] = Object.entries({ ...checkFounding(next, rules, world.airports), ...checkTaken(world, next, a) });
    if (first) { $('.problem').textContent = `${root.querySelector(`label[for="${first[0]}"]`).textContent}: ${first[1]}`; $(`#${first[0]}`).focus(); return; }
    if (ctx.takeNames) {
      let gone; try { gone = await ctx.takeNames(next, save.foundedAt); } catch (error) { $('.problem').textContent = error.message; return; }
      if (gone.length) { $('.problem').textContent = `${root.querySelector(`label[for="${gone[0]}"]`).textContent}: Another player has just taken this. Choose another.`; $(`#${gone[0]}`).focus(); return; }
      if (!root.contains(e.target)) return;
    }
    Object.assign(a, next, { name: next.name.trim() }); mineNow.about = about; keep(); redraw(); notice('Changes saved.');
  };
  // The logo is saved as it is chosen. Only its own row is drawn again, so a name that is typed but not saved stays there.
  const logoRow = $('[data-logo-now]'), drawLogo = () => { const { logo } = save.airline; logoRow.innerHTML = `${tail(save.airline)}<p class="actions"><label class="button">${icon('upload')}${logo ? 'Upload New Logo' : 'Upload Logo'}<input type="file" accept="image/*" class="only-read" data-logo></label>${logo ? '<button type="button" class="button" data-no-logo>Remove Logo</button>' : ''}</p>`; };
  const keepLogo = (picture) => { const { problem } = ctx.act('company', (_, all) => { const { logo, ...rest } = all.airline; all.airline = picture ? { ...rest, logo: picture } : rest; }); if (problem) return; a = save.airline; mineNow = save.company; drawLogo(); logoRow.querySelector('[data-logo]').focus({ preventScroll: true }); notice(picture ? 'Your logo has been saved.' : 'Your logo has been removed.'); };
  logoRow.onclick = (e) => { if (e.target.closest('[data-no-logo]')) keepLogo(null); };
  logoRow.onchange = async (e) => { const [file] = e.target.files; e.target.value = ''; if (!file) return; const picture = await smallPicture(file, { px: own.logoPx, most: own.logoMost, quality: own.logoQuality }); if (!root.contains(logoRow)) return; if (picture) keepLogo(picture); else notice('That picture could not be used. Try a PNG or JPG.'); }; drawLogo();
  const set = (change, said) => { const { problem } = ctx.act('company', change); if (problem) return problem; const { scrollY: top } = window, { id } = document.activeElement; redraw(); scrollTo(0, top); if (id) document.getElementById(id)?.focus({ preventScroll: true }); if (said) notice(said); return null; };
  root.querySelectorAll('[data-agents]').forEach((b) => { b.onclick = () => set((mine) => { mine.noAgents = b.dataset.agents === 'no'; }, b.dataset.agents === 'no' ? 'You sell your own tickets now.' : 'Travel agents sell your tickets now.'); });

  // Home base: what moving would do is shown before anything moves.
  const box = $('#new-home'), near = { ...world, airports: world.airports.filter((x) => x.country === home.country && x !== home) }, hotels = (s) => hotelsWeekly(world, s, needOf(world, s).away);
  const plan = (to) => {
    if (!to) { $('[data-move]').innerHTML = ''; return; }
    const was = hotels(save), will = hotels({ ...save, airline: { ...a, home: to.iata }, personnel: { ...save.personnel, bases: save.personnel.bases.filter((x) => x !== to.iata) } });
    $('[data-move]').innerHTML = `<ul class="set-moves"><li>New aircraft arrive in ${city(to.iata)}, and crews based there go home at night.</li><li>${city(home.iata)} stays a station. Its gates, slots, lounges and hangars stay where they are.</li><li>${was === will ? 'Your crew hotels cost the same.' : `Crew hotels go from ${fmt.money(was)} to ${fmt.money(will)} a week.`}</li></ul><p class="problem" role="alert"></p><p class="actions"><button type="button" class="button" data-go>Move to ${city(to.iata)}</button><button type="button" class="button" data-stay>Stay in ${city(home.iata)}</button></p>`;
    $('[data-stay]').onclick = () => { box.value = ''; plan(null); box.focus(); };
    $('[data-go]').onclick = () => { const no = set((_, copy) => moveHome(world, copy, to.iata, now()), `${placeName(to)} is your home base now.`); if (no) $('[data-move] .problem').textContent = no.kind === 'day' ? `It is already a different day in ${placeName(to)}. Try again in a few hours.` : 'Choose another airport.'; };
  };
  bindPicker(box, $('#new-home-list'), { find: (text) => searchAirports(near, text), nothing: `No other airport in ${world.region.countries[home.country]} matches.`, onType: () => plan(null), onPick: ({ value }) => { box.value = `${placeName(value)} (${value.iata})`; plan(value); } });

  const hubs = mineNow.hubs ?? [], free = save.stations.map((s) => s.iata).concat(home.iata).filter((x, i, all) => all.indexOf(x) === i && !hubs.includes(x)), change = (list) => set((mine) => { mine.hubs = list; });
  $('[data-hubs]').innerHTML = `${hubs.length ? `<ol class="set-hubs">${hubs.map((x, i) => `<li><b>${city(x)}</b><span class="dim">${x}</span><span class="actions">${i ? `<button type="button" class="button" data-up="${x}" aria-label="Move ${city(x)} up">Move Up</button>` : ''}<button type="button" class="button" data-drop="${x}" aria-label="Remove ${city(x)}">Remove</button></span></li>`).join('')}</ol>` : ''}${free.length && hubs.length < own.hubsMost ? `<p class="field"><label for="hub">Add a Hub</label><select id="hub"><option value="">Choose a Station</option>${free.map((x) => `<option value="${x}">${city(x)} (${x})</option>`).join('')}</select></p>` : ''}`;
  $('[data-hubs]').onchange = (e) => { if (e.target.value) change([...hubs, e.target.value]); };
  $('[data-hubs]').onclick = (e) => { const d = e.target.closest('button')?.dataset; if (d?.drop) change(hubs.filter((x) => x !== d.drop)); else if (d?.up) { const i = hubs.indexOf(d.up), list = [...hubs]; [list[i - 1], list[i]] = [list[i], list[i - 1]]; change(list); } };

  // Fleet numbers, with the number the next aircraft would get.
  const way = mineNow.numbers ?? { id: own.numbers[0].id }, next = (numbers) => nextNumber(world, save, { id: save.nextAircraftId, type: save.fleet.length ? typeOf(world, save.fleet.at(-1)) : world.founding.firstTypes[0] }, now(), numbers), says = (numbers) => { const number = next(numbers); return numbers.id === own.numbers[0].id ? 'New aircraft get no number.' : number ? `The next one would be ${esc(number)}.` : `Too long. A fleet number has up to ${fmt.whole(world.fleetWork.numberMax)} characters.`; };
  $('[data-numbers]').innerHTML = `<p class="field"><label for="numbers">How to Number Them</label><select id="numbers">${own.numbers.map((x) => `<option value="${x.id}" ${x.id === way.id ? 'selected' : ''}>${x.name}</option>`).join('')}</select></p>${way.id === 'own' ? `<form class="set-own" novalidate><p class="field"><label for="start">Starts With</label><input id="start" maxlength="${world.fleetWork.numberMax}" value="${esc(way.start ?? '')}"></p><button class="button" type="submit">Save</button></form>` : ''}<p class="hint" data-next>${says(way)}</p>`;
  $('#numbers').onchange = (e) => set((mine) => { mine.numbers = { id: e.target.value, ...(e.target.value === 'own' ? { start: '' } : {}) }; });
  if (way.id === 'own') { $('#start').oninput = (e) => { $('[data-next]').innerHTML = says({ id: 'own', start: e.target.value }); }; $('.set-own').onsubmit = (e) => { e.preventDefault(); const numbers = { id: 'own', start: $('#start').value }; if (next(numbers)) set((mine) => { mine.numbers = numbers; }, 'New aircraft will be numbered this way.'); }; }
  $('[data-backup]').onclick = async () => { const text = backupOf((await ctx.sisters.all()).map((x) => x.save)), link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); link.download = `${game.backupName}-${a.iata}-${new Date(now()).toISOString().split('T')[0]}.json`; link.click(); URL.revokeObjectURL(link.href); };
  $('[data-restore]').onchange = async (e) => { try { await replaceSave(openBackup(world, await e.target.files[0].text())); notice('Backup brought back.'); } catch (error) { notice(`${wrongBackup(world, error)} Nothing was changed.`); e.target.value = ''; } };
  const end = $('[data-end]'), ask = (sure) => {
    end.innerHTML = sure ? `<p class="lead">${[a, ...save.sisters.others].map((x) => esc(x.name)).join(' and ')} will be removed from ${online ? 'your account' : 'this browser'} for good. Only a backup can bring it back.</p><p class="actions"><button type="button" class="button is-bad" data-yes>${save.sisters.others.length ? 'Remove All My Airlines' : 'Remove My Airline'}</button><button type="button" class="button" data-no>Keep My Airline</button></p>`
      : `<p class="lead">Removes ${esc(a.name)} so you can start a new airline.</p><p class="actions"><button type="button" class="button is-bad" data-ask>Start Again</button></p>`;
    if (sure) end.querySelector('[data-no]').focus();
  };
  end.onclick = (e) => { if (e.target.closest('[data-ask]')) ask(true); else if (e.target.closest('[data-yes]')) replaceSave(null); else if (e.target.closest('[data-no]')) ask(false); };
  ask(false);
  return online?.card($('[data-account]'), save);
}

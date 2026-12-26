// The airline's name and codes, light or dark, backups and credits.
import { esc, icon, pageHead, placeName } from '../dom.js';
import { unpack } from '../pack.js';
import { checkFounding, checkTaken, isUsableSave } from '../../sim/airline.js';

export function show(root, ctx) {
  const { world, save, fmt, keep, notice, replaceSave, now, home, redraw, theme, setTheme } = ctx, a = save.airline, rules = world.founding, game = world.settings.game;
  const credit = (c) => `<tr><th scope="row">${esc(c.what)}</th><td><a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.who)}</a></td><td>${esc(c.licence)}</td></tr>`;
  root.innerHTML = `<div class="page">${pageHead('Settings', `${esc(a.name)} started on ${fmt.date(save.foundedAt, home.zone)} in ${esc(placeName(home))}.`)}
  <div class="pair"><form class="card side-card" data-airline novalidate><h2>Your Airline</h2><div class="form-grid"><p class="field"><label for="name">Name</label><input id="name" maxlength="${rules.name.max}" value="${esc(a.name)}"></p><p class="field"><label for="iata">Flight Code</label><input id="iata" class="code-input" maxlength="${rules.iataLength}" value="${esc(a.iata)}"></p><p class="field"><label for="icao">Radio Code</label><input id="icao" class="code-input" maxlength="${rules.icaoLength}" value="${esc(a.icao)}"></p></div><p class="problem" role="alert"></p><p class="actions"><button class="button" type="submit">Save Changes</button></p></form>
  <section class="card side-card"><h2>Backup</h2><p class="lead">Your airline is kept in this browser only. Clearing browser data removes it, so download a backup now and then.</p><p class="actions"><button type="button" class="button" data-backup>${icon('download')}Download Backup</button><label class="button">${icon('upload')}Bring Back a Backup<input type="file" accept="application/json,.json" class="only-read" data-restore></label></p></section>
  <section class="card side-card"><h2>Light or Dark</h2><p class="actions"><span class="segment" role="group" aria-label="Light or dark"><button type="button" data-theme-is="light">${icon('sun')}Light</button><button type="button" data-theme-is="dark">${icon('moon')}Dark</button></span></p></section>
  <section class="card side-card"><h2>Start Again</h2><div data-end></div></section></div>
  <section class="card side-card"><h2>Credits and Sources</h2><table class="credits"><tbody>${world.credits.map(credit).join('')}${Object.values(world.photos).map((p) => credit({ what: p.alt, who: `Photo by ${p.by}`, licence: `${p.licence}, ${p.changes}`, url: p.page })).join('')}</tbody></table><p class="hint">Aircraft photos show the type, in the colours of the airline that flies it. This game is not connected with any airline or manufacturer.</p></section></div>`;
  const $ = (s) => root.querySelector(s), marks = () => root.querySelectorAll('[data-theme-is]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeIs === theme())));
  root.querySelectorAll('[data-theme-is]').forEach((b) => { b.onclick = () => { setTheme(b.dataset.themeIs); marks(); }; }); marks();
  $('[data-airline]').onsubmit = (e) => {
    e.preventDefault(); const next = { ...a, name: $('#name').value, iata: $('#iata').value.toUpperCase(), icao: $('#icao').value.toUpperCase() };
    const [first] = Object.entries({ ...checkFounding(next, rules, world.airports), ...checkTaken(world, next, a) });
    if (first) { $('.problem').textContent = `${root.querySelector(`label[for="${first[0]}"]`).textContent}: ${first[1]}`; $(`#${first[0]}`).focus(); return; }
    Object.assign(a, next, { name: next.name.trim() }); keep(); redraw(); notice('Changes saved.');
  };
  $('[data-backup]').onclick = () => { const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([JSON.stringify(save, null, 2)], { type: 'application/json' })); link.download = `${game.backupName}-${a.iata}-${new Date(now()).toISOString().split('T')[0]}.json`; link.click(); URL.revokeObjectURL(link.href); };
  $('[data-restore]').onchange = async (e) => { try { const s = unpack(await e.target.files[0].text()); if (!isUsableSave(s, game.saveVersion, world)) throw new Error(); replaceSave(s); notice('Backup brought back.'); } catch { notice(`That file is not a ${game.name} backup. Nothing was changed.`); e.target.value = ''; } };
  const end = $('[data-end]'), ask = (sure) => {
    end.innerHTML = sure ? `<p class="lead">${esc(a.name)} will be removed from this browser for good. Only a backup can bring it back.</p><p class="actions"><button type="button" class="button is-bad" data-yes>Remove My Airline</button><button type="button" class="button" data-no>Keep My Airline</button></p>`
      : `<p class="lead">Removes ${esc(a.name)} so you can start a new airline.</p><p class="actions"><button type="button" class="button is-bad" data-ask>Start Again</button></p>`;
    if (sure) end.querySelector('[data-no]').focus();
  };
  end.onclick = (e) => { if (e.target.closest('[data-ask]')) ask(true); else if (e.target.closest('[data-yes]')) replaceSave(null); else if (e.target.closest('[data-no]')) ask(false); };
  ask(false);
}

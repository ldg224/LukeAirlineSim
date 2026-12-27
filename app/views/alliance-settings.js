// What the alliance costs, its name and colour if the player started it, and leaving.
import { esc, icon } from '../dom.js';
import { allyParts } from '../ally.js';
import { smallPicture } from '../pictures.js';
import { leave, rename, setLogo, setOpen } from '../../sim/systems/alliance.js';

export const styles = ['partners.tokens', 'partners', 'ally'];
const NOT_USED = 'That picture could not be used. Try a PNG or JPG.';

export function show(root, ctx) {
  const { world, fmt } = ctx, { dues } = world.allianceRules, part = allyParts(ctx); let sure = false;
  const said = (a) => `${a.own ? 'Started' : 'Joined'} ${ctx.save.alliance.since === part.today() ? 'today' : `${part.days(part.today() - ctx.save.alliance.since)} ago`}`;
  const picture = (a) => `<div class="ally-picture">${a.logo ? `<img class="ally-logo" src="${esc(a.logo)}" alt="The alliance's logo">` : ''}<label class="button">${icon('upload')}${a.logo ? 'Change Logo' : 'Add Logo'}<input type="file" accept="image/*" class="only-read" data-file></label>${a.logo ? '<button type="button" class="button" data-no-logo>Remove Logo</button>' : ''}</div>`;
  // Only the logo and the heading are drawn again, so words typed into the form but not saved stay there.
  function keepLogo(logo) {
    const { problem } = ctx.act('alliance', (mine) => setLogo(world, mine, logo)) ?? {}; if (problem) { ctx.notice(NOT_USED); return; }
    const a = part.mine(); root.querySelector('.ally-picture').outerHTML = picture(a); root.querySelector('.ally-head').outerHTML = part.banner(a, said(a)); root.querySelector('[data-file]').focus({ preventScroll: true }); ctx.notice(logo ? 'Logo saved.' : 'Logo removed.');
  }
  function draw() {
    const a = part.mine(); if (!a) { root.innerHTML = part.none('Alliance Settings'); return; }
    const row = (name, value, note = '') => `<li><span><b>${name}</b>${note ? `<small>${note}</small>` : ''}</span><span class="pa-money"><b>${fmt.money(value)}</b></span></li>`, planes = ctx.save.fleet.length, end = a.own ? 'Close Alliance' : 'Leave Alliance';
    root.innerHTML = `<div class="page pa-page">${part.banner(a, said(a))}
      ${a.own ? `<section class="card"><header class="card-head"><h2>Name and Look</h2></header>${part.form(a)}<div class="ally-actions"><button type="button" class="button is-main" data-save>Save Changes</button></div></section>
      <section class="card"><header class="card-head"><div><h2>Logo</h2><p>Shown on your Alliance pages. A square picture with a clear background looks best.</p></div></header>${picture(a)}</section>
      <section class="card"><header class="card-head"><div><h2>New Members</h2><p>Airlines that fly from your airports may ask to join. You say yes or no in Alliance Members.</p></div></header><label class="ally-open"><input type="checkbox" data-open ${ctx.save.alliance.open ? 'checked' : ''}><span>Let Airlines Ask to Join</span></label></section>` : ''}
      <section class="card"><header class="card-head"><div><h2>Weekly Dues</h2><p>Paid every seven days from the day you ${a.own ? 'started it' : 'joined'}.</p></div></header><ul class="pa-list ally-routes">${row('Running the Alliance', dues.base)}${row('Members', a.members.length * dues.perMember, `${fmt.money(dues.perMember)} for each of the others`)}${row('Your Aircraft', planes * dues.perAircraft, `${fmt.money(dues.perAircraft)} for each of ${fmt.whole(planes)}`)}</ul></section>
      <section class="card"><header class="card-head"><div><h2>${end}</h2><p>${a.own ? 'The alliance ends for everyone in it.' : 'You can ask to join again later, and would pay the joining fee again.'} Members stop selling your flights straight away, and you lose their lounges.</p></div></header><div class="ally-actions"><button type="button" class="button ${sure ? 'is-bad' : ''}" data-leave>${sure ? `Yes, ${end}` : end}</button></div></section></div>`;
  }
  function onClick(e) {
    if (e.target.closest('[data-save]')) { const { problem } = ctx.act('alliance', (mine) => rename(world, mine, part.read(root))) ?? {}; ctx.notice(problem ? part.WRONG[problem.kind] : 'Alliance saved.'); if (!problem) draw(); return; }
    if (e.target.closest('[data-no-logo]')) { keepLogo(null); return; }
    if (!e.target.closest('[data-leave]')) { if (sure) { sure = false; root.querySelector('[data-leave]').textContent = part.mine().own ? 'Close Alliance' : 'Leave Alliance'; root.querySelector('[data-leave]').classList.remove('is-bad'); } return; }
    if (!sure) { sure = true; draw(); root.querySelector('[data-leave]').focus(); return; }
    const { name } = part.mine(); sure = false; ctx.act('alliance', (mine, save, out) => { leave(world, save, mine, out); }); ctx.notice(`You have left ${esc(name)}.`); draw();
  }
  async function onChange(e) {
    if (e.target.matches('[data-file]')) { const { logoPx: px, logoMost: most, logoQuality: quality } = world.airlineRules, [file] = e.target.files; e.target.value = ''; const logo = file && await smallPicture(file, { px, most, quality }); if (logo && root.querySelector('.ally-picture')) keepLogo(logo); else if (file && !logo) ctx.notice(NOT_USED); return; }
    if (!e.target.matches('[data-open]')) return; const on = e.target.checked; ctx.act('alliance', (mine) => { setOpen(mine, on); }); ctx.notice(on ? 'Airlines can ask to join.' : 'Airlines can\'t ask to join now.');
  }
  root.addEventListener('click', onClick); root.addEventListener('change', onChange); ctx.relayout = draw; draw();
  return () => { root.removeEventListener('click', onClick); root.removeEventListener('change', onChange); };
}

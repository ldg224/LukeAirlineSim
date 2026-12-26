// What the alliance costs, its name and colour if the player started it, and leaving.
import { esc } from '../dom.js';
import { allyParts } from '../ally.js';
import { leave, rename, setOpen } from '../../sim/systems/alliance.js';

export const styles = ['partners.tokens', 'partners', 'ally'];

export function show(root, ctx) {
  const { world, fmt } = ctx, { dues } = world.allianceRules, part = allyParts(ctx); let sure = false;
  function draw() {
    const a = part.mine(); if (!a) { root.innerHTML = part.none('Alliance Settings'); return; }
    const row = (name, value, note = '') => `<li><span><b>${name}</b>${note ? `<small>${note}</small>` : ''}</span><span class="pa-money"><b>${fmt.money(value)}</b></span></li>`, planes = ctx.save.fleet.length, n = part.today() - ctx.save.alliance.since, end = a.own ? 'Close Alliance' : 'Leave Alliance';
    root.innerHTML = `<div class="page pa-page">${part.banner(a, n ? `${a.own ? 'Started' : 'Joined'} ${part.days(n)} ago` : `${a.own ? 'Started' : 'Joined'} today`)}
      ${a.own ? `<section class="card"><header class="card-head"><h2>Name and Look</h2></header>${part.form(a)}<div class="al-actions"><button type="button" class="button is-main" data-save>Save Changes</button></div></section>
      <section class="card"><header class="card-head"><div><h2>New Members</h2><p>Airlines that fly from your airports may ask to join. You say yes or no in Alliance Members.</p></div></header><label class="al-open"><input type="checkbox" data-open ${ctx.save.alliance.open ? 'checked' : ''}><span>Let Airlines Ask to Join</span></label></section>` : ''}
      <section class="card"><header class="card-head"><div><h2>Weekly Dues</h2><p>Paid every seven days from the day you ${a.own ? 'started it' : 'joined'}.</p></div></header><ul class="pa-list al-routes">${row('Running the Alliance', dues.base)}${row('Members', a.members.length * dues.perMember, `${fmt.money(dues.perMember)} for each of the others`)}${row('Your Aircraft', planes * dues.perAircraft, `${fmt.money(dues.perAircraft)} for each of ${fmt.whole(planes)}`)}</ul></section>
      <section class="card"><header class="card-head"><div><h2>${end}</h2><p>${a.own ? 'The alliance ends for everyone in it.' : 'You can ask to join again later, and would pay the joining fee again.'} Members stop selling your flights straight away, and you lose their lounges.</p></div></header><div class="al-actions"><button type="button" class="button ${sure ? 'is-bad' : ''}" data-leave>${sure ? `Yes, ${end}` : end}</button></div></section></div>`;
  }
  function onClick(e) {
    if (e.target.closest('[data-save]')) { const { problem } = ctx.act('alliance', (mine) => rename(world, mine, part.read(root))) ?? {}; ctx.notice(problem ? part.WRONG[problem.kind] : 'Alliance saved.'); if (!problem) draw(); return; }
    if (!e.target.closest('[data-leave]')) { if (sure) { sure = false; root.querySelector('[data-leave]').textContent = part.mine().own ? 'Close Alliance' : 'Leave Alliance'; root.querySelector('[data-leave]').classList.remove('is-bad'); } return; }
    if (!sure) { sure = true; draw(); root.querySelector('[data-leave]').focus(); return; }
    const { name } = part.mine(); sure = false; ctx.act('alliance', (mine, save, out) => { leave(world, save, mine, out); }); ctx.notice(`You have left ${esc(name)}.`); draw();
  }
  function onChange(e) { if (!e.target.matches('[data-open]')) return; const on = e.target.checked; ctx.act('alliance', (mine) => { setOpen(mine, on); }); ctx.notice(on ? 'Airlines can ask to join.' : 'Airlines can\'t ask to join now.'); }
  root.addEventListener('click', onClick); root.addEventListener('change', onChange); ctx.relayout = draw; draw();
  return () => { root.removeEventListener('click', onClick); root.removeEventListener('change', onChange); };
}

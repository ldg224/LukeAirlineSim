// What the alliance costs, its name and look if the player leads it, and leaving.
import { esc } from '../dom.js';
import { allyParts } from '../ally.js';
import { airlineOf } from '../../sim/airlines.js';
import { lookProblem, nextLeader } from '../../sim/alliances.js';
import { DAY } from '../../sim/clock.js';

export const styles = ['partners.tokens', 'partners', 'ally'];

export function show(root, ctx) {
  const { world, fmt } = ctx, { dues } = world.allianceRules, part = allyParts(ctx); let sure = false, ending = '', words = {};
  const said = (a) => { const days = Math.floor((ctx.now() - a.since) / DAY); return `${a.made === a.since ? 'Started' : 'Joined'} ${days ? `${part.days(days)} ago` : 'today'}`; };
  // Pictures and the colour are saved as they are chosen. Words typed into the form but not saved stay there.
  async function keep(said, ...given) { if (await part.send(root, said, ...given)) draw(); }
  function draw() {
    const a = part.mine(); if (!a) { root.innerHTML = part.none('Alliance Settings'); return; }
    const row = (name, value, note = '') => `<li><span><b>${name}</b>${note ? `<small>${note}</small>` : ''}</span><span class="pa-money"><b>${fmt.money(value)}</b></span></li>`, planes = ctx.save.fleet.length, next = a.own && nextLeader(part.book(), a.id, part.me), end = a.own && !next ? 'Close Alliance' : 'Leave Alliance'; ending = end;
    root.innerHTML = `<div class="page pa-page">${part.banner(a, said(a))}
      ${a.own ? `<section class="card"><header class="card-head"><div><h2>Branding</h2><p>Every player sees it. Changes are saved straight away.</p></div></header>${part.branding(a, part.artOf(a))}</section>
      <section class="card"><header class="card-head"><h2>Name and Words</h2></header>${part.form({ ...a, ...words })}<div class="ally-actions"><button type="button" class="button is-main" data-save>Save Changes</button></div></section>
      <section class="card"><header class="card-head"><div><h2>New Members</h2><p>Other players can ask to join. You say yes or no in Alliance Members.</p></div></header><label class="ally-open"><input type="checkbox" data-open ${a.open ? 'checked' : ''}><span>Let Airlines Ask to Join</span></label></section>` : ''}
      <section class="card"><header class="card-head"><div><h2>Weekly Dues</h2><p>Paid every seven days from the day you joined.</p></div></header><ul class="pa-list ally-routes">${row('Running the Alliance', dues.base)}${row('Members', a.members.length * dues.perMember, `${fmt.money(dues.perMember)} for each of the others`)}${row('Your Aircraft', planes * dues.perAircraft, `${fmt.money(dues.perAircraft)} for each of ${fmt.whole(planes)}`)}</ul></section>
      <section class="card"><header class="card-head"><div><h2>${end}</h2><p>${a.own ? (next ? `${esc(airlineOf(world, next)?.name ?? 'Another Member')} has been in longest and will lead it.` : 'You are the only member, so the alliance ends.') : 'You would pay the joining fee again to come back.'}${a.members.length ? ' From midnight members stop selling your flights, and you no longer share lounges.' : ''}</p></div></header><div class="ally-actions"><button type="button" class="button ${sure ? 'is-bad' : ''}" data-leave>${sure ? `Yes, ${end}` : end}</button></div></section></div>`;
  }
  async function onClick(e) {
    if (e.target.closest('[data-save]')) { const look = { ...part.read(root), colour: part.mine()?.colour }, wrong = lookProblem(world, look, part.book().groups, part.mine()?.id); if (wrong) { ctx.notice(part.WRONG[wrong]); return; } if (await part.send(root, 'Alliance saved.', 'rename', look)) { words = {}; draw(); } return; }
    const { noPicture } = e.target.closest('button')?.dataset ?? {}; if (noPicture) { keep(noPicture === 'banner' ? 'Banner removed.' : 'Logo removed.', 'setArt', { [noPicture]: '' }); return; }
    if (!e.target.closest('[data-leave]')) { if (sure) { sure = false; root.querySelector('[data-leave]').textContent = ending; root.querySelector('[data-leave]').classList.remove('is-bad'); } return; }
    if (!sure) { sure = true; draw(); root.querySelector('[data-leave]').focus(); return; }
    sure = false; await part.send(root, `You have left ${part.mine()?.name}.`, 'leave'); draw();
  }
  async function onChange(e) {
    if (e.target.dataset.picture) { const art = await part.pictureFrom(e.target, part.mine()?.colour); if (art && root.isConnected) keep(art.banner ? 'Banner saved.' : 'Logo saved.', 'setArt', art); return; }
    if (e.target.name === 'ally-colour') { const a = part.mine(); if (a) keep('Colour saved.', 'rename', { ...a, colour: e.target.value }); return; }
    if (!e.target.matches('[data-open]')) return; const on = e.target.checked; if (!await part.send(root, on ? 'Airlines can ask to join.' : 'Airlines can’t ask to join now.', 'setOpen', on)) draw();
  }
  const onInput = (e) => { if (e.target.closest('.pa-form')) words = part.read(root); };
  root.addEventListener('input', onInput); root.addEventListener('click', onClick); root.addEventListener('change', onChange); ctx.relayout = draw; draw(); part.hear(root, draw);
  return () => { root.removeEventListener('input', onInput); root.removeEventListener('click', onClick); root.removeEventListener('change', onChange); };
}

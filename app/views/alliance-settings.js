// What the alliance costs, its name and look if the player leads it, and leaving.
import { esc } from '../dom.js';
import { allyParts } from '../ally.js';
import { airlineOf } from '../../sim/airlines.js';
import { lookProblem, nextLeader } from '../../sim/alliances.js';
import { DAY } from '../../sim/clock.js';

export const styles = ['partners.tokens', 'partners', 'ally'];

export function show(root, ctx) {
  const { world, fmt } = ctx, { dues } = world.allianceRules, part = allyParts(ctx), { needs: ask } = world.allianceRules; let sure = false, ending = '', words = {}, typed = '';
  const said = (a) => { const days = Math.floor((ctx.now() - a.since) / DAY); return `${a.made === a.since ? 'Started' : 'Joined'} ${days ? `${part.days(days)} ago` : 'today'}`; };
  // Pictures and the colour are saved as they are chosen. Words typed into the form but not saved stay there.
  async function keep(said, ...given) { if (await part.send(root, said, ...given)) draw(); }
  // What is asked of members: the leader's own words, and what the game can check. Each is saved as it is changed.
  function asks({ needs = [] }) {
    const own = needs.filter((x) => x.own), numbers = new Map(needs.filter((x) => x.check).map((x) => [x.check, x.least]));
    return `<section class="card"><header class="card-head"><div><h2>Requirements</h2><p>What you ask of members. Everyone sees them before they join, and who meets them is in Alliance Members. Nobody is removed unless you do it.</p></div></header>
      <div class="ally-asking-for"><h3>In Your Own Words</h3>${own.length ? `<ul class="ally-asks">${own.map((x, i) => `<li><span>${esc(x.own)}</span><button type="button" class="button" data-drop-need="${i}" aria-label="Remove ${esc(x.own)}">Remove</button></li>`).join('')}</ul>` : ''}
        ${own.length < ask.own ? `<form class="ally-write" data-write novalidate><input id="ally-need" maxlength="${ask.length}" value="${esc(typed)}" autocomplete="off" placeholder="Such as Fly to Melbourne Every Day" aria-label="A Requirement in Your Own Words"><button class="button">Add</button></form>` : `<p class="hint">You can write ${fmt.whole(ask.own)} at most.</p>`}
        <h3>Checked by the Game</h3><ul class="ally-asks">${ask.checks.map((c) => { const on = numbers.has(c.id); return `<li><label class="tick"><input type="checkbox" data-check="${c.id}" ${on ? 'checked' : ''}>${c.name}</label>${on ? `<span class="ally-least">At Least<input type="number" inputmode="numeric" data-least="${c.id}" min="${c.least}" max="${c.most}" value="${numbers.get(c.id)}" aria-label="Least ${c.name}"></span>` : ''}</li>`; }).join('')}</ul><p class="hint">For the alliance livery, each member paints their own and ticks it as the alliance’s in Liveries.</p></div></section>`;
  }
  const setNeeds = (said, change) => keep(said, 'setNeeds', change(part.mine().needs ?? []));
  function draw() {
    const a = part.mine(); if (!a) { root.innerHTML = part.none('Alliance Settings'); return; }
    const row = (name, value, note = '') => `<li><span><b>${name}</b>${note ? `<small>${note}</small>` : ''}</span><span class="pa-money"><b>${fmt.money(value)}</b></span></li>`, planes = ctx.save.fleet.length, next = a.own && nextLeader(part.book(), a.id, part.me), end = a.own && !next ? 'Close Alliance' : 'Leave Alliance'; ending = end;
    root.innerHTML = `<div class="page pa-page">${part.banner(a, said(a))}
      ${a.own ? `<section class="card"><header class="card-head"><div><h2>Branding</h2><p>Every player sees it. Changes are saved straight away.</p></div></header>${part.branding(a, part.artOf(a))}</section>
      <section class="card"><header class="card-head"><h2>Name and Words</h2></header>${part.form({ ...a, ...words })}<div class="ally-actions"><button type="button" class="button is-main" data-save>Save Changes</button></div></section>
      <section class="card"><header class="card-head"><div><h2>New Members</h2><p>Other players can ask to join. You say yes or no in Alliance Members.</p></div></header><label class="ally-open"><input type="checkbox" data-open ${a.open ? 'checked' : ''}><span>Let Airlines Ask to Join</span></label></section>
      ${asks(a)}` : ''}
      <section class="card"><header class="card-head"><div><h2>Weekly Dues</h2><p>Paid every seven days from the day you joined.</p></div></header><ul class="pa-list ally-routes">${row('Running the Alliance', dues.base)}${row('Members', a.members.length * dues.perMember, `${fmt.money(dues.perMember)} for each of the others`)}${row('Your Aircraft', planes * dues.perAircraft, `${fmt.money(dues.perAircraft)} for each of ${fmt.whole(planes)}`)}</ul></section>
      <section class="card"><header class="card-head"><div><h2>${end}</h2><p>${a.own ? (next ? `${esc(airlineOf(world, next)?.name ?? 'Another Member')} has been in longest and will lead it.` : 'You are the only member, so the alliance ends.') : 'You would pay the joining fee again to come back.'}${a.members.length ? ' From midnight members stop selling your flights, and you no longer share lounges.' : ''}</p></div></header><div class="ally-actions"><button type="button" class="button ${sure ? 'is-bad' : ''}" data-leave>${sure ? `Yes, ${end}` : end}</button></div></section></div>`;
  }
  async function onClick(e) {
    if (e.target.closest('[data-save]')) { const look = { ...part.read(root), colour: part.mine()?.colour }, wrong = lookProblem(world, look, part.book().groups, part.mine()?.id); if (wrong) { ctx.notice(part.WRONG[wrong]); return; } if (await part.send(root, 'Alliance saved.', 'rename', look)) { words = {}; draw(); } return; }
    const { dropNeed } = e.target.closest('button')?.dataset ?? {}; if (dropNeed) { setNeeds('Requirement removed.', (all) => { const gone = all.filter((x) => x.own)[Number(dropNeed)]; return all.filter((x) => x !== gone); }); return; }
    const { noPicture } = e.target.closest('button')?.dataset ?? {}; if (noPicture) { keep(noPicture === 'banner' ? 'Banner removed.' : 'Logo removed.', 'setArt', { [noPicture]: '' }); return; }
    if (!e.target.closest('[data-leave]')) { if (sure) { sure = false; root.querySelector('[data-leave]').textContent = ending; root.querySelector('[data-leave]').classList.remove('is-bad'); } return; }
    if (!sure) { sure = true; draw(); root.querySelector('[data-leave]').focus(); return; }
    sure = false; await part.send(root, `You have left ${part.mine()?.name}.`, 'leave'); draw();
  }
  async function onChange(e) {
    if (e.target.dataset.picture) { const art = await part.pictureFrom(e.target, part.mine()?.colour); if (art && root.isConnected) keep(art.banner ? 'Banner saved.' : 'Logo saved.', 'setArt', art); return; }
    if (e.target.name === 'ally-colour') { const a = part.mine(); if (a) keep('Colour saved.', 'rename', { ...a, colour: e.target.value }); return; }
    const { check, least } = e.target.dataset, rule = ask.checks.find((c) => c.id === (check ?? least));
    if (check) { const on = e.target.checked; await setNeeds(on ? 'Requirement added.' : 'Requirement removed.', (all) => [...all.filter((x) => x.check !== check), ...(on ? [{ check, least: rule.usual }] : [])]); root.querySelector(on ? `[data-least="${check}"]` : `[data-check="${check}"]`)?.focus({ preventScroll: true }); return; }
    if (least) { const n = Number(e.target.value); if (!Number.isInteger(n) || n < rule.least || n > rule.most) { ctx.notice(`Choose a whole number from ${fmt.whole(rule.least)} to ${fmt.whole(rule.most)}.`); draw(); return; } setNeeds('Requirement saved.', (all) => all.map((x) => (x.check === least ? { check: least, least: n } : x))); return; }
    if (!e.target.matches('[data-open]')) return; const on = e.target.checked; if (!await part.send(root, on ? 'Airlines can ask to join.' : 'Airlines can’t ask to join now.', 'setOpen', on)) draw();
  }
  async function onSubmit(e) {
    if (!e.target.matches('[data-write]')) return; e.preventDefault(); const text = typed.trim(); if (!text) { ctx.notice('Write the requirement first.'); return; } if ((part.mine().needs ?? []).some((x) => x.own === text)) { ctx.notice('You ask for that already.'); return; }
    if (await part.send(root, 'Requirement added.', 'setNeeds', [...part.mine().needs ?? [], { own: text, met: [] }])) typed = ''; draw(); root.querySelector('#ally-need')?.focus({ preventScroll: true });
  }
  const onInput = (e) => { if (e.target.id === 'ally-need') typed = e.target.value; if (e.target.closest('.pa-form')) words = part.read(root); };
  root.addEventListener('submit', onSubmit); root.addEventListener('input', onInput); root.addEventListener('click', onClick); root.addEventListener('change', onChange); ctx.relayout = draw; draw(); part.hear(root, draw);
  return () => { root.removeEventListener('submit', onSubmit); root.removeEventListener('input', onInput); root.removeEventListener('click', onClick); root.removeEventListener('change', onChange); };
}

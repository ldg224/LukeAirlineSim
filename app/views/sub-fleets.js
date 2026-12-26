// Sub-Fleets: name a group, put aircraft in it, and see how each group is doing.
import { esc, icon, pageHead } from '../dom.js';
import { pictureOfPlane } from '../aircraft-picture.js';
import { craftOf } from '../../sim/fleet.js';
import { groupOf, addGroup, renameGroup, dropGroup, resultsOf } from '../../sim/systems/sub-fleets.js';

export const styles = ['plane.tokens', 'plane', 'aircraft-picture.tokens', 'aircraft-picture', 'sub-fleets.tokens', 'sub-fleets'];
export const needs = ['planes'];

export function show(root, ctx) {
  const { world, save, fmt } = ctx, longest = world.subFleets.nameMax, change = (make) => ctx.act('subFleets', make); let naming = null, asking = null;
  const plane = (a) => {
    const craft = craftOf(world, a);
    return `<li><a class="sf-plane" href="#aircraft/${a.id}">${pictureOfPlane(world, save, a, 'sf-pic')}<span class="sf-name"><b>${esc(a.registration)}</b><small>${esc(craft.name)}${craft.freight ? '' : `, ${fmt.whole(craft.seats)} seats`}</small></span></a></li>`;
  };
  const fact = (name, value, look = '') => `<div class="${look}"><dt>${name}</dt><dd>${value}</dd></div>`;
  const facts = (planes) => { const r = resultsOf(world, save, planes, ctx.now()); return `<dl class="sf-facts">${fact('Flight Profit', `<span class="${r.profit < 0 ? 'bad' : ''}">${fmt.money(r.profit)}</span>`, 'is-lead')}${fact('Seats Filled', r.full === null ? 'None Yet' : fmt.percent(r.full))}${fact('Flights', fmt.whole(r.flights))}${fact('Aircraft', fmt.whole(planes.length))}</dl>`; };
  function group(g) {
    const planes = save.fleet.filter((a) => g.aircraft.includes(a.id));
    const head = naming === g.id ? `<form class="sf-form" data-rename="${g.id}" novalidate><label class="only-read" for="sf-rename">New name</label><input id="sf-rename" maxlength="${longest}" value="${esc(g.name)}" autocomplete="off"><button type="submit" class="button">Save Name</button><button type="button" class="button" data-cancel>Cancel</button></form>`
      : asking === g.id ? `<p class="sf-ask"><span>Delete ${esc(g.name)}? Its aircraft stay in your fleet.</span><button type="button" class="button is-bad" data-drop="${g.id}">Delete Sub-Fleet</button><button type="button" class="button" data-cancel>Keep It</button></p>`
        : `<h2>${esc(g.name)}</h2><p class="icon-buttons"><button type="button" data-name="${g.id}" title="Rename" aria-label="Rename ${esc(g.name)}">${icon('pencil')}</button><button type="button" data-ask="${g.id}" title="Delete" aria-label="Delete ${esc(g.name)}">${icon('trash')}</button></p>`;
    return `<section class="card"><header class="card-head">${head}</header>${facts(planes)}${planes.length ? `<ul class="sf-list">${planes.map(plane).join('')}</ul>` : '<p class="empty"><b>No Aircraft Yet</b>Tick aircraft in Fleet Overview, then choose Put in a Sub-Fleet.</p>'}</section>`;
  }
  function draw(focus) {
    const { groups } = save.subFleets, rest = save.fleet.filter((a) => !groupOf(save, a.id));
    root.innerHTML = `<div class="page sf">${pageHead('Sub-Fleets', groups.length ? `Results are for the last ${fmt.whole(world.subFleets.resultDays)} days.` : 'Group your aircraft however you like: by region, by size or by the work they do.', `<form class="sf-form" data-new novalidate><label class="only-read" for="sf-new">New Sub-Fleet</label><input id="sf-new" maxlength="${longest}" placeholder="New Sub-Fleet" autocomplete="off"><button type="submit" class="button is-main">Create</button><p class="problem" role="alert"></p></form>`)}
      ${groups.length ? `<div class="sf-groups">${groups.map(group).join('')}</div>` : ''}
      ${rest.length || !save.fleet.length ? `<section class="card"><header class="card-head"><div><h2>${groups.length ? 'Not in a Sub-Fleet' : 'Your Aircraft'}</h2>${rest.length ? '<p>Tick aircraft in Fleet Overview to put them in one.</p>' : ''}</div></header>${rest.length ? `<ul class="sf-list">${rest.map(plane).join('')}</ul>` : '<p class="empty"><b>No Aircraft Yet</b>Lease one first, then group them here.</p>'}</section>` : ''}</div>`;
    if (focus) root.querySelector(focus)?.focus({ preventScroll: true });
  }
  const words = { name: 'Type a name first.', most: 'That is as many sub-fleets as you can have. Delete one first.' };
  const onSubmit = (e) => {
    e.preventDefault(); const form = e.target, box = form.querySelector('input'), id = Number(form.dataset.rename);
    const done = change((mine) => (id ? renameGroup(world, mine, id, box.value) : addGroup(world, mine, box.value)));
    if (done.problem) { if (!id) root.querySelector('.problem').textContent = words[done.problem.kind]; box.setAttribute('aria-invalid', 'true'); box.focus(); return; }
    naming = null; draw(id ? `[data-name="${id}"]` : '#sf-new');
  };
  const onClick = (e) => {
    const b = e.target.closest('button'); if (!b) return; const { name, ask, drop } = b.dataset;
    if (name) { naming = Number(name); asking = null; draw('#sf-rename'); root.querySelector('#sf-rename').select(); } else if (ask) { asking = Number(ask); naming = null; draw('[data-cancel]'); } else if (drop) { change((mine) => { dropGroup(mine, Number(drop)); }); asking = null; draw('#sf-new'); }
    else if ('cancel' in b.dataset) { const back = naming ? `[data-name="${naming}"]` : `[data-ask="${asking}"]`; naming = null; asking = null; draw(back); }
  };
  root.addEventListener('submit', onSubmit); root.addEventListener('click', onClick); draw();
  return () => { root.removeEventListener('submit', onSubmit); root.removeEventListener('click', onClick); };
}

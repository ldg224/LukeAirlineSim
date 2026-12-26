// Engine Storage: spare engine sets. They are put on an aircraft from its own page.
import { esc, icon, pageHead } from '../dom.js';
import { pictureOfType } from '../aircraft-picture.js';
import { familyOfType } from '../../sim/maintenance.js';
import { typeOf } from '../../sim/fleet.js';
import { sellEngines } from '../../sim/systems/maintenance.js';

export const styles = ['maintenance.tokens', 'maintenance', 'plane.tokens', 'plane', 'aircraft-picture.tokens', 'aircraft-picture'];
export const needs = ['planes'];

export function show(root, ctx) {
  const { world, fmt } = ctx, rules = world.maintenance.engines; let asking = null, problem = '';
  // The aircraft the engines go on: one the player has if there is one, or else any of that family.
  const goesOn = (family = null) => pictureOfType(world, [...ctx.save.fleet.map((a) => typeOf(world, a)), ...world.aircraftTypes.types.map((t) => t.id)].find((t) => !family || familyOfType(world, t) === family), family ? 'mt-engine' : '', { small: Boolean(family) });
  function draw() {
    const { save } = ctx, mine = save.maintenance;
    root.innerHTML = `<div class="page mt">${pageHead('Engine Storage', mine.engines.length ? 'A set here goes on any aircraft you own of the same family for nothing, from that aircraft’s own page.' : '')}${problem ? `<p class="problem-box" role="alert">${icon('circle-alert')}<span>${problem}</span></p>` : ''}
      <section class="card">${mine.engines.length ? `<ul class="mt-list is-engines">${mine.engines.map((e) => { const key = `${e.family}|${e.make}`; return `<li>${goesOn(e.family)}<div><b>${esc(e.make)}</b><small>For the ${esc(e.family)} family</small></div><div class="mt-side"><b>${fmt.whole(e.count)}</b><small>${e.count === 1 ? 'set' : 'sets'}</small></div><div class="mt-side">${asking === key ? `<button type="button" class="button is-bad" data-sell="${esc(key)}">Sell a Set for ${fmt.money(e.price * rules.sellShare)}</button><button type="button" class="button" data-keep>Keep It</button>` : `<button type="button" class="button" data-ask="${esc(key)}">Sell</button>`}</div></li>`; }).join('')}</ul>` : `<div class="ap-none">${goesOn()}<h2>No Engines in Storage</h2><p>When you change an aircraft’s engines, the old set is kept here and can go on any aircraft you own of the same family for nothing, from that aircraft’s own page.</p></div>`}</section></div>`;
  }
  const act = (change, said) => { const result = ctx.act('maintenance', change); asking = null; problem = result.problem ? (result.problem.kind === 'cash' ? `You are ${fmt.money(result.problem.short)} short.` : 'That couldn’t be done. Try again.') : ''; draw(); if (!result.problem) ctx.notice(said); };
  const click = (e) => { const b = e.target.closest('button'); if (!b) return; const { ask, sell } = b.dataset; if (ask) { asking = ask; draw(); root.querySelector('[data-keep]').focus(); } else if (b.dataset.keep !== undefined) { asking = null; draw(); } else if (sell) { const [family, make] = sell.split('|'); act((_, save, out) => sellEngines(world, save, out, family, make), 'Engines sold.'); } };
  root.addEventListener('click', click); draw(); return () => root.removeEventListener('click', click);
}

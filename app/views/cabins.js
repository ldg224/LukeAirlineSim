// The list of cabin designs, and the layouts to start from.
import { esc, photo } from '../dom.js';
import { planCabin, find } from '../../sim/cabin.js';

export const facts = (design, plan, fmt) => `<dl class="facts"><div><dt>Seats</dt><dd>${fmt.whole(plan.seats)}</dd></div><div><dt>Cabin crew</dt><dd>${fmt.whole(plan.crew)}</dd></div><div><dt>Cost to fit each aircraft</dt><dd>${fmt.money(plan.cost.total)}</dd></div></dl>`;

export function showCabins(root, ctx) {
  const { world, save, fmt, keep, go } = ctx;
  const aircraft = world.aircraft[0];
  const planOf = (d) => planCabin(d, find(world.aircraft, d.aircraft), world.cabin);
  const add = (from, name) => { const design = structuredClone({ ...from, id: save.nextCabinId++, name, aircraft: from.aircraft ?? aircraft.id }); save.cabins.push(design); keep(); return design; };
  let asking = null;
  const draw = () => {
    root.innerHTML = `<section class="banner">${photo(world.photos[aircraft.photo])}<div class="banner-text"><h1>Cabin designs</h1><p>${esc(aircraft.name)}. Range ${fmt.km(aircraft.rangeKm)}, up to ${fmt.whole(aircraft.maxSeats)} seats. The photo shows the aircraft type, not your airline.</p></div></section>
    ${save.cabins.length ? `<section class="block-section"><h2>Your designs</h2><ul class="designs">${save.cabins.map((d) => `<li><a class="design-plan" href="#cabins/${d.id}" aria-label="Open ${esc(d.name)}">${ctx.cabinPlan(d)}</a><div class="design-text"><h3><a href="#cabins/${d.id}">${esc(d.name)}</a></h3><p>${esc(find(world.aircraft, d.aircraft).short)}${planOf(d).problems.length ? ' <span class="tag is-bad">Does not fit yet</span>' : ''}</p>${facts(d, planOf(d), fmt)}
      <p class="actions">${asking === d.id ? `<span>Delete this design?</span><button type="button" class="button is-bad" data-delete="${d.id}">Delete design</button><button type="button" class="button" data-cancel>Keep it</button>` : `<a class="button" href="#cabins/${d.id}">Edit design</a><button type="button" class="button" data-copy="${d.id}">Duplicate</button><button type="button" class="button" data-ask="${d.id}">Delete</button>`}</p></div></li>`).join('')}</ul></section>` : ''}
    <section class="block-section"><h2>Start a new design</h2><p class="lead">Choose the closest layout. Everything in it can be changed.</p><ul class="designs">${world.cabin.starts.map((s) => { const d = { ...s, aircraft: aircraft.id }; return `<li><div class="design-plan">${ctx.cabinPlan(d)}</div><div class="design-text"><h3>${esc(s.name)}</h3>${facts(d, planOf(d), fmt)}<p class="actions"><button type="button" class="button is-main" data-start="${s.id}">Start with this layout</button></p></div></li>`; }).join('')}</ul></section>`;
  };
  const on = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const { start, copy, ask, delete: remove } = b.dataset;
    if (start) { const { id: _, ...from } = find(world.cabin.starts, start); const d = add(from, from.name); go(`#cabins/${d.id}`); return; }
    const pick = (id) => save.cabins.find((d) => d.id === Number(id));
    if (copy) { const from = pick(copy); add(from, `${from.name} copy`.slice(0, world.founding.name.max)); }
    if (ask) asking = Number(ask); else asking = null;
    if (remove) { save.cabins = save.cabins.filter((d) => d.id !== Number(remove)); keep(); }
    draw(); if (ask) root.querySelector('[data-cancel]').focus();
  };
  root.addEventListener('click', on); draw();
  return () => root.removeEventListener('click', on);
}

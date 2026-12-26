// The list of cabin designs, and the layouts to start from.
import { esc, icon, photo, pageHead } from '../dom.js';
import { planCabin, find } from '../../sim/cabin.js';

export function showCabins(root, ctx) {
  const { world, save, fmt, keep, go } = ctx, aircraft = world.aircraft[0];
  const planOf = (d) => planCabin(d, find(world.aircraft, d.aircraft), world.cabin);
  const add = (from, name) => { const design = structuredClone({ ...from, id: save.nextCabinId++, name, aircraft: from.aircraft ?? aircraft.id }); save.cabins.push(design); keep(); return design; };
  let asking = null;
  const tile = (value, name) => `<div><dd>${value}</dd><dt>${name}</dt></div>`;
  const mix = (d, plan) => `<ul class="mix">${d.cabins.map((c, i) => `<li style="--c:var(--class-${esc(c.class)})">${esc(find(world.cabin.classes, c.class).name)} <b>${fmt.whole(plan.cabins[i].seats)}</b></li>`).join('')}</ul>`;
  const card = (d, plan, title, actions) => `<li class="card design">${ctx.cabinPlan(d)}<div class="design-text"><div class="design-title"><h3>${title}</h3>${plan.problems.length ? '<span class="pill is-bad">Doesn’t fit yet</span>' : ''}</div>${mix(d, plan)}
    <dl class="design-facts"><div><dt>Seats</dt><dd>${fmt.whole(plan.seats)}</dd></div><div><dt>Cabin crew</dt><dd>${fmt.whole(plan.crew)}</dd></div><div><dt>Cost to fit</dt><dd>${fmt.money(plan.cost.total)}</dd></div></dl><p class="actions">${actions}</p></div></li>`;
  const draw = () => {
    root.innerHTML = `<div class="page">${pageHead('Cabin designs', 'Decide what flying with you feels like. Designing is free: you pay when an aircraft is fitted.')}
    ${photo(world.photos[aircraft.photo], 'hero', `<div class="hero-text"><h2>${esc(aircraft.name)}</h2><p>The photo shows the aircraft type, not your airline’s colours</p></div>`)}
    <dl class="fact-tiles">${tile(fmt.whole(aircraft.maxSeats), 'Most seats allowed')}${tile(fmt.km(aircraft.rangeKm), 'Range')}${tile(`${fmt.whole(aircraft.cruiseKmh)} km/h`, 'Cruise speed')}${tile(`${fmt.one(aircraft.cabinLengthM)} m`, 'Cabin length')}${tile(`${fmt.one(aircraft.cabinWidthM)} m`, 'Cabin width')}</dl>
    ${save.cabins.length ? `<h2 class="section-title">Your designs</h2><ul class="designs">${save.cabins.map((d) => card(d, planOf(d), `<a href="#cabins/${d.id}">${esc(d.name)}</a>`, asking === d.id
      ? `<span>Delete this design?</span><button type="button" class="button is-bad" data-delete="${d.id}">Delete design</button><button type="button" class="button" data-cancel>Keep it</button>`
      : `<a class="button is-main" href="#cabins/${d.id}">${icon('pencil')}Edit</a><button type="button" class="button" data-copy="${d.id}">${icon('copy')}Duplicate</button><button type="button" class="button" data-ask="${d.id}">${icon('trash')}Delete</button>`)).join('')}</ul>` : ''}
    <h2 class="section-title">Start a new design</h2><ul class="designs">${world.cabin.starts.map((s) => { const d = { ...s, aircraft: aircraft.id }; return card(d, planOf(d), esc(s.name), `<button type="button" class="button is-main" data-start="${s.id}">${icon('add')}Start with this layout</button>`); }).join('')}</ul></div>`;
  };
  const on = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const { start, copy, ask, delete: remove } = b.dataset;
    if (start) { const { id: _, ...from } = find(world.cabin.starts, start); go(`#cabins/${add(from, from.name).id}`); return; }
    if (copy) { const from = save.cabins.find((d) => d.id === Number(copy)); add(from, `${from.name} copy`.slice(0, world.founding.name.max)); }
    asking = ask ? Number(ask) : null;
    if (remove) { save.cabins = save.cabins.filter((d) => d.id !== Number(remove)); keep(); }
    if (copy || remove) { ctx.redraw(); return; }
    draw(); if (ask) root.querySelector('[data-cancel]').focus();
  };
  root.addEventListener('click', on); draw();
  return () => root.removeEventListener('click', on);
}

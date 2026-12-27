// The list of cabin designs, and the layouts to start from.
import { esc, icon, pill, pageHead } from '../dom.js';
import { showEditor } from './editor.js';
import { pictureOfType } from '../aircraft-picture.js';
import { typeFacts, typeOf as typeOfPlane } from '../../sim/fleet.js';
import { find, freeName } from '../../sim/cabin.js';
import { stillHere } from '../../sim/aircraft-market.js';

export const styles = ['cabins.tokens', 'cabins', 'plane.tokens', 'plane', 'aircraft-picture.tokens', 'aircraft-picture'];
export const needs = ['seat-explorer', 'planes'];
// The aircraft the player last picked to design for, kept while they look at other pages.
let lastAircraft = null;
// #cabins is the list, and #cabins/3 is design 3 in the editor.
export const show = (root, ctx, id) => { const design = ctx.save.cabins.find((c) => String(c.id) === id); return design ? showEditor(root, ctx, design) : showList(root, ctx); };

function showList(root, ctx) {
  const { world, save, fmt, keep, go, planOf } = ctx, typeOf = (plane) => typeOfPlane(world, plane);
  let aircraft = world.aircraft.find((a) => a.id === (lastAircraft ?? typeOf(save.fleet[0] ?? {}))) ?? world.aircraft[0];
  const add = (from) => { const design = structuredClone({ ...from, id: save.nextCabinId++, name: freeName(from.name, save.cabins.map((d) => d.name), world.founding.name.max), aircraft: from.aircraft }); save.cabins.push(design); keep(); return design; };
  let asking = null, words = '', every = false;
  const yours = (a) => { const n = save.fleet.filter((p) => typeOf(p) === a.id).length; return n ? `You Have ${fmt.whole(n)}` : 'None Yet'; };
  // Without a search: the types you fly most, then the first few, and always the one picked. A search or Show All looks through every type.
  // One that has left the game shows only to a player who still has it, or a cabin made for it.
  const here = stillHere(world, save), all = world.aircraft.filter((a) => here(a) || save.cabins.some((d) => d.aircraft === a.id)), owned = (a) => save.fleet.filter((p) => typeOf(p) === a.id).length, first = [...all].sort((a, b) => owned(b) - owned(a)).slice(0, world.cabin.typesShown);
  const shown = () => { const asked = words.trim().toLowerCase(); return asked || every ? all.filter((a) => a.name.toLowerCase().includes(asked)) : first.includes(aircraft) ? first : [aircraft, ...first.slice(0, -1)]; };
  const cards = () => (shown().map((a) => `<button type="button" class="cb-pickable" data-aircraft="${esc(a.id)}" aria-pressed="${a === aircraft}">${pictureOfType(world, a.id, 'cb-small')}<b>${esc(a.short)}</b><small>${yours(a)}</small></button>`).join('') || '<p class="dim">No aircraft has that name.</p>') + (words.trim() || every || all.length <= first.length ? '' : `<button type="button" class="button cb-every" data-every>Show All ${fmt.whole(all.length)} Types</button>`);
  const fact = (name, value, kind = '') => `<div class="${kind}"><dt>${name}</dt><dd>${value}</dd></div>`;
  const mix = (d, plan) => `<ul class="mix">${d.cabins.map((c, i) => `<li style="--c:var(--class-${esc(c.class)})">${esc(find(world.cabin.classes, c.class).name)} <b>${fmt.whole(plan.cabins[i].seats)}</b></li>`).join('')}</ul>`;
  const card = (d, plan, title, actions, small = '') => `<li class="card cb-design">${ctx.cabinPlan(d)}<div class="cb-text"><header><div><h3>${title}</h3>${small ? `<p>${small}</p>` : ''}</div>${plan.problems.length ? pill('Does Not Fit', 'is-bad') : ''}</header>${mix(d, plan)}
    <dl class="cb-facts">${fact('Seats', fmt.whole(plan.seats), 'is-lead')}${fact('Cabin Crew', fmt.whole(plan.crew))}${fact('Cost to Fit', fmt.money(plan.cost.total))}</dl><div class="cb-do">${actions}</div></div></li>`;
  // Layouts made for this aircraft, then the cabins the airlines around you fly.
  const starts = (theirs) => { const list = world.cabin.starts.filter((s) => s.aircraft === aircraft.id && Boolean(s.like) === theirs); return list.length ? `<section class="cb-group"><h2>${theirs ? 'What Other Airlines Fly' : `Layouts for the ${esc(aircraft.short)}`}</h2><ul class="cb-designs">${list.map((s) => card(s, planOf(s), esc(s.name), `<button type="button" class="button" data-start="${s.id}">Start with This Layout</button>`)).join('')}</ul></section>` : ''; };
  const tool = (key, id, mark, label) => `<button type="button" data-${key}="${id}" aria-label="${label}" title="${label}">${icon(mark)}</button>`;
  const own = (d) => card(d, planOf(d), `<a href="#cabins/${d.id}">${esc(d.name)}</a>`, asking === d.id
    ? `<span class="cb-ask">Delete this design?</span><button type="button" class="button is-bad" data-delete="${d.id}">Delete Design</button><button type="button" class="button" data-cancel>Keep It</button>`
    : `<a class="button" href="#cabins/${d.id}" aria-label="Edit ${esc(d.name)}">Edit</a><span class="icon-buttons">${tool('copy', d.id, 'copy', 'Duplicate')}${tool('ask', d.id, 'trash', 'Delete')}</span>`, esc(find(world.aircraft, d.aircraft).name));
  const draw = () => {
    root.innerHTML = `<div class="page">${pageHead('Cabin Configuration', 'Decide what flying with you feels like. Designing is free: you pay when an aircraft is fitted.')}
    ${save.cabins.length ? `<section class="cb-group"><h2>Your Designs</h2><ul class="cb-designs">${save.cabins.map(own).join('')}</ul></section>` : ''}
    <section class="card cb-new"><header class="card-head"><h2>Start a New Design</h2><div class="picker search">${icon('search')}<input type="search" data-find value="${esc(words)}" placeholder="Find an aircraft" aria-label="Find an aircraft" autocomplete="off"></div></header><div class="cb-types" role="group" aria-label="Aircraft to design for">${cards()}</div>
      <div class="cb-chosen">${pictureOfType(world, aircraft.id, 'cb-big', { small: false })}<div><h3>${esc(aircraft.name)}</h3><p>${yours(aircraft)}</p><dl class="cb-facts">${fact('Most Seats Allowed', fmt.whole(aircraft.maxSeats), 'is-lead')}${fact('Cabin Length', `${fmt.one(aircraft.cabinLengthM)} m`)}${fact('Cabin Width', `${fmt.one(aircraft.cabinWidthM)} m`)}${fact('Range', fmt.km(typeFacts(world, aircraft.id).rangeKm))}${fact('Cruise Speed', `${fmt.whole(typeFacts(world, aircraft.id).cruiseKmh)} km/h`)}</dl></div></div></section>
    ${starts(false)}${starts(true)}</div>`;
  };
  const on = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const { start, copy, ask, delete: remove, aircraft: chosen } = b.dataset;
    if (chosen) { aircraft = find(world.aircraft, chosen); lastAircraft = chosen; draw(); root.querySelector(`[data-aircraft="${chosen}"]`).focus({ preventScroll: true }); return; }
    if (b.dataset.every !== undefined) { const from = shown().length; every = true; root.querySelector('.cb-types').innerHTML = cards(); root.querySelectorAll('[data-aircraft]')[from]?.focus({ preventScroll: true }); return; }
    // One design for each press, even when it is pressed twice before the editor opens.
    if (start) { root.removeEventListener('click', on); const { id: _, like: __, ...from } = find(world.cabin.starts, start); go(`#cabins/${add(from).id}`); return; }
    // Where the keyboard goes next, because the button that was pressed is drawn again.
    let next = '[data-cancel]';
    if (copy) next = `[data-copy="${add(save.cabins.find((d) => d.id === Number(copy))).id}"]`;
    else if (remove) { save.cabins = save.cabins.filter((d) => d.id !== Number(remove)); keep(); next = '[data-copy], [data-start]'; }
    else if (!ask) next = `[data-ask="${asking}"]`;
    asking = ask ? Number(ask) : null;
    draw(); ctx.refreshMenu(); root.querySelector(next)?.focus();
  };
  const typed = (e) => { if (e.target.dataset.find !== undefined) { words = e.target.value; root.querySelector('.cb-types').innerHTML = cards(); } };
  root.addEventListener('click', on); root.addEventListener('input', typed); draw();
  return () => { root.removeEventListener('click', on); root.removeEventListener('input', typed); };
}

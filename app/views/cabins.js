// The list of cabin designs, and the layouts to start from.
import { esc, icon, photo, pill, pageHead } from '../dom.js';
import { showEditor } from './editor.js';
import { typeFacts, typeOf as typeOfPlane } from '../../sim/fleet.js';
import { find, freeName } from '../../sim/cabin.js';
import { stillHere } from '../../sim/aircraft-market.js';

export const styles = ['cabins.tokens', 'cabins'];
export const needs = ['seat-explorer'];
// The aircraft the player last picked to design for, kept while they look at other pages.
let lastAircraft = null;
// #cabins is the list, and #cabins/3 is design 3 in the editor.
export const show = (root, ctx, id) => { const design = ctx.save.cabins.find((c) => String(c.id) === id); return design ? showEditor(root, ctx, design) : showList(root, ctx); };

function showList(root, ctx) {
  const { world, save, fmt, keep, go, planOf } = ctx, typeOf = (plane) => typeOfPlane(world, plane), has = (a) => Boolean(world.photos[photoOf(a)]), photoOf = (a) => (world.photos[a.id] ? a.id : a.photo);
  let aircraft = world.aircraft.find((a) => a.id === (lastAircraft ?? typeOf(save.fleet[0] ?? {}))) ?? world.aircraft[0];
  const add = (from) => { const design = structuredClone({ ...from, id: save.nextCabinId++, name: freeName(from.name, save.cabins.map((d) => d.name), world.founding.name.max), aircraft: from.aircraft }); save.cabins.push(design); keep(); return design; };
  let asking = null, words = '';
  const yours = (a) => { const n = save.fleet.filter((p) => typeOf(p) === a.id).length; return n ? `You Have ${fmt.whole(n)}` : 'None Yet'; };
  // Without a search: the types you fly or have picked, and the ones with a photo. A search looks through every type.
  // One that has left the game shows only to a player who still has it, or a cabin made for it.
  const shown = () => { const asked = words.trim().toLowerCase(), here = stillHere(world, save); return world.aircraft.filter((a) => here(a) || save.cabins.some((d) => d.aircraft === a.id)).filter((a) => (asked ? a.name.toLowerCase().includes(asked) : has(a) || a === aircraft || save.fleet.some((p) => typeOf(p) === a.id))); };
  const cards = () => shown().map((a) => { const shot = world.photos[photoOf(a)]; return `<button type="button" class="craft ${shot ? '' : 'is-text'}" data-aircraft="${esc(a.id)}" aria-pressed="${a === aircraft}">${shot ? `<img src="${esc(shot.file)}" alt="" style="--focus:${esc(shot.focus ?? 'center')}">` : ''}<span class="craft-text"><b>${esc(a.short)}</b><small class="craft-state">${yours(a)}</small></span></button>`; }).join('') || '<p class="dim">No aircraft has that name.</p>';
  const row = (name, value) => `<tr><th scope="row">${name}</th><td>${value}</td></tr>`;
  const mix = (d, plan) => `<ul class="mix">${d.cabins.map((c, i) => `<li style="--c:var(--class-${esc(c.class)})">${esc(find(world.cabin.classes, c.class).name)} <b>${fmt.whole(plan.cabins[i].seats)}</b></li>`).join('')}</ul>`;
  const card = (d, plan, title, actions, saved = false) => `<li class="card design">${ctx.cabinPlan(d)}<div class="design-text"><div class="design-title"><h3>${title}</h3>${plan.problems.length ? pill('Does Not Fit', 'is-bad') : ''}</div>${saved ? `<p class="dim">${esc(find(world.aircraft, d.aircraft).name)}</p>` : ''}${mix(d, plan)}
    <dl class="design-facts"><div><dt>Seats</dt><dd>${fmt.whole(plan.seats)}</dd></div><div><dt>Cabin Crew</dt><dd>${fmt.whole(plan.crew)}</dd></div><div><dt>Cost to Fit</dt><dd>${fmt.money(plan.cost.total)}</dd></div></dl><p class="actions">${actions}</p></div></li>`;
  // Layouts made for this aircraft, then the cabins the airlines around you fly.
  const starts = (theirs) => { const list = world.cabin.starts.filter((s) => s.aircraft === aircraft.id && Boolean(s.like) === theirs); return list.length ? `${theirs ? '<h3 class="cb-theirs">What Other Airlines Fly</h3>' : ''}<ul class="designs is-starts">${list.map((s) => card(s, planOf(s), esc(s.name), `<button type="button" class="button" data-start="${s.id}">${icon('add')}Start with This Layout</button>`)).join('')}</ul>` : ''; };
  const draw = () => {
    root.innerHTML = `<div class="page">${pageHead('Cabin Configuration', 'Decide what flying with you feels like. Designing is free: you pay when an aircraft is fitted.')}
    ${save.cabins.length ? `<h2 class="section-title">Your Designs</h2><ul class="designs">${save.cabins.map((d) => card(d, planOf(d), esc(d.name), asking === d.id
      ? `<span>Delete this design?</span><button type="button" class="button is-bad" data-delete="${d.id}">Delete Design</button><button type="button" class="button" data-cancel>Keep It</button>`
      : `<a class="button" href="#cabins/${d.id}">${icon('pencil')}Edit</a><button type="button" class="button" data-copy="${d.id}">${icon('copy')}Duplicate</button><button type="button" class="button" data-ask="${d.id}">${icon('trash')}Delete</button>`, true)).join('')}</ul>` : ''}
    <h2 class="section-title">Start a New Design</h2><div class="picker search craft-find">${icon('search')}<input type="search" data-find value="${esc(words)}" placeholder="Find an aircraft" aria-label="Find an aircraft" autocomplete="off"></div><div class="crafts cabin-crafts" role="group" aria-label="Aircraft to design for">${cards()}</div>
    ${starts(false)}${starts(true)}
    <div class="${has(aircraft) ? 'split' : ''}">${has(aircraft) ? photo(world.photos[photoOf(aircraft)], 'lease-photo') : ''}<section class="card lease"><header><h2>${esc(aircraft.name)}</h2><p class="dim">${yours(aircraft)}</p></header>
      <table class="facts"><tbody>${row('Most Seats Allowed', fmt.whole(aircraft.maxSeats))}${row('Cabin Length', `${fmt.one(aircraft.cabinLengthM)} m`)}${row('Cabin Width', `${fmt.one(aircraft.cabinWidthM)} m`)}${row('Range', fmt.km(typeFacts(world, aircraft.id).rangeKm))}${row('Cruise Speed', `${fmt.whole(typeFacts(world, aircraft.id).cruiseKmh)} km/h`)}</tbody></table>${has(aircraft) ? '<p class="hint">The photo shows the aircraft type, not your airline’s colours.</p>' : ''}</section></div></div>`;
  };
  const on = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const { start, copy, ask, delete: remove, aircraft: chosen } = b.dataset;
    if (chosen) { aircraft = find(world.aircraft, chosen); lastAircraft = chosen; draw(); root.querySelector(`[data-aircraft="${chosen}"]`).focus({ preventScroll: true }); return; }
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
  const typed = (e) => { if (e.target.dataset.find !== undefined) { words = e.target.value; root.querySelector('.cabin-crafts').innerHTML = cards(); } };
  root.addEventListener('click', on); root.addEventListener('input', typed); draw();
  return () => { root.removeEventListener('click', on); root.removeEventListener('input', typed); };
}

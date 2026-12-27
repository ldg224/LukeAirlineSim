// Your cabin designs, one list for each aircraft you have, and the step that starts a new one.
import { esc, icon, pill, pageHead, placeName } from '../dom.js';
import { showEditor } from './editor.js';
import { pictureOfType } from '../aircraft-picture.js';
import { typeOf } from '../../sim/fleet.js';
import { find } from '../../sim/cabin.js';
import { sameCabin } from '../../sim/fitting.js';
import { usedOn } from '../../sim/aircraft-market.js';
import { addDesign, chooseFor, dropUntouched } from '../cabin-choice.js';

export const styles = ['cabins.tokens', 'cabins', 'plane.tokens', 'plane', 'aircraft-picture.tokens', 'aircraft-picture'];
export const needs = ['seat-explorer', 'planes'];
// #cabins is the list, #cabins/3 is design 3 in the builder, #cabins/new picks an aircraft and #cabins/new/a320neo a layout for it. #cabins/3/order-new/a320neo is design 3 for that order, and #cabins/3/used-market/<listing> for that aircraft.
export function show(root, ctx, id, type, what) {
  if (id === 'new') return showNew(root, ctx, type);
  const design = ctx.save.cabins.find((c) => String(c.id) === id); if (!design) return showList(root, ctx);
  const leave = showEditor(root, ctx, design, tripOf(ctx, design, type, what));
  return () => { leave(); if (location.hash.split('/')[1] !== id) dropUntouched(ctx, design); };
}
// The order or the used aircraft a design is for, or null when there is none, or someone else has taken it.
function tripOf(ctx, design, page, what) {
  const { world, save, go } = ctx, short = find(world.aircraft, design.aircraft).short, trip = `${page}/${what}`, back = { href: `#${trip}`, use: () => { chooseFor(trip, design); go(`#${trip}`); } };
  if (page === 'order-new' && what === design.aircraft) return { ...back, words: 'Back to Your Order', about: `For the ${short} You Are Ordering`, paid: 'Nothing is paid until you order.' };
  const x = page === 'used-market' && usedOn(world, save, ctx.now()).find((u) => u.id === what); return x && x.type === design.aircraft ? { ...back, words: 'Back to This Aircraft', about: `For the Used ${short} in ${placeName(world.airports.find((a) => a.iata === x.at))}`, paid: 'Nothing is paid until you lease or buy it.' } : null;
}
// The types you fly, most first, then the ones on order. A freighter has no cabin to design.
function typesOf({ world, save }) {
  const types = new Map(), count = (type, key) => { const t = types.get(type) ?? { have: 0, coming: 0 }; t[key] += 1; types.set(type, t); };
  for (const plane of save.fleet) if (!plane.freighter) count(typeOf(world, plane), 'have'); for (const x of save.orders.waiting) count(x.type, 'coming');
  return [...types].map(([type, n]) => ({ ...n, type, facts: find(world.aircraft, type) })).sort((a, b) => b.have - a.have || b.coming - a.coming || a.facts.name.localeCompare(b.facts.name));
}
const howMany = (fmt, t) => [t.have && `You Have ${fmt.whole(t.have)}`, t.coming && `${fmt.whole(t.coming)} on Order`].filter(Boolean).join(', ');
// Seats in each class, once each however many parts the class is in.
const mixOf = ({ world, fmt }, d, plan) => `<ul class="mix">${world.cabin.classes.map((k) => [k, d.cabins.reduce((n, c, i) => n + (c.class === k.id ? plan.cabins[i].seats : 0), 0)]).filter(([, seats]) => seats).map(([k, seats]) => `<li style="--c:var(--class-${esc(k.id)})">${esc(k.name)} <b>${fmt.whole(seats)}</b></li>`).join('')}</ul>`;

function showList(root, ctx) {
  const { world, save, fmt, keep, planOf } = ctx, mine = typesOf(ctx); let asking = null;
  const fitted = (d) => { const on = save.fleet.filter((p) => p.cabin && typeOf(world, p) === d.aircraft && sameCabin(p.cabin, d)).length, coming = save.orders.waiting.filter((x) => x.type === d.aircraft && x.cabin && sameCabin(x.cabin, d)).length; return [on && `On ${fmt.count(on, 'Aircraft', 'Aircraft')}`, coming && `${fmt.whole(coming)} on Order`].filter(Boolean).join(', ') || 'Not Fitted'; };
  const row = (d) => { const plan = planOf(d), name = esc(d.name); return `<li class="cb-row"><div class="cb-row-name"><b>${name}</b>${plan.problems.length ? pill('Does Not Fit', 'is-bad') : ''}</div>${mixOf(ctx, d, plan)}<span class="cb-fitted">${fitted(d)}</span>${asking === d.id
    ? `<div class="cb-ask"><b>Delete this design?</b><button type="button" class="button is-bad" data-delete="${d.id}">Delete Design</button><button type="button" class="button" data-cancel>Keep It</button></div>`
    : `<div class="cb-do"><a class="button" href="#cabins/${d.id}" aria-label="Edit ${name}">Edit</a><details class="cb-more"><summary class="button" aria-label="More for ${name}">More</summary><div><button type="button" data-copy="${d.id}">Duplicate</button><button type="button" data-ask="${d.id}">Delete</button></div></details></div>`}</li>`; };
  const group = (type, more) => { const list = save.cabins.filter((d) => d.aircraft === type); return `<header>${pictureOfType(world, type, 'cb-small')}<h2>${esc(find(world.aircraft, type).name)}</h2>${more ? `<p>${more}</p>` : ''}</header><ul>${list.map(row).join('')}</ul>`; };
  function draw() {
    const groups = mine.filter((t) => save.cabins.some((d) => d.aircraft === t.type)), others = [...new Set(save.cabins.map((d) => d.aircraft))].filter((type) => !mine.some((t) => t.type === type)), wasOpen = root.querySelector('.cb-others')?.open;
    const start = mine.length ? `<a class="button is-main" data-new href="#cabins/new${mine.length > 1 ? '' : `/${mine[0].type}`}">New Design</a>` : '';
    root.innerHTML = `<div class="page cb">${pageHead('Cabin Configuration', 'Designing is free. You pay when an aircraft is fitted.', start)}
      ${groups.map((t) => `<section class="card cb-group">${group(t.type, howMany(fmt, t))}</section>`).join('')}
      ${!mine.length ? '<section class="card cb-empty"><p>You have no aircraft yet. To design a cabin before you get one, choose the aircraft in Order New or Used Market.</p><a class="button is-main" href="#used-market">Find an Aircraft</a></section>' : groups.length ? '' : '<section class="card cb-empty"><p>No designs yet. Your aircraft fly with the cabins they came with.</p></section>'}
      ${others.length ? `<details class="card cb-others" ${wasOpen ? 'open' : ''}><summary><b>For Aircraft You Don’t Have</b><small>${fmt.count(save.cabins.filter((d) => others.includes(d.aircraft)).length, 'Design', 'Designs')}</small></summary>${others.map((type) => `<div class="cb-group">${group(type)}</div>`).join('')}</details>` : ''}</div>`;
  }
  // One small menu is open at a time, and a press anywhere else or Escape shuts it.
  const shut = (but) => { for (const x of root.querySelectorAll('.cb-more[open]')) if (x !== but) x.open = false; };
  const pressed = (e) => shut(e.target.closest?.('.cb-more')), keyed = (e) => { const open = root.querySelector('.cb-more[open]'); if (e.key === 'Escape' && open) { shut(); open.querySelector('summary').focus(); } };
  const on = (e) => {
    const b = e.target.closest('button'); if (!b) return; const { copy, ask, delete: remove } = b.dataset;
    // Where the keyboard goes next, because the button that was pressed is drawn again.
    let next = '[data-cancel]';
    if (copy) next = `[href="#cabins/${addDesign(ctx, save.cabins.find((d) => d.id === Number(copy))).id}"]`;
    else if (remove) { save.cabins = save.cabins.filter((d) => d.id !== Number(remove)); keep(); next = '.cb-do a, [data-new]'; }
    else if (!ask) next = `[href="#cabins/${asking}"]`;
    asking = ask ? Number(ask) : null; draw(); ctx.refreshMenu(); root.querySelector(next)?.focus();
  };
  root.addEventListener('click', on); document.addEventListener('click', pressed); document.addEventListener('keydown', keyed); draw();
  return () => { root.removeEventListener('click', on); document.removeEventListener('click', pressed); document.removeEventListener('keydown', keyed); };
}

// A new design: the aircraft it is for, then the layout to start from. One for a type that isn't yours starts from Order New or Used Market.
function showNew(root, ctx, type) {
  const { world, save, fmt, go, planOf } = ctx, mine = typesOf(ctx), aircraft = world.aircraft.find((a) => a.id === type && mine.some((t) => t.type === type)), back = (href, words) => `<a class="cb-back" href="${href}">${icon('arrow-left')}${words}</a>`;
  if (!aircraft) {
    const pick = (t) => `<li><a class="card cb-pickable" data-type href="#cabins/new/${t.type}">${pictureOfType(world, t.type, 'cb-small')}<b>${esc(t.facts.name)}</b><small>${howMany(fmt, t)}</small></a></li>`;
    root.innerHTML = `<div class="page cb">${back('#cabins', 'Cabin Configuration')}${pageHead('Which Aircraft Is It For?')}${mine.length ? `<ul class="cb-types">${mine.map(pick).join('')}</ul>` : '<section class="card cb-empty"><p>You have no aircraft yet.</p><a class="button is-main" href="#used-market">Find an Aircraft</a></section>'}</div>`; return undefined;
  }
  const card = (s) => { const plan = planOf(s); return `<li class="card cb-design">${ctx.cabinPlan(s)}<div class="cb-text"><h3>${esc(s.name)}</h3>${mixOf(ctx, s, plan)}<footer><p><b>${fmt.count(plan.seats, 'Seat', 'Seats')}</b><small>${fmt.money(plan.cost.total)} to fit</small></p><button type="button" class="button" data-start="${s.id}" aria-label="Start with ${esc(s.name)}">Start with This</button></footer></div></li>`; };
  root.innerHTML = `<div class="page cb">${mine.length > 1 && mine.some((t) => t.type === aircraft.id) ? back('#cabins/new', 'Another Aircraft') : back('#cabins', 'Cabin Configuration')}${pageHead(`New ${esc(aircraft.short)} Design`, 'Pick a layout to start from. You can change all of it.')}<ul class="cb-designs">${world.cabin.starts.filter((s) => s.aircraft === aircraft.id && !s.like).map(card).join('')}</ul></div>`;
  // One design for each press, even when it is pressed twice before the builder opens.
  const on = (e) => { const id = e.target.closest('[data-start]')?.dataset.start; if (!id) return; root.removeEventListener('click', on); const { id: _, ...from } = find(world.cabin.starts, id); go(`#cabins/${addDesign(ctx, from).id}`); };
  root.addEventListener('click', on); return () => root.removeEventListener('click', on);
}

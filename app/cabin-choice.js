// The cabin step when an aircraft is ordered or taken over: what there is to choose from, and the way into the builder and back. A trip is the page the builder goes back to, such as "order-new/<type>" or "used-market/<listing>".
import { esc } from './dom.js';
import { freeName, joined } from '../sim/cabin.js';
import { airlineOf } from '../sim/airlines.js';
import { sameCabin } from '../sim/fitting.js';

// Designs added on the way into the builder, as they were, and the cabin chosen there for each trip.
const fresh = new Map(), picked = new Map();
const layoutsOf = ({ world }, type) => world.cabin.starts.filter((s) => s.aircraft === type);

// What a layout is called. One that an airline had made for itself goes by that airline's name.
export const layoutName = (world, d) => (d.like ? `${airlineOf(world, d.like).name} Layout` : d.name);
// A copy of a layout or design, added to the player's own.
export function addDesign({ world, save, keep }, from, name = from.name) {
  const { id: _, like: __, ...cabin } = structuredClone(from), design = { ...cabin, id: save.nextCabinId++, name: freeName(name.slice(0, world.founding.name.max).trim(), [...save.cabins, ...(name === from.name ? [] : layoutsOf({ world }, from.aircraft))].map((d) => d.name), world.founding.name.max) };
  save.cabins.push(design); keep(); return design;
}

// Your own designs for a type, then the ready layouts, each as [key, design]. One that doesn't fit is left out, and so is a layout that belongs to another airline.
export const cabinsFor = (ctx, type) => { const fits = ([, d]) => !ctx.planOf(d).problems.length; return { mine: ctx.save.cabins.filter((d) => d.aircraft === type).map((d) => [`mine-${d.id}`, d]).filter(fits), ready: layoutsOf(ctx, type).filter((s) => !s.like).map((s) => [s.id, s]).filter(fits) }; };
// What was chosen in the builder for a trip, once.
export function pickedFor(trip) { const key = picked.get(trip); picked.delete(trip); return key; }
export const chooseFor = (trip, design) => { fresh.delete(design.id); picked.set(trip, `mine-${design.id}`); };

// The seats in a cabin, in words, and in each class when there is more than one.
export const seatsIn = ({ world, fmt, planOf }, d) => { const plan = planOf(d), mix = world.cabin.classes.map((k) => [k.name, d.cabins.reduce((n, c, i) => n + (c.class === k.id ? plan.cabins[i].seats : 0), 0)]).filter(([, n]) => n); return mix.length === 1 ? `${fmt.whole(plan.seats)} ${esc(mix[0][0])} seats` : `${fmt.whole(plan.seats)} seats: ${mix.map(([name, n]) => `${fmt.whole(n)} ${esc(name)}`).join(', ')}`; };
// Back from the builder, the page opens at the cabin that was chosen. The page itself takes the keyboard first, so this waits for it.
export const showChosen = (root) => queueMicrotask(() => root.querySelector('[name="cabin"]:checked')?.focus());
// The choices, under a heading for each kind when there is more than one, and the two ways into the builder. row(key, design) draws one, and before is what comes first.
export const cabinStep = ({ mine, ready }, row, before = '') => { const part = (name, list) => (list.length ? `${mine.length || before ? `<h3>${name}</h3>` : ''}<div class="am-choices">${list.map(([key, d]) => row(key, d)).join('')}</div>` : ''); return `${before ? `<div class="am-choices">${before}</div>` : ''}${part('Your Designs', mine)}${part('Ready Layouts', ready)}<div class="am-do"><button type="button" class="button" data-design="own">Design Your Own</button><button type="button" class="button" data-design="change">Change This One</button></div>`; };

// Opens the builder for a trip. A design of the player's own is opened itself, and a ready layout as a copy. Design Your Own starts from the plainest layout there is.
export function openBuilder(ctx, trip, type, key, chosen) {
  if (key === 'change' && ctx.save.cabins.includes(chosen)) { ctx.go(`#cabins/${chosen.id}/${trip}`); return; }
  const plainest = () => layoutsOf(ctx, type).filter((s) => !s.like).reduce((best, s) => (joined(s).cabins.length < joined(best).cabins.length ? s : best)), from = key === 'change' ? chosen : plainest();
  const design = addDesign(ctx, from, key === 'change' ? `My ${layoutName(ctx.world, from)}` : `My ${ctx.world.aircraft.find((a) => a.id === type).short} Cabin`); fresh.set(design.id, structuredClone(design)); ctx.go(`#cabins/${design.id}/${trip}`);
}
// Leaving the builder: a copy nobody changed or chose is not a design, so it goes.
export function dropUntouched({ save, keep }, design) {
  const was = fresh.get(design.id); fresh.delete(design.id); if (!was || was.name !== design.name || !sameCabin(was, design)) return;
  save.cabins = save.cabins.filter((d) => d !== design); keep();
}

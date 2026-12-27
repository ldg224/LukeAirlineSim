// Which aircraft flies it, as photo cards. get() gives { picked, list: [{ plane, share, hours, rangeKm, base, seats, why }] }: share is how much of its week is used, and why says why it can't, or ''. onChange(plane.id).
import { esc, placeName } from '../dom.js';
import { airportOf } from '../../sim/demand.js';
import { craftOf } from '../../sim/fleet.js';
import { pictureOfPlane } from '../aircraft-picture.js';

export function makeAircraftPicker(box, ctx, { get, onChange }) {
  const { world, fmt } = ctx;
  function card({ plane, share, hours, rangeKm, base, seats, why }, picked) {
    const craft = craftOf(world, plane), facts = [['Seats', fmt.whole(seats)], ['Range', fmt.km(rangeKm)], ['Based', esc(placeName(airportOf(world, base)))]];
    return `<button type="button" class="fp-craft ${why ? 'is-out' : ''}" data-craft="${plane.id}" aria-pressed="${plane.id === picked}" ${why ? 'aria-disabled="true"' : ''}>${pictureOfPlane(world, ctx.save, plane)}<span class="fp-craft-text"><b>${esc(plane.registration)}</b><small>${esc(craft.name)}</small><span class="fp-facts">${facts.map(([name, value]) => `<span><small>${name}</small>${value}</span>`).join('')}</span><span class="fp-used"><i style="--v:${Math.min(1, share)}"></i></span><small>${hours ? `${fmt.percent(share)} of its week used, ${fmt.whole(Math.round(hours))} h` : 'Empty week'}</small>${why ? `<span class="fp-why">${esc(why)}</span>` : ''}</span></button>`;
  }
  box.innerHTML = '<div class="fp-crafts" role="group" aria-label="Aircraft"></div>';
  const list = box.firstElementChild; let drawn = '';
  function draw() {
    const { picked, list: all } = get(), html = all.length ? all.map((x) => card(x, picked)).join('') : '<p class="empty"><b>No Aircraft Yet</b>Get one under Fleet, then plan its flights here.</p>';
    if (html === drawn) return; const had = list.contains(document.activeElement) ? document.activeElement.dataset.craft : null; list.innerHTML = drawn = html; if (had) list.querySelector(`[data-craft="${had}"]`)?.focus({ preventScroll: true });
  }
  const click = (e) => { const b = e.target.closest('[data-craft]'); if (!b || b.getAttribute('aria-disabled')) return; const found = get().list.find((x) => String(x.plane.id) === b.dataset.craft); if (found) onChange(found.plane.id); };
  box.addEventListener('click', click); draw();
  return { draw, stop() { box.removeEventListener('click', click); box.innerHTML = ''; } };
}

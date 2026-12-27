// Spare minutes on top of a flight or a turnaround, from none to the most. get() gives { label, base, extra, most } in minutes, and what is shown is base and extra together. onChange(extra).
import { icon } from '../dom.js';
import { MINUTE } from '../../sim/clock.js';

export const within = (extra, most) => Math.min(most, Math.max(0, extra));

export function makeExtraTime(box, { world, fmt }, { get, onChange }) {
  const step = world.flying.stepMinutes, lasts = (m) => fmt.lasts(m * MINUTE);
  box.innerHTML = `<div class="fp-extra" role="group"><p class="fp-label"></p><p class="fp-step"><button type="button" class="button" data-by="${-step}" aria-label="${step} minutes less">${icon('minus')}</button><output></output><button type="button" class="button" data-by="${step}" aria-label="${step} minutes more">${icon('add')}</button></p><p class="fp-range"></p></div>`;
  const $ = (s) => box.querySelector(s), [less, more] = box.querySelectorAll('[data-by]');
  function draw() {
    const { label, base, extra, most } = get(); $('.fp-label').textContent = label; $('.fp-extra').setAttribute('aria-label', label); $('output').textContent = lasts(base + extra);
    $('.fp-range').textContent = `${lasts(base)} at least, ${lasts(base + most)} at most`; less.disabled = extra <= 0; more.disabled = extra >= most;
  }
  const click = (e) => { const b = e.target.closest('[data-by]'); if (!b || b.disabled) return; const { extra, most } = get(); onChange(within(extra + Number(b.dataset.by), most)); };
  box.addEventListener('click', click); draw();
  return { draw, stop() { box.removeEventListener('click', click); box.innerHTML = ''; } };
}

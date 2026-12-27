// The departure time of one flight: the time large, a rail across the whole day, and buttons for a step or an hour. When it lands is said beside it at once.
// get() gives { minutes, landsText, label }, minutes from midnight. onChange(minutes) is told of every move, and whoever holds the state calls draw().
import { esc } from '../dom.js';
import { MINUTE, minutesOf } from '../../sim/clock.js';
import { allDay, busyTimes, share } from '../week.js';

const hour = minutesOf('01:00');
// Round the clock: an hour before midnight's first step is the end of the day.
export const movedBy = (minutes, by) => (((minutes + by) % allDay) + allDay) % allDay;

export function makeTimePicker(box, { world, fmt }, { get, onChange }) {
  const step = world.flying.stepMinutes, clock = (m) => fmt.time(m * MINUTE, 'UTC'), button = (by, text, says) => `<button type="button" class="button" data-by="${by}" aria-label="${says}">${text}</button>`;
  box.innerHTML = `<div class="fp-time" role="group"><p class="fp-label"></p><p class="fp-clock"><output></output><span></span></p>
    <div class="fp-rail">${busyTimes(world).map((p) => `<i style="left:${share(p.at)}%;width:${share(p.minutes)}%"></i>`).join('')}<input type="range" min="0" max="${allDay - step}" step="${step}"></div>
    <p class="fp-key"><i></i>Busiest Times</p>
    <div class="fp-steps">${button(-hour, '-1 h', 'An hour earlier')}${button(-step, `-${step} min`, `${step} minutes earlier`)}${button(step, `+${step} min`, `${step} minutes later`)}${button(hour, '+1 h', 'An hour later')}</div></div>`;
  const $ = (s) => box.querySelector(s), rail = $('input');
  function draw() {
    const { minutes, landsText, label } = get(); $('.fp-label').textContent = label; $('.fp-time').setAttribute('aria-label', label); $('output').textContent = clock(minutes); $('.fp-clock span').innerHTML = esc(landsText);
    rail.value = minutes; rail.setAttribute('aria-label', label); rail.setAttribute('aria-valuetext', `${clock(minutes)}. ${landsText}`);
  }
  const input = () => onChange(Number(rail.value)), click = (e) => { const by = e.target.closest('[data-by]')?.dataset.by; if (by !== undefined) onChange(movedBy(get().minutes, Number(by))); };
  rail.addEventListener('input', input); box.addEventListener('click', click); draw();
  return { draw, stop() { box.removeEventListener('click', click); box.innerHTML = ''; } };
}

// The days a flight flies. get() gives { days, blocked }: the days ticked, and why a day can't be, such as { Tue: 'The aircraft is flying then.' }. onChange(days) gives them back in the week's order.
import { esc, icon } from '../dom.js';
import { DAY, WEEK } from '../../sim/clock.js';
import { refMonday } from '../../sim/timetable.js';

// One day ticked or unticked. A day that is blocked can be taken off, and can't be put on.
export const toggled = (days, day, blocked = {}) => WEEK.filter((d) => (d === day ? !days.includes(d) && !blocked[d] : days.includes(d)));
export const everyDay = (days, blocked = {}) => WEEK.filter((d) => days.includes(d) || !blocked[d]);

export function makeDayTicks(box, { fmt, now }, { get, onChange }) {
  const full = (d) => fmt.weekday((refMonday(now()) + WEEK.indexOf(d)) * DAY, 'UTC');
  box.innerHTML = `<div class="fp-days"><p class="fp-label">Flies On</p><button type="button" class="as-link" data-every>Every Day</button><div class="days" role="group" aria-label="Flies on">${WEEK.map((d) => `<button type="button" data-day="${d}">${d}</button>`).join('')}</div><p class="fp-why" role="status"></p></div>`;
  // The last blocked day pressed, so its reason is said first.
  let asked = null;
  function draw() {
    const { days, blocked = {} } = get();
    for (const b of box.querySelectorAll('[data-day]')) { const d = b.dataset.day, why = blocked[d]; b.setAttribute('aria-pressed', String(days.includes(d))); b.setAttribute('aria-label', why ? `${full(d)}. ${why}` : full(d)); b.classList.toggle('is-blocked', Boolean(why)); b.innerHTML = why ? `${d}${icon('x')}` : d; }
    const shut = WEEK.filter((d) => blocked[d]), say = blocked[asked] ? asked : shut.find((d) => days.includes(d)) ?? shut[0];
    box.querySelector('.fp-why').innerHTML = say ? `${esc(full(say))}: ${esc(blocked[say])}` : ''; box.querySelector('[data-every]').hidden = everyDay(days, blocked).length === days.length;
  }
  const click = (e) => {
    const b = e.target.closest('button'); if (!b) return; const { days, blocked = {} } = get();
    if (b.dataset.every !== undefined) { onChange(everyDay(days, blocked)); return; }
    asked = b.dataset.day; if (blocked[asked] && !days.includes(asked)) draw(); else onChange(toggled(days, asked, blocked));
  };
  box.addEventListener('click', click); draw();
  return { draw, stop() { box.removeEventListener('click', click); box.innerHTML = ''; } };
}

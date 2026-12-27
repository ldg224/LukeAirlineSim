// One aircraft's week: days across, hours down. Its other flights are grey and the new one is teal, moving as its time is changed, and red where it runs into another.
// get() gives { flights: [{ row, start, minutes, from, to, mine }] }, row 0 being Monday and start in minutes from midnight, as layOutWeek in app/week.js gives them.
import { esc } from '../dom.js';
import { MINUTE, WEEK } from '../../sim/clock.js';
import { allDay, share } from '../week.js';

// One piece for each day a flight is in the air on: a flight past midnight goes on in the next column, and Sunday's in Monday's.
export function blocksOf(flights) {
  return flights.flatMap((f, i) => {
    const pieces = []; let day = f.row + Math.floor(f.start / allDay), at = f.start % allDay, left = f.minutes;
    while (left > 0) { const minutes = Math.min(left, allDay - at); pieces.push({ ...f, key: `${f.mine ? 'mine' : 'other'}-${i}-${pieces.length}`, day: day % WEEK.length, at, minutes, first: !pieces.length }); left -= minutes; day += 1; at = 0; }
    return pieces;
  });
}
export const clashes = (block, blocks) => Boolean(block.mine) && blocks.some((x) => !x.mine && x.day === block.day && x.at < block.at + block.minutes && block.at < x.at + x.minutes);

export function makeWeekCalendar(box, { world, fmt }, { get }) {
  const { axisHours } = world.settings.ui, clock = (m) => fmt.time(m * MINUTE, 'UTC'), column = share(allDay) / WEEK.length;
  const hours = Array.from({ length: Math.ceil(allDay / (axisHours * 60)) }, (_, i) => i * axisHours * 60);
  box.innerHTML = `<div class="fp-cal" role="img"><div class="fp-cal-days">${WEEK.map((d) => `<b>${d}</b>`).join('')}</div><div class="fp-cal-hours">${hours.map((m) => `<span style="top:${share(m)}%">${clock(m)}</span>`).join('')}</div><div class="fp-cal-grid">${hours.map((m) => `<i style="top:${share(m)}%"></i>`).join('')}</div></div><p class="fp-why" role="status"></p>`;
  const grid = box.querySelector('.fp-cal-grid'), drawn = new Map();
  function draw() {
    const blocks = blocksOf(get().flights), seen = new Set(blocks.map((b) => b.key)); let hit = false;
    // Each piece keeps its own block, so it slides to its new time.
    for (const b of blocks) {
      let el = drawn.get(b.key); if (!el) { el = document.createElement('span'); drawn.set(b.key, el); grid.append(el); }
      const bad = clashes(b, blocks); hit ||= bad; el.className = `fp-block ${b.mine ? 'is-mine' : ''} ${bad ? 'is-clash' : ''}`;
      el.style.cssText = `left:${b.day * column}%;width:${column}%;top:${share(b.at)}%;height:${share(b.minutes)}%`; el.title = `${b.from} to ${b.to}, ${WEEK[b.day]} ${clock(b.at)}`; el.innerHTML = b.first ? `<b>${esc(b.to)}</b>` : '';
    }
    for (const [key, el] of drawn) if (!seen.has(key)) { el.remove(); drawn.delete(key); }
    const mine = blocks.filter((b) => b.mine).length, others = blocks.length - mine;
    box.querySelector('.fp-cal').setAttribute('aria-label', `The aircraft's week: ${fmt.count(others, 'other flight', 'other flights')}${mine ? `, and this flight on ${[...new Set(blocks.filter((b) => b.mine && b.first).map((b) => WEEK[b.day]))].join(', ')}` : ''}.`);
    box.querySelector('.fp-why').textContent = hit ? 'This flight runs into another one. Change its time or its days.' : '';
  }
  draw();
  return { draw, stop() { box.innerHTML = ''; drawn.clear(); } };
}

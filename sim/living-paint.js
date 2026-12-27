// What each aircraft of an airline that runs itself is painted in. An old one flies with the new name as a sticker on the paint it came in, then in white with a painted tail, then in the full design. A brand new one comes in the full design.
// Only for looks, and nothing is kept: it follows from when the airline began, when each aircraft came and what the airline is like. It paints one aircraft at a time, the one it has had longest first, so an aircraft never goes back a step.
import { DAY } from './clock.js';
import { startOfDay } from './market.js';
import { aboutAirline } from './living-skies.js';

const isNew = (world, save, { built, readyAt }) => { const { readyFrom, readyWithin } = world.living.start; return built >= startOfDay(world, save, readyAt) - (readyFrom + readyWithin + 1) * DAY; };
// The step of every aircraft an airline has, on any day: registration > { step, was }. step is 'sticker', 'tail' or 'full'. was is whose paint is under a sticker: an airline's id, or null for plain white.
export function paintsOf(world, save, id, day = save.living.day) {
  const { paint } = world.living, { premium, cheap } = aboutAirline(world, id), { since, planes } = save.living.airlines[id], pace = 1 + (paint.paceVaries * (premium - cheap)) / 100, steps = new Map(planes.map((p) => [p.registration, { step: isNew(world, save, p) ? 'full' : 'sticker', was: p.livery ?? null }]));
  const old = planes.filter((p) => steps.get(p.registration).step !== 'full').sort((a, b) => a.readyAt - b.readyAt || (a.registration < b.registration ? -1 : 1));
  for (const step of ['tail', 'full']) { const { from, after, every } = paint[step]; let next = since + from / pace; for (const p of old) { const done = Math.max(next, p.readyAt + after / pace); if (done > day) break; steps.get(p.registration).step = step; next = done + every / pace; } }
  return steps;
}

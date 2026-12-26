// What the Stations and Slot Holdings pages, and the pages that start a week, share about airports on the ground.
import { esc, placeName } from './dom.js';
import { DAY } from '../sim/clock.js';
import { airportOf } from '../sim/demand.js';
import { refMonday } from '../sim/timetable.js';
import { slotsFor } from '../sim/slots.js';

export const dayName = (fmt, day, short) => (short ? fmt.dayName : fmt.weekday)((refMonday(0) + Number(day)) * DAY, 'UTC');
// The slots a planned week would get and what they cost, in one sentence. Empty when it needs none it doesn't have.
export function slotLine({ world, save, fmt, now }, week) {
  const { takes, cost } = slotsFor(world, save, week, now()); if (!takes.length) return ''; const places = [...new Set(takes.map((t) => t.at))].map((x) => esc(placeName(airportOf(world, x)))).join(' and ');
  return `It gets ${fmt.count(takes.length, 'slot', 'slots')} at ${places}, ${cost ? `for ${fmt.money(cost)} once` : 'free'}.`;
}

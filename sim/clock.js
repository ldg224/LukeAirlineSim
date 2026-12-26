// Local wall clocks around the world. Times are always passed in; nothing here reads a clock.
// A day is a whole number of calendar days since 1 January 1970, and minutes count from midnight, both on the clock of the place.
export const MINUTE = 60 * 1000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
export const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const fromSunday = [WEEK.at(-1), ...WEEK.slice(0, -1)];
const firstDay = new Date(0).getUTCDay(); // The weekday of day 0. Counting on from it is much quicker than asking for each date.
export const weekday = (day) => { const at = (firstDay + Math.floor(day)) % WEEK.length; return fromSunday[at < 0 ? at + WEEK.length : at]; };
export const mondayOf = (day) => day - WEEK.indexOf(weekday(day));

// How far a place's clock is ahead of UTC. Asking for it is slow, and it rarely changes, so a day that starts and ends the same is asked for once.
const readers = new Map(), kept = new Map();
function ask(ms, zone) {
  if (!readers.has(zone)) readers.set(zone, new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }));
  const p = Object.fromEntries(readers.get(zone).formatToParts(ms).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(ms / MINUTE) * MINUTE;
}
function keep(ms, zone) {
  if (!kept.has(zone)) kept.set(zone, new Map());
  const known = kept.get(zone); if (!known.has(ms)) known.set(ms, ask(ms, zone));
  return known.get(ms);
}
export function offsetAt(ms, zone) {
  const start = Math.floor(ms / DAY) * DAY, before = keep(start, zone);
  return before === keep(start + DAY, zone) ? before : keep(Math.floor(ms / (HOUR / 2)) * (HOUR / 2), zone);
}

export function localAt(ms, zone) {
  const local = ms + offsetAt(ms, zone), day = Math.floor(local / DAY);
  return { day, minutes: Math.floor((local - day * DAY) / MINUTE) };
}
// The moment a clock shows this time. When clocks go forward, a time that is skipped moves an hour later; when they go back, the first of the two is used.
export function momentOf(day, minutes, zone) {
  const local = day * DAY + minutes * MINUTE, before = offsetAt(local - DAY, zone), after = offsetAt(local + DAY, zone);
  const exact = [local - Math.max(before, after), local - Math.min(before, after)].find((ms) => ms + offsetAt(ms, zone) === local);
  return exact ?? local - before;
}
const read = new Map();
export const minutesOf = (text) => { if (!read.has(text)) { const [h, m] = text.split(':').map(Number); read.set(text, h * 60 + m); } return read.get(text); };
// Is a time of day inside a stretch such as 22:00 to 05:00, which may pass midnight?
export const isWithin = (minutes, { from, until }) => { const a = minutesOf(from), b = minutesOf(until); return a < b ? minutes >= a && minutes < b : minutes >= a || minutes < b; };

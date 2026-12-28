// What has happened to the airline: its messages, its milestones, and the region's news. All worked out from what the save already keeps.
import { DAY, WEEK, localAt, mondayOf } from './clock.js';
import { changesIn } from './airlines.js';
import { daysGone } from './days.js';
import { airportOf, isAbroad } from './demand.js';
import { periodsOf, profitAndLoss } from './finance.js';
import { distanceKm } from './geo.js';
import { isLiving } from './living.js';
import { openRoutes } from './open-routes.js';
import { wordsFor } from './systems.js';

const zoneOf = (world, save) => airportOf(world, save.airline.home).zone, dayStart = (ms) => Math.floor(ms / DAY) * DAY;

// ---- Messages
export const topicOf = (world, system) => world.story.topics.find((t) => t.from.includes(system)) ?? world.story.otherTopic;
// save.inbox is { off, read, flip }: off are the topics turned off. Every message up to number read has been read and later ones haven't, except the ones in flip, which are the other way round.
const isFresh = (save, id) => { const { read = 0, flip = [] } = save.inbox ?? {}; return (id > read) !== flip.includes(id); };
// Newest first: { id, at, topic, title, text, page, fresh }. The ones in topics that are turned off are left out.
export function messages(world, save, fmt) {
  const { off = [] } = save.inbox ?? {};
  return (save.notes ?? []).flatMap((note) => { const topic = topicOf(world, note.system), words = off.includes(topic.id) ? null : wordsFor(world, save, note, fmt); return words ? [{ id: note.id, at: note.at, topic: topic.id, ...words, fresh: isFresh(save, note.id) }] : []; }).sort((a, b) => b.at - a.at || b.id - a.id);
}
export const unread = (world, save) => { const { off = [] } = save.inbox ?? {}; return (save.notes ?? []).filter((n) => isFresh(save, n.id) && !off.includes(topicOf(world, n.system).id)).length; };
export const markAllRead = (save) => { save.inbox = { off: [], ...save.inbox, read: Math.max(save.inbox?.read ?? 0, ...(save.notes ?? []).map((n) => n.id)), flip: [] }; };
export function mark(save, id, isRead) { if (isFresh(save, id) !== isRead) return; const kept = new Set((save.notes ?? []).map((n) => n.id)), flip = save.inbox?.flip ?? []; save.inbox = { off: [], read: 0, ...save.inbox, flip: (flip.includes(id) ? flip.filter((x) => x !== id) : [...flip, id]).filter((x) => kept.has(x)) }; }
export const turn = (save, topic, on) => { const off = (save.inbox?.off ?? []).filter((x) => x !== topic); save.inbox = { read: 0, ...save.inbox, off: on ? off : [...off, topic] }; };

// ---- Milestones
// Every day with a landing: { at, flights, passengers, profit, abroad }, oldest first. Days are counted in UTC, as the save keeps them.
export function daysFlown(world, save) {
  const days = new Map(daysGone(world, save).map((d) => [d.at, d])), put = (at, route, flights, passengers, profit) => { const d = days.get(at) ?? { at, flights: 0, passengers: 0, profit: 0, abroad: false }; d.flights += flights; d.passengers += passengers; d.profit += profit; if (route && passengers && isAbroad(world, ...route.split('-').map((c) => airportOf(world, c)))) d.abroad = true; days.set(at, d); };
  for (const f of save.flights) if (f.landed) put(dayStart(f.landsAt), f.route, 1, f.sold, f.profit);
  return [...days.values()].sort((a, b) => a.at - b.at);
}
// { id, name, count, goal, have, at }: at is when it was reached, null while it hasn't been, and undefined when the save no longer says.
export function milestones(world, save) {
  const days = daysFlown(world, save), routes = [...save.routes].sort((a, b) => a.openedAt - b.openedAt), sum = (key) => days.reduce((n, d) => n + d[key], 0), landed = days.filter((d) => d.passengers), abroad = days.filter((d) => d.abroad);
  const when = (key, goal) => { let n = 0; return days.find((d) => (n += d[key]) >= goal)?.at; };
  // Whole weeks that made money after every bill, each airport flown to with the day its first route opened, and the longest route opened so far.
  const now = save.advancedTo ?? save.foundedAt, weeks = periodsOf(world, save, now, 1, Infinity).filter((p) => !p.running), made = weeks.length ? profitAndLoss(world, save, weeks).operating.findIndex((x) => x > 0) : -1, places = new Map(); for (const r of routes) for (const c of r.id.split('-')) if (c !== (save.airline.began ?? save.airline.home) && !places.has(c)) places.set(c, r.openedAt);
  const far = routes.map((r) => ({ at: r.openedAt, km: Math.round(distanceKm(...r.id.split('-').map((c) => airportOf(world, c)), world.astronomy)) })), { top } = save.inbox ?? {};
  const count = { week: [made < 0 ? 0 : 1, () => weeks[made].until * DAY], places: [places.size, (goal) => [...places.values()][goal - 1]], far: [Math.max(0, ...far.map((x) => x.km)), (goal) => far.find((x) => x.km >= goal).at], top: [top ? 1 : 0, () => top.at], aircraft: [save.nextAircraftId - 1, (goal) => save.fleet.find((a) => a.id === goal)?.leasedAt], routes: [routes.length, (goal) => routes[goal - 1].openedAt], landed: [landed.length, () => landed[0].at], abroad: [abroad.length, () => abroad[0].at], passengers: [sum('passengers'), (goal) => when('passengers', goal)], flights: [sum('flights'), (goal) => when('flights', goal)] };
  return world.story.milestones.map((m) => { const [have, date] = count[m.count]; return { ...m, have, at: have >= m.goal ? date(m.goal) : null }; });
}
// The first shared airport where the airline has more seats leaving than anyone else, from what flies there (busyness in boards.js), or null.
export const biggestAt = (busy) => { for (const [iata, { airlines }] of busy) { const list = [...airlines.values()], own = list.find((x) => !x.airline); if (own && list.length > 1 && list.every((x) => x === own || x.seats < own.seats)) return iata; } return null; };
// Months and years since the founding: { at, name }.
function anniversaries(world, save) { const { days, names, yearDays } = world.story.anniversaries, now = save.advancedTo ?? save.foundedAt, age = Math.floor((now - save.foundedAt) / DAY); return [...days.map((n, i) => ({ n, name: names[i] })), ...Array.from({ length: Math.floor(age / yearDays) }, (_, i) => ({ n: (i + 1) * yearDays, years: i + 1 }))].filter((x) => x.n <= age).map(({ n, ...x }) => ({ at: save.foundedAt + n * DAY, ...x })); }
// Everything with a date, newest first: { at, kind, ... }.
export function timeline(world, save) {
  // An anniversary says how the week before it went: flying, not flying, or never flown yet.
  const landed = daysFlown(world, save).filter((d) => d.flights).map((d) => d.at), week = WEEK.length * DAY, going = (at) => (landed.some((d) => d <= at && d > at - week) ? 'flying' : landed.some((d) => d <= at) ? 'still' : 'never');
  return [{ at: save.foundedAt, kind: 'founded' }, ...anniversaries(world, save).map((x) => ({ kind: 'anniversary', going: going(x.at), ...x })), ...save.fleet.map((a) => ({ at: a.leasedAt, kind: 'aircraft', aircraft: a })), ...save.routes.map((r) => ({ at: r.openedAt, kind: 'route', route: r })), ...milestones(world, save).filter((m) => m.at && !(['aircraft', 'routes'].includes(m.count) && m.goal === 1)).map((m) => ({ at: m.at, kind: 'milestone', name: m.name }))].filter((x) => Number.isFinite(x.at)).sort((a, b) => b.at - a.at);
}

// ---- News
// One week at a time, this one first, back to the week the airline was founded: { monday, own, items }. An item is one airline's move: { airline, kind, routes, percentOff, near }, near when it touches the player's routes.
export function news(world, save, now) {
  const zone = zoneOf(world, save), today = mondayOf(localAt(now, zone).day), first = mondayOf(localAt(save.foundedAt, zone).day), mine = new Set(openRoutes(save).map((r) => r.id)), dated = timeline(world, save), size = WEEK.length;
  return Array.from({ length: Math.min(world.story.newsWeeks, (today - first) / size + 1) }, (_, i) => today - i * size).map((monday) => {
    // Before The Great Reset everybody changed their timetable on a Monday. Since then, a week's changes are those of all its days.
    const { opened, closed, sales } = changesIn(world, save, isLiving(save) ? monday + size - 1 : monday), by = (list, kind) => { const all = new Map(); for (const x of list) all.set(x.airline, [...(all.get(x.airline) ?? []), x.route]); return [...all].map(([airline, routes]) => ({ airline, kind, routes, near: routes.some((r) => mine.has(r)) })); };
    const items = [...by(opened, 'opened'), ...by(closed, 'closed'), ...sales.map((x) => ({ ...x, kind: 'sale', routes: [], near: false }))];
    return { monday, own: dated.filter((x) => mondayOf(localAt(x.at, zone).day) === monday), items: items.sort((a, b) => b.near - a.near || b.routes.length - a.routes.length || (a.airline < b.airline ? -1 : 1)) };
  });
}

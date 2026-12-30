// Airline Seasons: weekly rounds against the other airlines, points for each place, and a champion at the end. Every number is in data/ladder.json.
import { DAY, HOUR, WEEK, localAt, mondayOf } from './clock.js';
import { YOU, inShared, isMonday, luck, routeOfTrip } from './living-skies.js';
import { airlineOf } from './airlines.js';
import { homeZone } from './live.js';
import { startOfDay } from './market.js';
import { isCancelled, resultsOf } from './network.js';
import { ratingOf } from './ratings.js';
import { craftOf } from './fleet.js';
import { soldForUs } from './contract-flights.js';

const between = (least, x, most) => Math.max(least, Math.min(most, x));
const round = (x, places) => Number(x.toFixed(places));
const firstDay = (world) => Date.parse(world.ladder.firstMonday) / DAY;
const WAS_ON = 'on', RESTS = 'break', BEFORE = 'before';

// The season a day belongs to: { number, name, photo, state, begins, ends, next, round, rounds }. Days are whole-day numbers. The state is 'before' the first season, 'on', or 'break' between two of them.
export function seasonOn(world, day) {
  const { weeks, breakWeeks, seasons } = world.ladder, first = firstDay(world), playing = weeks * WEEK.length, whole = playing + breakWeeks * WEEK.length;
  const number = Math.max(1, Math.floor((day - first) / whole) + 1), begins = first + (number - 1) * whole, ends = begins + playing;
  return {
    number, ...seasons[(number - 1) % seasons.length], begins, ends, next: begins + whole, rounds: weeks,
    state: day < first ? BEFORE : day < ends ? WAS_ON : RESTS,
    round: between(1, Math.floor((day - begins) / WEEK.length) + 1, weeks),
  };
}
export const seasonNow = (world, save, now) => seasonOn(world, localAt(now, homeZone(world, save)).day);
// The three goals of a season, a different three each time.
export const goalsIn = (world, number) => { const { goals, goalsEach } = world.ladder; return Array.from({ length: goalsEach }, (_, i) => goals[((number - 1) * goalsEach + i) % goals.length]); };

// How full another airline's flights were last week, its busier routes counting for more.
function fullOf(world, save, id) {
  const { planes, routes } = save.living.airlines[id] ?? { planes: [], routes: {} }; let flights = 0, sum = 0;
  for (const plane of planes) for (const trip of plane.trips) { const filled = routes[routeOfTrip(world, plane, trip).id]?.filled; if (Number.isFinite(filled)) { flights += trip.perDay; sum += trip.perDay * filled; } }
  return flights ? sum / flights : null;
}
function rivalWeek(world, save, id, day) {
  const { luck: far, outOf } = world.ladder, { quality, onTimePercent } = airlineOf(world, id);
  const swing = (what) => (luck(world, save, `ladder:${id}:${day}:${what}`) * 2 - 1) * far[what];
  return {
    onTime: between(0, onTimePercent + swing('onTime'), outOf.onTime),
    happy: between(0, quality / 100 * outOf.happy + swing('happy'), outOf.happy),
    full: fullOf(world, save, id),
  };
}
function yourWeek(world, save, day) {
  const from = startOfDay(world, save, day - WEEK.length), to = startOfDay(world, save, day), monday = day - WEEK.length, { weeks } = save.ratings;
  // A flight for another airline counts for being on time. Its seats and passengers are that airline's.
  const landed = save.flights.filter((f) => f.landed && (f.seats || f.contract) && !isCancelled(f) && f.landsAt >= from && f.landsAt < to), { onTime, seats, sold } = resultsOf(world, landed);
  const away = landed.filter((f) => f.contract).reduce((sum, f) => { const plane = save.fleet.find((p) => p.id === f.aircraft); return sum + (plane ? craftOf(world, plane).seats : 0); }, 0);
  const more = soldForUs(save, day - WEEK.length, day), all = seats + more.seats, load = all ? (sold + more.people) / all : null;
  const marks = ratingOf(world, { ...save, ratings: { ...save.ratings, weeks: { [monday]: weeks[monday] ?? {} } } });
  return { onTime: onTime === null ? null : onTime * 100, happy: marks?.whole ?? null, full: load === null ? null : load * 100, away };
}
// Points for one round. rows: { airline, people, values }. Airlines level with each other share the place and its points. Growth has to be growth to earn any.
export function score(world, rows, times) {
  const { measures, points, minimumPeople } = world.ladder;
  for (const row of rows) { row.points = 0; row.wins = 0; row.earned = {}; }
  for (const { id, unit } of measures) {
    const ranked = rows.filter((x) => x.people + (id === 'onTime' ? x.away ?? 0 : 0) >= minimumPeople && x.values[id] !== null && (unit !== 'growth' || x.values[id] > 0));
    for (const row of ranked) {
      const place = ranked.filter((x) => x.values[id] > row.values[id]).length, won = (points[place] ?? 0) * times;
      row.earned[id] = won; row.points += won; if (!place) row.wins += 1;
    }
  }
  return rows;
}
// away is how many seats it flew for other airlines. They count towards the fewest passengers for being on time, and for nothing else.
// The round for the week that has just finished, worked out on the Monday after it.
export function playRound(world, save, day, times) {
  const { growthFloor, growthMost, decimals } = world.ladder, { table } = save.living, last = table.at(-1), before = new Map((table.at(-2)?.places ?? []).map((x) => [x.airline, x.people]));
  const rows = last.places.filter((x) => (x.people && !inShared(save)) || x.airline === YOU).map(({ airline, people }) => {
    const was = before.get(airline), week = airline === YOU ? yourWeek(world, save, day) : rivalWeek(world, save, airline, day);
    const { away, ...marks } = week, values = { ...marks, growth: was === undefined ? null : Math.min(growthMost, (people - was) / Math.max(was, growthFloor) * 100) };
    for (const [id, x] of Object.entries(values)) values[id] = x === null ? null : round(x, decimals[id]);
    return { airline, people, values, ...(away && { away }) };
  });
  return score(world, rows, times);
}
// The ladder after some rounds, best first: { airline, points, wins, people, place, own }.
export function standings(rounds) {
  const all = new Map();
  for (const { rows } of rounds) for (const { airline, key = airline, points, wins, people } of rows) {
    const sum = all.get(airline) ?? { airline, points: 0, wins: 0, people: 0 };
    all.set(airline, { airline, key, points: sum.points + points, wins: sum.wins + wins, people: sum.people + people });
  }
  return [...all.values()].sort((a, b) => b.points - a.points || b.wins - a.wins || b.people - a.people || (a.key < b.key ? -1 : 1))
    .map(({ key: _, ...x }, i) => ({ ...x, place: i + 1, own: x.airline === YOU }));
}
// The rounds of the season on now, or in the break the one that has just finished.
export function roundsOf(world, save, season) {
  const mine = [save.ladder, save.ladder?.before].find((x) => x?.season === season.number)?.rounds ?? []; return inShared(save) ? together(world, save, season.number, mine) : mine;
}
// The player's own results that go on their card: this season's, and the one before, for anyone who comes back after it ended.
export const resultsToSend = (save) => [save.ladder?.before, save.ladder].filter(Boolean).flatMap(({ season, rounds }) => rounds.map(({ round, rows }) => { const { people, values, away } = rows.find((x) => x.airline === YOU); return { season, round, people, values, ...(away && { away }) }; }));
// Among players each game works out its own airline's results, and the points come from putting everyone's side by side, so every player sees the same ladder. A result that came in too late counts for nothing. One of the player's own that hasn't gone up yet still shows, until the round has closed for sure: a day later, so it has wherever they are.
const beginsOn = (world, number) => firstDay(world) + (number - 1) * (world.ladder.weeks + world.ladder.breakWeeks) * WEEK.length;
// Each player has one airline in the season, however many they run: their first. An airline is called by its player and when it began (idFor in sim/players.js).
export function entersFor(all, id) {
  const parts = (x) => { const at = x.lastIndexOf('-'); return { player: x.slice(0, at), began: Number(x.slice(at + 1)) }; }, { player } = parts(id);
  return all.filter((x) => parts(x).player === player).reduce((a, b) => (parts(b).began < parts(a).began ? b : a), id);
}
const idsIn = (save) => [...Object.keys({ ...save.living.airlines, ...save.living.kin }), ...(save.living.me ? [save.living.me] : [])];
// The airline that is in the season for this player: YOU, or the id of another of theirs.
export function yourEntry(save) { const { me } = save.living; if (!inShared(save) || !me) return YOU; const id = entersFor(idsIn(save), me); return id === me ? YOU : id; }
export const closesAt = (world, number, round) => (beginsOn(world, number) + round * WEEK.length) * DAY + world.ladder.closes.hours * HOUR;
// Nobody's week is over before it is Monday in the furthest east, so a result from before then was made up.
const opensAt = (world, number, round) => (beginsOn(world, number) + round * WEEK.length) * DAY - world.ladder.closes.earlyHours * HOUR;
function together(world, save, number, mine) {
  // What the others were sent counts, if it differs from what is worked out here now.
  const { weeks, finalTimes } = world.ladder, sent = save.ladder?.sent ?? {}, told = save.ladder?.told ?? {}, ids = idsIn(save), isIn = yourEntry(save) === YOU, others = Object.entries({ ...save.living.airlines, ...save.living.kin }).filter(([airline]) => entersFor(ids, airline) === airline).flatMap(([airline, x]) => x.rounds.filter((r) => r.season === number).map((r) => ({ airline, ...r })));
  return Array.from({ length: weeks }, (_, i) => i + 1).flatMap((round) => {
    const own = mine.find((x) => x.round === round)?.rows.find((x) => x.airline === YOU), me = save.living.me ?? YOU, closes = closesAt(world, number, round), opens = opensAt(world, number, round), at = sent[`${number}.${round}`], isLate = at === undefined ? Boolean(save.living.me) && (save.living.day - 1) * DAY > closes : at > closes;
    const rows = [...(own && isIn && !isLate ? [{ ...own, ...told[`${number}.${round}`] }] : []), ...others.filter((x) => x.round === round && x.at >= opens && x.at <= closes)].map(({ airline, people, values, away }) => ({ airline, key: airline === YOU ? me : airline, people, values, ...(away && { away }) }));
    return rows.length ? [{ round, day: beginsOn(world, number) + round * WEEK.length, rows: score(world, rows, round === weeks ? finalTimes : 1) }] : [];
  });
}
// Whether results for a round can still come in.
export const isOpen = (world, number, round, now) => now <= closesAt(world, number, round);
// How far along a goal is: { done, have, need }.
export function progressOf(goal, rounds) {
  const mine = rounds.map(({ rows }) => rows.find((x) => x.airline === YOU)).filter(Boolean), add = (value) => mine.reduce((n, x) => n + value(x), 0);
  const [have, need] = goal.measure ? [add((x) => (x.values[goal.measure] !== null && x.values[goal.measure] >= goal.atLeast ? 1 : 0)), goal.rounds] : goal.wins ? [add((x) => x.wins), goal.wins] : [add((x) => x.points), goal.points];
  return { done: have >= need, have: Math.min(have, need), need };
}
// Whether what others did in a season can't be known any more: somebody who was there has only later results on their card. Then nobody can say who won.
function isForgotten(world, save, number) {
  if (!inShared(save)) return false; const ends = seasonOn(world, beginsOn(world, number)).ends * DAY; return Object.entries(save.living.airlines).some(([id, x]) => Number(id.slice(id.lastIndexOf('-') + 1)) < ends - WEEK.length * DAY && x.rounds.length && x.rounds.every((r) => r.season > number));
}
// The final ladder, kept for good.
function finish(world, save, out) {
  const ladder = save.ladder, { season, past } = ladder, rounds = roundsOf(world, save, { number: season }); if (!rounds.length || past.some((x) => x.season === season) || isForgotten(world, save, season)) return;
  const table = standings(rounds), me = table.find((x) => x.own);
  past.push({
    season, airlines: table.length, place: me?.place ?? null, points: me?.points ?? 0,
    top: table.slice(0, world.ladder.trophies).map(({ airline, points }) => ({ airline, points })),
    goals: goalsIn(world, season).filter((x) => progressOf(x, rounds).done).map((x) => x.id),
  });
  if (yourEntry(save) !== YOU) return;
  out.tell('champion', { season, airline: table[0].airline, place: me?.place ?? table.length, of: table.length, points: me?.points ?? 0 });
}
export const fresh = () => ({ season: 0, scored: 0, rounds: [], past: [] });
// Among players: a round is told once everyone's results are in, and the last one decides the season.
function sharedLadder(world, save, day, out) {
  const mine = save.ladder, { weeks, closes } = world.ladder, played = mine.rounds.find((x) => x.day + closes.days === day); if (!played) return;
  if (played.round === weeks) { finish(world, save, out); return; }
  const rounds = roundsOf(world, save, { number: mine.season }).filter((x) => x.round <= played.round), now = standings(rounds), me = now.find((x) => x.own); if (!me) return;
  out.tell('round', { season: mine.season, round: played.round, points: rounds.find((x) => x.round === played.round)?.rows.find((x) => x.airline === YOU)?.points ?? 0, place: me.place, of: now.length });
}
// Each day, after the other airlines have had theirs. A round is played on a Monday, for the week before it.
export function ladderDay(world, save, out) {
  const { day, table } = save.living, mine = save.ladder, week = seasonOn(world, day - WEEK.length);
  if (inShared(save)) sharedLadder(world, save, day, out);
  else if (mine.rounds.length && seasonOn(world, day - 1).number > mine.season) finish(world, save, out);
  if (!isMonday(day) || mine.scored >= day) return;
  mine.scored = day;
  if (week.state !== WAS_ON) return;
  // An airline founded today has no week behind it.
  if (table.at(-1)?.week !== mondayOf(day) / WEEK.length - 1) return;
  if (mine.season !== week.number) { finish(world, save, out); if (mine.rounds.length) mine.before = { season: mine.season, rounds: mine.rounds }; mine.season = week.number; mine.rounds = []; }
  const last = week.round === week.rounds;
  mine.rounds.push({ round: week.round, day, rows: playRound(world, save, day, last ? world.ladder.finalTimes : 1) });
  if (inShared(save)) return;
  if (last) { finish(world, save, out); return; }
  const now = standings(mine.rounds), me = now.find((x) => x.own);
  out.tell('round', { season: week.number, round: week.round, points: mine.rounds.at(-1).rows.find((x) => x.airline === YOU).points, place: me.place, of: now.length });
}

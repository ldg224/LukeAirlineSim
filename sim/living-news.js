// What the News says about the airlines that run themselves: what one of them did on one day, and why. The words, and how many are told, are in data/living-news.json. sim/newsroom.js puts them with the rest.
// They are chosen a day at a time, from what had happened by then, so a story that has been told doesn't change or go away again when more happens that week.
import { WEEK, mondayOf } from './clock.js';
import { airlineOf, typeOf } from './airlines.js';
import { chance } from './chance.js';
import { airportOf } from './demand.js';
import { YOU } from './living-skies.js';

const VOWEL = /^[aeiou]/i;
// An ATR 72-600, a Boeing 737-800.
export const withA = (name) => `${VOWEL.test(name) ? 'an' : 'a'} ${name}`;
const byKey = (list, key) => Map.groupBy(list, key);
// Of the moves that say nothing by themselves, on a day: { airline, kind, day, routes, old, ... } for each thing that is worth telling. An aircraft that leaves one route for another has moved, and one that is given up takes its routes with it.
function happenings(moves) {
  const all = [];
  for (const m of moves) if (['closed', 'started', 'trouble'].includes(m.kind)) all.push({ ...m, name: `${m.kind}-${m.because.id}`, facts: m.because.facts, routes: [], old: [] });
  for (const list of byKey(moves.filter((m) => m.kind === 'fare-up' || m.kind === 'fare-down'), (m) => `${m.airline} ${m.kind} ${m.because.id} ${m.because.facts.by}`).values()) { const [m] = list, { facts, id } = m.because; all.push({ ...m, name: `${m.kind}-${id}${facts.by === YOU ? `-${YOU}` : ''}`, facts, routes: list.map((x) => x.route), old: [] }); }
  for (const list of byKey(moves.filter((m) => m.registration && m.because), (m) => `${m.airline} ${m.registration}`).values()) {
    const of = (kind) => list.filter((m) => m.kind === kind), gone = of('retired')[0], routes = of('opened').map((m) => m.route), old = of('left').map((m) => m.route), [m] = gone ? [gone] : [...of('opened'), ...of('left')]; if (!m) continue;
    all.push({ ...m, name: `${gone ? 'retired' : routes.length ? (old.length ? 'moved' : 'opened') : 'left'}-${m.because.id}`, facts: m.because.facts, routes: gone ? [] : routes, old });
  }
  return all;
}

// One week of them: [{ id, set, words, day, more }]. set is the words to pick from, words fill them in, and more is what else the story has. The day after today has nothing yet.
export function othersNews(world, save, monday, fmt) {
  const { livingNews: rules, living: { trouble } } = world, { living } = save, mine = new Set(save.routes.map((r) => r.id)), land = airportOf(world, save.airline.home).country, city = (c) => airportOf(world, c).city, luck = (id) => chance(`${save.seed}:news:${id}:rank`, world.chance), weeks = (n) => fmt.count(n, 'week', 'weeks');
  // The end it flies from more comes first. A route is always called by the same two names.
  const ends = (id, route) => { const { bases } = airlineOf(world, id), at = (c) => bases[c] ?? 0; return route.split('-').sort((a, b) => at(b) - at(a)).map(city); }, sayAll = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0]);
  const place = (id, routes) => (routes.length > 1 ? `${fmt.whole(routes.length)} Routes` : ends(id, routes[0]).join(' to ')), where = (id, routes) => { if (routes.length === 1) return `from ${ends(id, routes[0]).join(' to ')}`; const { namesShown } = world.news, names = routes.map((r) => ends(id, r).join(' to ')); return `on ${fmt.whole(routes.length)} routes, ${sayAll(names.length > namesShown ? [...names.slice(0, namesShown), `${fmt.whole(names.length - namesShown)} more`] : names)}`; };
  const words = ({ airline: id, name, day, type, registration, facts, routes, old }) => {
    const airline = airlineOf(world, id), plane = type && withA(typeOf(world, type).name);
    return { airline: airline.name, home: city(airline.home), cash: fmt.money(world.economy.startingCash), brokeWeeks: weeks(trouble.brokeWeeks), emptyWeeks: weeks(trouble.emptyWeeks), weeksLeft: weeks(trouble.brokeWeeks - 1), ...(type ? { type: typeOf(world, type).name, plane, Plane: plane[0].toUpperCase() + plane.slice(1), registration, wasFlying: old.length ? `It was flying ${where(id, old)}.` : '' } : {}),
      ...(facts.by && facts.by !== YOU ? { other: airlineOf(world, facts.by).name } : {}), ...(facts.filled === undefined ? {} : { filled: facts.filled < 1 ? fmt.percent(facts.filled) : 'all' }), ...(facts.since ? { ago: weeks(Math.max(1, Math.round((day - facts.since) / WEEK.length))) } : {}),
      ...(name.startsWith('closed') ? { leftBehind: facts.aircraft ? `Its ${facts.aircraft > 1 ? `${fmt.whole(facts.aircraft)} aircraft are` : 'last aircraft is'} on the Used Market now.` : 'It had already given back every aircraft it had.' } : {}), ...(routes.length ? { place: place(id, routes), where: where(id, routes), from: ends(id, routes[0])[0] } : {}), ...(old.length ? { oldPlace: place(id, old), oldWhere: where(id, old) } : {}) };
  };
  const told = [], tell = (x) => { const id = `${x.airline}:${x.name}:${x.day}:${x.registration ?? x.routes[0] ?? ''}`, routes = [...x.routes, ...x.old], photo = rules.photos[x.name]; told.push({ id, name: x.name, airline: x.airline, day: x.day, set: rules.stories[x.name], words: x.words ?? words(x), more: { airline: x.airline, near: routes.some((r) => mine.has(r)), routes, picture: photo ? { photo } : routes.length ? { map: routes } : null } }); };
  // Everybody who starts on the first day is in the first News already.
  const days = byKey(living.moves.filter((m) => mondayOf(m.day) === monday && (m.kind !== 'started' || m.day > living.began)), (m) => m.day);
  for (let day = monday; day < monday + WEEK.length; day++) {
    const all = happenings(days.get(day) ?? []).filter((x) => rules.stories[x.name]), isBig = (x) => rules.big.includes(x.name), isNear = (x) => [...x.routes, ...x.old].some((r) => mine.has(r)), isLocal = (x) => airportOf(world, airlineOf(world, x.airline).home).country === land, times = (x) => told.filter((y) => y.name === x.name).length, rank = (x) => luck(`${x.airline}:${x.name}:${x.day}:${x.registration ?? ''}`);
    for (const x of all.filter(isBig)) tell(x);
    // An airline's biggest news is enough: nothing else is told of it that week.
    for (const [list, most] of [[all.filter(isNear), rules.nearADay], [all.filter((x) => !isNear(x)), rules.aDay]]) for (let n = 0; n < most; n++) { const next = list.filter((x) => !told.some((y) => y.airline === x.airline)).sort((a, b) => times(a) - times(b) || isLocal(b) - isLocal(a) || rank(a) - rank(b) || (a.airline < b.airline ? -1 : 1))[0]; if (next) tell(next); }
  }
  // Deals an airline first offered the player, and then took to somebody else.
  for (const { airline, with: other, kind, day } of save.partnerships?.rivals ?? []) if (mondayOf(day) === monday && rules.stories[`rival-${kind}`]) tell({ airline, name: `rival-${kind}`, day, routes: [], old: [], words: { airline: airlineOf(world, airline).name, other: airlineOf(world, other).name, you: save.airline.name } });
  return told;
}

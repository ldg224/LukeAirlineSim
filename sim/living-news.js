// What the News says about the airlines that run themselves: what one of them did on one day, and why. The words, and how many are told, are in data/living-news.json. sim/newsroom.js puts them with the rest.
// They are chosen a day at a time, from what had happened by then, so a story that has been told doesn't change or go away again when more happens that week.
import { WEEK, momentOf, mondayOf } from './clock.js';
import { airlineOf, airlinesIn, typeOf } from './airlines.js';
import { chance } from './chance.js';
import { airportOf } from './demand.js';
import { openRoutes } from './open-routes.js';
import { YOU } from './living-skies.js';

const VOWEL = /^[aeiou]/i;
// An ATR 72-600, a Boeing 737-800.
export const withA = (name) => `${VOWEL.test(name) ? 'an' : 'a'} ${name}`;
// How many airlines were given a licence on the first day, the player's too, as the News writes it: ten, or 45.
export const newAirlines = (world) => { const n = airlinesIn(world).length + 1; return world.livingNews.numbers[n] ?? String(n); };
// Tregarthen Airlines' lounge, Qantas' lounge, Lorikeet's lounge.
const whose = (name) => `${name}${name.endsWith('s') ? "'" : "'s"}`;
const inRow = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0]);
const byKey = (list, key) => Map.groupBy(list, key);
// Of the moves of one day, the ones that are news: { airline, kind, day, routes, name, facts, ... }. An order has its type, how many aircraft and the day the first one arrives. The rest are in Route Changes. An airline that drops routes is only news where the player flies too. mine are the player's routes.
// Not every move has a reason, so one without is read as having an empty one. What it is called then has no words, and it is left out.
function happenings(happened, mine) {
  const all = [], moves = happened.map((m) => ({ ...m, because: { ...m.because, id: m.because?.id ?? '', facts: m.because?.facts ?? {} } }));
  for (const m of moves) if (['closed', 'started', 'trouble'].includes(m.kind)) { const with_ = m.kind === 'started' && moves.find((x) => x.kind === 'aircraft' && x.airline === m.airline); all.push({ ...m, ...(with_ ? { type: with_.type } : {}), name: `${m.kind}-${m.because.id}`, facts: m.because.facts, routes: [] }); }
  for (const m of moves) if (m.kind === 'ordered') all.push({ ...m, name: m.kind, facts: {}, routes: [] });
  for (const list of byKey(moves.filter((m) => m.kind === 'fare-up' || m.kind === 'fare-down'), (m) => `${m.airline} ${m.kind} ${m.because.id} ${m.because.facts.by}`).values()) { const [m] = list, { facts, id } = m.because; all.push({ ...m, name: `${m.kind}-${id}${facts.by === YOU ? `-${YOU}` : ''}`, facts, routes: list.map((x) => x.route).sort((x, y) => mine.has(y) - mine.has(x)) }); }
  for (const list of byKey(moves.filter((m) => m.kind === 'left' && mine.has(m.route)), (m) => `${m.airline} ${m.because.id}`).values()) { const [m] = list; all.push({ ...m, name: `${m.kind}-${m.because.id}`, facts: m.because.facts, routes: [...new Set(list.map((x) => x.route))] }); }
  return all;
}

// One week of them: [{ id, set, words, day, more }]. set is the words to pick from, words fill them in, and more is what else the story has. The day after today has nothing yet.
export function othersNews(world, save, monday, fmt) {
  const { livingNews: rules, living: { trouble } } = world, { living } = save, mine = new Set(openRoutes(save).map((r) => r.id)), home = airportOf(world, save.airline.home), city = (c) => airportOf(world, c).city, luck = (id) => chance(`${save.seed}:news:${id}:rank`, world.chance), weeks = (n) => fmt.count(n, 'week', 'weeks');
  // The end it flies from more comes first. A route is always called by the same two names.
  const ends = (id, route) => { const { bases } = airlineOf(world, id), at = (c) => bases[c] ?? 0; return route.split('-').sort((a, b) => at(b) - at(a)).map(city); }, numbered = (n) => rules.numbers[n] ?? fmt.whole(n), capital = (text) => text[0].toUpperCase() + text.slice(1);
  const place = (id, routes) => (routes.length > 1 ? `${fmt.whole(routes.length)} Routes` : ends(id, routes[0]).join(' to ')), where = (id, routes) => { const names = routes.map((r) => ends(id, r).join(' to ')), { namesShown } = world.news; return names.length === 1 ? `from ${names[0]}` : `on ${fmt.whole(names.length)} routes, ${names.length > namesShown + 1 ? `including ${inRow(names.slice(0, namesShown))}` : inRow(names)}`; };
  const words = ({ airline: id, name, day, type, facts, routes, aircraft: many, arrives }) => {
    const airline = airlineOf(world, id), craft = type && typeOf(world, type).name, waited = day - living.began;
    return { airline: airline.name, home: city(airline.home), cash: fmt.money(world.economy.startingCash), brokeWeeks: weeks(trouble.brokeWeeks), emptyWeeks: weeks(trouble.emptyWeeks), weeksLeft: weeks(trouble.brokeWeeks - 1), ...(facts.by && facts.by !== YOU ? { other: airlineOf(world, facts.by).name } : {}), ...(facts.filled === undefined ? {} : { filled: facts.filled < 1 ? fmt.percent(facts.filled) : 'all' }),
      ...(name.startsWith('started') ? { waited: waited < 2 * WEEK.length ? fmt.count(waited, 'day', 'days') : weeks(Math.floor(waited / WEEK.length)), firstPlane: craft ? `It has its first aircraft already, ${withA(craft)}.` : '', ...(facts.since ? { ago: weeks(Math.max(1, Math.round((day - facts.since) / WEEK.length))) } : {}) } : {}),
      ...(name === 'ordered' ? { count: numbered(many), Count: capital(numbered(many)), types: many > 1 ? `${craft}s` : craft, arrives: `${many > 1 ? 'The first one arrives' : 'It arrives'} on ${fmt.date(momentOf(arrives, 0, home.zone), home.zone)}.` } : {}),
      ...(name.startsWith('closed') ? { leftBehind: facts.aircraft ? `Its ${facts.aircraft > 1 ? `${fmt.whole(facts.aircraft)} aircraft are` : 'last aircraft is'} on the Used Market now.` : 'It had already given back every aircraft it had.' } : {}), ...(routes.length ? { place: place(id, routes), where: where(id, routes) } : {}) };
  };
  const told = [], isNear = (x) => x.routes.some((r) => mine.has(r)), tell = (x) => { const id = `${x.airline}:${x.name}:${x.day}:${x.routes[0] ?? x.type ?? ''}`, photo = rules.photos[x.name]; told.push({ id, name: x.name, airline: x.airline, day: x.day, set: rules.stories[x.name], words: x.words ?? words(x), more: { airline: x.airline, near: isNear(x), routes: x.routes, picture: photo ? { photo } : x.routes.length ? { map: x.routes.slice(0, world.news.linksShown) } : null } }); };
  // Everybody who starts on the first day is in the first News already.
  const days = byKey(living.moves.filter((m) => mondayOf(m.day) === monday && (m.kind !== 'started' || m.day > living.began)), (m) => m.day);
  for (let day = monday; day < monday + WEEK.length; day++) {
    const all = happenings(days.get(day) ?? [], mine).filter((x) => rules.stories[x.name]), isBig = (x) => rules.big.includes(x.name), isLocal = (x) => airportOf(world, airlineOf(world, x.airline).home).country === home.country, times = (x, far = false) => told.filter((y) => y.name === x.name && !(far && y.more.near)).length, rank = (x) => luck(`${x.airline}:${x.name}:${x.day}:${x.type ?? ''}`), isTurn = (x) => (monday / WEEK.length + Math.floor(luck(`${x.airline}:${x.kind}:turn`) * rules.everyWeeks)) % rules.everyWeeks < 1, room = (x) => isTurn(x) && times(x, true) < (rules.ofKind[x.name] ?? rules.sameAWeek);
    for (const x of all.filter(isBig)) tell(x);
    // An airline's biggest news is enough: nothing else is told of it that week.
    for (const [list, most, fits] of [[all.filter(isNear), rules.nearADay, () => true], [all.filter((x) => !isNear(x)), rules.aDay, room]]) for (let n = 0; n < most; n++) { const next = list.filter((x) => fits(x) && !told.some((y) => y.airline === x.airline)).sort((a, b) => times(a) - times(b) || isLocal(b) - isLocal(a) || rank(a) - rank(b) || (a.airline < b.airline ? -1 : 1))[0]; if (next) tell(next); }
  }
  // Deals an airline first offered the player, and then took to somebody else.
  for (const { airline: id, with: with_, kind, day, at } of save.partnerships?.rivals ?? []) if (mondayOf(day) === monday && rules.stories[`rival-${kind}`]) { const [airline, other] = [id, with_].map((x) => airlineOf(world, x).name); tell({ airline: id, name: `rival-${kind}`, day, routes: [], words: { airline, other, airlines: whose(airline), others: whose(other), you: save.airline.name, ...(at ? { city: city(at) } : {}) } }); }
  return told;
}
// Names in a row: "A, B and C". With more than most of them the rest are only counted, and one is never left over by itself.
export const sayAll = (names, most, fmt) => inRow(names.length > most + 1 ? [...names.slice(0, most), `${fmt.whole(names.length - most)} more`] : names);

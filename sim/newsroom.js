// Turns what happened in one week into news stories. The same week always gives the same stories, in the same words.
import { DAY, HOUR, MINUTE, WEEK, localAt, momentOf, mondayOf } from './clock.js';
import { airlineOf, changesIn, networkOf, typeOf } from './airlines.js';
import { chance } from './chance.js';
import { airportOf } from './demand.js';
import { perLitre, usualPerLitre } from './fuel.js';
import { resetStories, wasThere } from './great-reset.js';
import { isLiving } from './living.js';
import { inShared } from './living-skies.js';
import { newAirlines, othersNews, sayAll } from './living-news.js';
import { openRoutes } from './open-routes.js';
import { timeline } from './story.js';

const add = (list, value) => list.reduce((n, x) => n + value(x), 0);
export const weeksOfNews = (world, save, now) => { const zone = airportOf(world, save.airline.home).zone; return (mondayOf(localAt(now, zone).day) - mondayOf(localAt(save.foundedAt, zone).day)) / WEEK.length + 1; };

// Newest first: { id, at, airline, own, near, headline, text, routes, picture, desk }. back is how many weeks ago. airline is null for your own, for the fuel desk and for The Great Reset, which says so in desk. picture is { photo }, { map } with routes, { off } for a sale or null.
export function storiesIn(world, save, now, back, fmt) {
  const rules = world.news, zone = airportOf(world, save.airline.home).zone, monday = mondayOf(localAt(now, zone).day) - back * WEEK.length, luck = (id, what) => chance(`${save.seed}:news:${id}:${what}`, world.chance), city = (c) => airportOf(world, c).city, mine = new Set(openRoutes(save).map((r) => r.id)), all = [];
  const pick = (id, what, list) => list[Math.floor(luck(id, what) * list.length)], tell = (id, kind, words, more, set = rules.stories[kind]) => {
    const write = (text) => text.replace(/\{(\w+)\}/g, (_, key) => words[key]);
    all.push({ id, airline: null, own: false, near: false, routes: [], picture: null, at: monday * DAY + luck(id, 'at') * rules.spreadHours * HOUR, ...more, headline: write(pick(id, 'headline', set.headlines)), text: [write(pick(id, 'lead', set.leads)), set.ends ? write(pick(id, 'end', set.ends)) : ''].filter(Boolean) });
  };
  // ---- Other airlines. After The Great Reset, each story says why as well (sim/living-news.js)
  const { from: early, until: late } = world.livingNews;
  if (isLiving(save)) for (const { id, name, day, set, words, more } of othersNews(world, save, monday, fmt)) tell(id, name, words, { ...more, at: momentOf(day, ((early + (late - early) * luck(id, 'at')) * HOUR) / MINUTE, zone) }, set);
  const land = airportOf(world, save.airline.home).country, isLocal = (id) => id.split('-').some((c) => airportOf(world, c).country === land);
  const { opened, closed, sales } = isLiving(save) ? { ...changesIn(world, save, monday + WEEK.length - 1), opened: [], closed: [] } : changesIn(world, save, monday), moves = [];
  for (const [kind, list] of [['opened', opened], ['closed', closed]]) { const by = new Map(); for (const x of list) by.set(x.airline, [...(by.get(x.airline) ?? []), x]); for (const [airline, routes] of by) moves.push({ kind, airline, routes: routes.sort((a, b) => mine.has(b.route) - mine.has(a.route) || b.flights - a.flights), near: routes.some((r) => mine.has(r.route)), local: routes.some((r) => isLocal(r.route)) }); }
  const flies = (id) => new Set(networkOf(world, save, id, monday).map((r) => r.route)), biggest = (a, b) => b.near - a.near || b.local - a.local || b.routes.length - a.routes.length || (a.airline < b.airline ? -1 : 1);
  for (const { kind, airline: id, routes, near } of moves.sort(biggest).slice(0, rules.perWeek)) {
    const airline = airlineOf(world, id), [first] = routes, bases = (c) => airline.bases[c] ?? 0, [from, to] = first.route.split('-').sort((a, b) => bases(b) - bases(a)), key = `${id}:${kind}:${monday}`, type = typeOf(world, first.type), photo = pick(key, 'scene', [...rules.scenes.anywhere, ...(rules.scenes[airportOf(world, airline.home).country] ?? [])]);
    tell(key, `${kind}${routes.length > 1 ? 'Many' : 'One'}`, { airline: airline.name, from: city(from), to: city(to), type: type.name, seats: fmt.whole(first.seats), flights: fmt.count(add(routes, (r) => r.flights), 'flight', 'flights'), count: fmt.whole(routes.length), names: sayAll(routes.map((r) => r.route.split('-').map(city).join(' to ')), rules.namesShown, fmt) },
      { airline: id, near, routes: routes.map((r) => r.route), picture: kind === 'opened' && world.photos[photo] && luck(key, 'photo') < rules.photoTimes ? { photo } : { map: routes.map((r) => r.route) } });
  }
  const rival = (id) => [...flies(id)].some((r) => mine.has(r));
  for (const x of sales.map((s) => ({ ...s, near: rival(s.airline), local: airportOf(world, airlineOf(world, s.airline).home).country === land })).sort((a, b) => b.near - a.near || b.local - a.local || b.percentOff - a.percentOff || (a.airline < b.airline ? -1 : 1)).slice(0, rules.salesPerWeek)) tell(`${x.airline}:sale:${monday}`, 'sale', { airline: airlineOf(world, x.airline).name, percent: fmt.percent(x.percentOff / 100) }, { airline: x.airline, near: x.near, picture: { off: x.percentOff } });
  // ---- Fuel, once there is enough of it to look back on
  const at = monday * DAY + DAY, before = at - rules.fuelWeeks * WEEK.length * DAY, price = perLitre(world, at), change = (ms) => perLitre(world, ms) / perLitre(world, ms - rules.fuelWeeks * WEEK.length * DAY) - 1, move = change(at), week = WEEK.length * DAY;
  // In the new world one rise or fall is told once, not again each week that it still shows.
  const isOld = isLiving(save) && before - week >= save.foundedAt && change(at - week) * Math.sign(move) >= rules.fuelMove;
  if (before >= save.foundedAt && Math.abs(move) >= rules.fuelMove && !isOld) tell(`fuel:${monday}`, move > 0 ? 'fuelUp' : 'fuelDown', { percent: fmt.percent(Math.abs(move)), price: fmt.cents(price), usual: fmt.cents(usualPerLitre(world)) }, { at, fuel: true });
  // ---- Your own airline
  const { own: alone, ownWithPlayers } = world.livingNews, own = !wasThere(world, save) ? {} : inShared(save) ? ownWithPlayers : alone;
  for (const x of timeline(world, save)) {
    if (mondayOf(localAt(x.at, zone).day) !== monday || !rules.stories[x.kind]) continue; const ends = x.route?.ends ?? x.route?.id.split('-'), key = `own:${x.kind}:${x.route?.id ?? x.name ?? ''}`;
    tell(key, x.kind, { airline: save.airline.name, airlines: newAirlines(world), home: city(save.airline.home), from: ends && city(ends[0]), to: ends && city(ends[1]), name: x.name, count: fmt.count(save.routes.filter((r) => r.openedAt <= x.at).length, 'route', 'routes'), days: fmt.count(Math.max(1, Math.floor((x.at - save.foundedAt) / DAY)), 'day', 'days') }, { at: x.at, own: true, routes: x.route ? [x.route.id] : [], picture: x.route ? { map: [x.route.id] } : null }, own[x.kind]);
  }
  for (const x of save.alliance?.log ?? []) if (mondayOf(localAt(x.at, zone).day) === monday) tell(`own:${x.kind}:${x.ally}:${x.airline ?? ''}:${x.at}`, x.kind, { airline: save.airline.name, ally: x.ally, other: x.airline && (airlineOf(world, x.airline)?.name ?? 'Another Airline'), home: city(save.airline.home) }, { at: x.at, own: true });
  all.push(...resetStories(world, save, fmt).filter((x) => mondayOf(localAt(x.at, zone).day) === monday));
  return all.filter((x) => x.at <= now).sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : 1));
}

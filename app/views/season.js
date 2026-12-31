// Airline Seasons: the season on now, its ladder, your last round, the goals and the champions so far. The rules are in sim/ladder.js.
import { esc, icon, photo, pageHead } from '../dom.js';
import { named } from '../tail.js';
import { movedBy, wayOf } from '../race.js';
import { airlineOf } from '../../sim/airlines.js';
import { YOU } from '../../sim/living-skies.js';
import { startOfDay } from '../../sim/market.js';
import { DAY, WEEK } from '../../sim/clock.js';
import { inShared } from '../../sim/living-skies.js';
import { closesAt, isOpen, yourEntry, goalsIn, progressOf, roundsOf, seasonNow, standings } from '../../sim/ladder.js';
import { yourNote, yourZone } from '../your-time.js';

export const styles = ['season.tokens', 'season', 'world-overview.tokens', 'world-overview'];

const own = ({ rows }) => rows.find((x) => x.airline === YOU);
const empty = (title, text) => `<p class="empty"><b>${title}</b>${text}</p>`;
const head = (title, text, side = '') => `<header class="card-head"><div><h2>${title}</h2><p>${text}</p></div>${side && `<span class="booked">${side}</span>`}</header>`;
const seasonName = (world, number) => esc(world.ladder.seasons[(number - 1) % world.ladder.seasons.length].name);

let unfolded = false;
export function show(root, ctx) {
  const { world, save, fmt, home } = ctx, { ladder: rules } = world, now = ctx.now(), season = seasonNow(world, save, now), rounds = save.ladder ? roundsOf(world, save, season) : [];
  const on = season.state === 'on', before = season.state === 'before', at = (day) => startOfDay(world, save, day), date = (day) => `${fmt.weekday(at(day), home.zone)}, ${fmt.shortDay(at(day), home.zone)}`;
  const who = (id) => (id === YOU ? named(save.airline) : `<a class="row-button" href="#airlines/${esc(id)}">${named(airlineOf(world, id))}</a>`), points = (n) => fmt.count(n, 'Point', 'Points');
  const scoredOn = (n) => season.begins + n * WEEK.length;

  // ---- The banner: where the season is up to ----
  const steps = Array.from({ length: season.rounds }, (_, i) => i + 1).map((n) => {
    const done = rounds.find((x) => x.round === n), mine = done && own(done), past = !on ? !before : n < season.round, state = past ? 'done' : on && n === season.round ? 'now' : 'next';
    return `<li data-state="${state}"><b>${n === season.rounds ? 'Final Round' : `Round ${fmt.whole(n)}`}</b><span>${mine ? points(mine.points) : past ? 'Not Played' : state === 'now' ? 'On Now' : fmt.shortDay(at(scoredOn(n - 1)), home.zone)}</span></li>`;
  }).join('');
  const when = before ? `Begins ${date(season.begins)}` : on ? `Next points in <b>${fmt.lastsFull(at(scoredOn(season.round)) - now)}</b>` : `Finished. ${seasonName(world, season.number + 1)} begins ${date(season.next)}`;
  const banner = `<section class="card season-top">${photo(world.photos[season.photo], 'season-photo', `<div class="season-over"><p>Season ${fmt.whole(season.number)}</p><h2>${esc(season.name)}</h2><p>${when}</p></div>`)}<ol class="season-rounds">${steps}</ol></section>`;

  // ---- The ladder ----
  // Among real players a round stays open for a while, so everybody’s results have time to come in.
  const real = inShared(save), shuts = (n) => { const ms = closesAt(world, season.number, n); return `${fmt.weekday(ms, yourZone())} at ${fmt.time(ms, yourZone())}${yourNote(fmt, ms, home.zone)}`; }, late = real && !before && [...Array(season.rounds).keys()].map((i) => i + 1).findLast((n) => now >= at(scoredOn(n - 1)) + WEEK.length * DAY && isOpen(world, season.number, n, now));
  const table = standings(rounds), was = new Map(standings(rounds.slice(0, -1)).map((x) => [x.airline, x.place])), moved = (x) => (rounds.length > 1 ? (was.has(x.airline) ? was.get(x.airline) - x.place : 'new') : null);
  const row = (x) => `<li class="${x.own ? 'is-own' : ''}"><span class="wo-place">${fmt.whole(x.place)}</span><span class="wo-moved" data-way="${wayOf(moved(x))}">${movedBy(fmt, moved(x))}</span><div>${who(x.airline)}</div><b>${fmt.whole(x.points)}<small> ${x.points === 1 ? 'Point' : 'Points'}</small></b></li>`;
  const waiting = before ? empty('The Season Hasn’t Begun', `The first round starts on ${date(season.begins)}.`) : on ? empty('No Points Yet', `The first ones come out on ${date(scoredOn(season.round))}. Your airline needs a full week of flights to join in.`) : empty('You Joined After the Last Round', `You are in from the start of the next season, on ${date(season.next)}.`);
  const ladder = `<section class="card season-ladder">${head(on || before ? 'Ladder' : 'Final Ladder', late ? `Results for Round ${fmt.whole(late)} can still come in until ${shuts(late)}.` : 'Most points at the end wins the season.')}${table.length ? `<ol class="wo-list">${table.map(row).join('')}</ol>` : waiting}</section>`;

  // Only a player's first airline is in the season. Their others say so.
  const entry = yourEntry(save), other = entry === YOU ? '' : `<section class="card">${head('Not in the Season', `Each player has one airline in the season, their first. Yours is ${who(entry)}.`)}</section>`;

  // ---- Your last round, or how points are won ----
  const last = rounds.at(-1), mine = last && own(last), value = (m, x) => (m.unit === 'marks' ? `${fmt.one(x)} of ${fmt.whole(rules.outOf[m.id])}` : `${m.unit === 'growth' && x > 0 ? '+' : ''}${fmt.whole(Math.round(x))}%${m.unit === 'growth' && x >= rules.growthMost ? ' or More' : ''}`);
  const placed = (m) => last.rows.filter((x) => x.earned[m.id] !== undefined && x.values[m.id] > mine.values[m.id]).length + 1;
  const measure = (m) => {
    const earned = mine?.earned[m.id], got = mine && mine.values[m.id] !== null;
    return `<li><div><b>${esc(m.name)}</b><span>${esc(m.how)}</span></div>${mine ? `<div class="season-got"><b>${got ? value(m, mine.values[m.id]) : 'No Result'}</b><span>${earned === undefined ? 'No Points' : `Place ${fmt.whole(placed(m))}, ${points(earned)}`}</span></div>` : ''}</li>`;
  };
  // ---- How it works, folded away until it is asked for. It stays as it was left when the page is drawn again ----
  const many = (n) => (n === 2 ? 'double' : `${fmt.whole(n)} times`), names = rules.measures.map((m) => m.name), growth = rules.measures.find((m) => m.unit === 'growth');
  const parts = [
    ['The Season', `${fmt.count(rules.weeks, 'weekly round', 'weekly rounds')}, then ${fmt.count(rules.breakWeeks, 'week', 'weeks')} off. Everyone plays the same dates.`],
    ['Every Monday', `Last week is scored. You are ranked against the other airlines on ${names.slice(0, -1).map(esc).join(', ')} and ${esc(names.at(-1))}.`],
    ['Points for Each One', `<ol class="season-points">${rules.points.map((n, i) => `<li><span>Place ${fmt.whole(i + 1)}</span><b>${fmt.whole(n)}</b></li>`).join('')}</ol>`],
    ['The Final Round', `Its points count ${many(rules.finalTimes)}.`],
    ['Winning', `Most points wins. The top ${fmt.whole(rules.trophies)} get a trophy. If airlines are level, the one with more first places is ahead.`],
    ['To Earn Points', `Fly at least ${fmt.whole(rules.minimumPeople)} passengers in the week. ${esc(growth.name)} of more than ${fmt.whole(rules.growthMost)}% counts as ${fmt.whole(rules.growthMost)}%.`],
    ...(world.agreements?.on ? [['Flying for Others', 'Flights you fly for another airline count for being on time. Their passengers count for the airline that sells the seats.']] : []),
    ...(real ? [['Getting Your Points', 'Your airline keeps flying and earns points by itself. You don’t have to open the game each week.']] : []),
    ...(real ? [['One Each', 'Each player has one airline in the season: their first.']] : []),
    ['Joining Late', 'You start scoring after your first full week.'],
    ['Season Goals', 'Extra things to aim for. They don’t add points.'],
  ];
  const works = `<details class="card season-how" data-how ${unfolded ? 'open' : ''}><summary><b>How It Works and Scoring</b></summary><dl>${parts.map(([name, text]) => `<div><dt>${name}</dt><dd>${text}</dd></div>`).join('')}</dl></details>`;
  const measures = `<section class="card">${head(mine ? last.round === season.rounds ? 'Your Final Round' : `Your Round ${fmt.whole(last.round)}` : 'Ways to Win Points', 'You are ranked against the other airlines on each of these.')}<ul class="season-list">${rules.measures.map(measure).join('')}</ul></section>`;

  // ---- Goals ----
  const task = (g) => { const m = rules.measures.find((x) => x.id === g.measure); return m ? `${esc(m.name)} of ${value(m, g.atLeast)} or better in ${fmt.count(g.rounds, 'round', 'rounds')}` : g.wins ? 'Come first in any of the four in a round' : `Earn ${fmt.count(g.points, 'point', 'points')} this season`; };
  const goal = (g) => { const p = progressOf(g, rounds); return `<li data-done="${p.done}"><div><b>${esc(g.name)}</b><span>${task(g)}</span></div><div class="season-got"><b>${p.done ? `${icon('check')}Done` : `${fmt.whole(p.have)} of ${fmt.whole(p.need)}`}</b></div><span class="season-bar" style="--part:${p.have / p.need}"></span></li>`; };
  const goals = `<section class="card">${head('Season Goals', `${fmt.whole(rules.goalsEach)} to aim for, new every season.`)}<ul class="season-list">${goalsIn(world, season.number).map(goal).join('')}</ul></section>`;

  // ---- Champions ----
  const past = [...save.ladder?.past ?? []].reverse(), trophy = (x) => x.place !== null && x.place <= rules.trophies;
  const old = (x) => `<li><div><b>${seasonName(world, x.season)}</b><span>Season ${fmt.whole(x.season)}</span></div><div>${x.top.length ? who(x.top[0].airline) : ''}<span>Champion, ${points(x.top[0]?.points ?? 0)}</span></div><div class="season-got"><b>${trophy(x) ? icon('trophy') : ''}${x.place === null ? 'Not Placed' : `Place ${fmt.whole(x.place)}`}</b><span>${x.place === null ? '' : `of ${fmt.count(x.airlines, 'Airline', 'Airlines')}, `}${fmt.count(x.goals.length, 'Goal', 'Goals')} Met</span></div></li>`;
  const champions = `<section class="card">${head('Champions', `Finish in the top ${fmt.whole(rules.trophies)} for a trophy.`)}${past.length ? `<ul class="season-list season-past">${past.map(old).join('')}</ul>` : empty('Nobody Has Won Yet', `The first champion you see here is decided on ${date((before || on ? season.ends : season.next + rules.weeks * WEEK.length) + (real ? rules.closes.days : 0))}.`)}</section>`;

  root.innerHTML = `<div class="page">${pageHead('Season', 'Race the other airlines for points each week. Your airline, aircraft and money carry on to the next season.')}${banner}${other}${works}<div class="pair season-pair">${table.length ? `${ladder}<div class="season-side">${measures}${goals}</div>` : `<div class="season-side">${ladder}${goals}</div>${measures}`}</div>${champions}</div>`;
  const fold = root.querySelector('[data-how]'); fold.ontoggle = () => { unfolded = fold.open; };
}

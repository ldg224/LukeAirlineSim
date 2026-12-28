// The story an airline in the new world is told: the first News, the first message, and three later stories that wait until they really happen. The words are in data/great-reset.json.
// The later ones are noticed at midnight by sim/systems/great-reset.js, which keeps what they need in save.greatReset.told.
import { HOUR, localAt } from './clock.js';
import { airlineOf } from './airlines.js';
import { airportOf } from './demand.js';
import { typeFacts } from './fleet.js';
import { distanceKm } from './geo.js';
import { isLiving } from './living.js';
import { inShared } from './living-skies.js';
import { newAirlines, withA } from './living-news.js';

const WORD = /\{(\w+)\}/g;
const fill = (text, words) => text.replace(WORD, (_, key) => words[key]);
// Each paragraph with its words filled in. One with a word that has nothing to say is left out.
const written = (text, words) => text.filter((t) => [...t.matchAll(WORD)].every(([, key]) => words[key])).map((t) => fill(t, words));

// What people call the closed airline the player used to work for: the nearest one to home, first in the same country. Null for an airline based in Asia, where none of the ten was.
export function oldJob(world, iata) {
  const home = airportOf(world, iata), { airlines } = world.oldAirlines; if (world.demand.overseas.asia.includes(home.country)) return null;
  const near = airlines.filter((x) => x.country === home.country), km = (x) => distanceKm(home, airportOf(world, x.home), world.astronomy);
  return (near.length ? near : airlines).reduce((best, x) => (km(x) < km(best) ? x : best)).short;
}

// ---- The first message, there from the moment the airline starts ----
export const firstMessage = (at) => ({ notes: [{ id: 1, at, system: 'greatReset', kind: 'welcome' }], nextNoteId: 1 });
// Where the others are real players, some of it is said differently.
const among = (world, save, text) => (inShared(save) ? text.map((t) => world.greatReset.withPlayers.swap.find(([start]) => t.startsWith(start))?.[1] ?? t) : text);
export function welcome(world, save) {
  const { title, from, page, text } = world.greatReset.message, home = save.airline.began ?? save.airline.home;
  return { title, from, page, text: written(among(world, save, text), { home: airportOf(world, home).city, old: oldJob(world, home) }).join('\n\n') };
}

// ---- News ----
// Whether the airline was there when it all began. A second airline of the player's joins the same world later, when this is old news.
export const wasThere = (world, save) => isLiving(save) && localAt(save.foundedAt, airportOf(world, save.airline.began ?? save.airline.home).zone).day <= save.living.began;
// What each later story says, from the facts kept when it happened.
const WORDS = {
  expensive: (world, { type, rent, listed, winner }, fmt) => ({ ...plane(world, type), rent: fmt.money(rent), listed: fmt.money(listed), winner: airlineOf(world, winner).name }),
  waiting: (world, { town, weeks }, fmt) => ({ town: airportOf(world, town).city, weeks: fmt.whole(weeks) }),
  back: (world, { type }) => plane(world, type),
};
export const KINDS = Object.keys(WORDS);
const plane = (world, type) => { const it = withA(typeFacts(world, type).name); return { plane: it, Plane: it[0].toUpperCase() + it.slice(1) }; };
// Every story so far, in the shape sim/newsroom.js gives its own.
export function resetStories(world, save, fmt) {
  if (!wasThere(world, save)) return []; const { desk, at, first, later } = world.greatReset, story = (id, when, { headline, text, photo }, words) => ({ id, at: when, airline: null, own: false, near: false, routes: [], desk, picture: { photo }, headline: fill(headline, words), text: written(among(world, save, text), words) });
  return [story('began', save.foundedAt, first, { airlines: newAirlines(world) }), ...save.greatReset.told.map((x) => story(`began:${x.kind}`, x.at + at * HOUR, later[x.kind], WORDS[x.kind](world, x.facts, fmt)))];
}

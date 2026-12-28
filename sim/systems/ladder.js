// Airline Seasons. The rules are in sim/ladder.js and every number in data/ladder.json.
import { airlineOf } from '../airlines.js';
import { isLiving } from '../living.js';
import { YOU } from '../living-skies.js';
import { fresh, ladderDay } from '../ladder.js';

const called = (world, save, id) => (id === YOU ? save.airline.name : airlineOf(world, id).name);
// The name of a season from its number.
const nameOf = (world, number) => world.ladder.seasons[(number - 1) % world.ladder.seasons.length].name;
const list = Array.isArray;

export const ladder = {
  data: ['ladder'],
  fill: (world, save, mine) => (mine ?? (isLiving(save) ? fresh() : undefined)),
  usable: (world, mine) => Number.isInteger(mine.season) && Number.isInteger(mine.scored) && list(mine.rounds) && mine.rounds.every((x) => Number.isInteger(x?.round) && list(x.rows)) && list(mine.past) && mine.past.every((x) => Number.isInteger(x?.season) && list(x.top) && list(x.goals)),
  copy: (mine) => ({ ...mine, rounds: [...mine.rounds], past: [...mine.past] }),
  daily(world, save, at, out) { if (isLiving(save) && save.ladder) ladderDay(world, save, out); },
  tells: {
    round: (world, save, note, fmt) => ({ title: `Round ${fmt.whole(note.round)} of ${nameOf(world, note.season)}`, text: `You earned ${fmt.count(note.points, 'point', 'points')} and are ${fmt.whole(note.place)} of ${fmt.whole(note.of)} on the ladder.`, page: 'season' }),
    champion: (world, save, note, fmt) => ({ title: note.airline === YOU ? `You Won ${nameOf(world, note.season)}` : `${called(world, save, note.airline)} Won ${nameOf(world, note.season)}`, text: `You finished ${fmt.whole(note.place)} of ${fmt.whole(note.of)} with ${fmt.count(note.points, 'point', 'points')}. Your airline carries on, and the next season starts with a clean ladder.`, page: 'season' }),
  },
};

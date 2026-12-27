// The airlines that run themselves. What this can plug into is listed at the top of sim/systems.js, and what they do is in sim/living.js.
export const living = {
  data: ['living'],
  usable: (world, mine) => Number.isInteger(mine.day) && Number.isInteger(mine.began) && [mine.gone, mine.moves, mine.table].every(Array.isArray) && [mine.airlines, mine.awake].every((x) => x && typeof x === 'object'),
};

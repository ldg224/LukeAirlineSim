// Freight. What this can plug into is listed at the top of sim/systems.js.
import { freightOn } from '../cargo.js';

export const cargo = {
  data: ['cargo'],
  // rates holds how many percent of its usual rate a route charges. Nothing means the usual rate.
  fill: (world, save, mine) => ({ rates: {}, ...mine }),
  usable: (world, mine) => Boolean(mine.rates) && Object.values(mine.rates).every((v) => Number.isFinite(v) && v >= world.cargo.rate.least && v <= world.cargo.rate.most),
  replaces: ['freight'],
  earns: (world, save, f, sold) => ({ freight: freightOn(world, save, f, sold).sales }),
  costs: (world, save, f, sold) => ({ ground: freightOn(world, save, f, sold).handling }),
};

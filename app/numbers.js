// Why a new flight can't have the number asked for, in words. found is from newNumberProblem in sim/network.js, or { why: 'same' } when two of them were given one number.
import { placeName } from './dom.js';
import { airportOf } from '../sim/demand.js';

export function numberWrong({ world, save }, { why, n, leg }) {
  const city = (iata) => placeName(airportOf(world, iata)), { lowest, highest } = world.flying.numbers;
  if (why === 'used') return `${save.airline.iata} ${n} is taken. It flies from ${city(leg.from)} to ${city(leg.to)}.`;
  return why === 'same' ? 'Each flight needs a number of its own.' : why === 'empty' ? 'That number is kept for flights without passengers.' : `Choose a number from ${lowest} to ${highest}.`;
}

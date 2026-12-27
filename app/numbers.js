// Why a new flight can't have the number asked for, in words. found is from newNumberProblem in sim/network.js, or { why: 'same' } when two of them were given one number.
import { placeName } from './dom.js';
import { airportOf } from '../sim/demand.js';

export function numberWrong({ world, save }, { why, n, leg }) {
  const city = (iata) => placeName(airportOf(world, iata)), { lowest, highest } = world.flying.numbers;
  if (why === 'used') return `${save.airline.iata} ${n} is taken. It flies from ${city(leg.from)} to ${city(leg.to)}.`;
  return why === 'same' ? 'Each flight needs a number of its own.' : why === 'empty' ? 'That number is kept for flights without passengers.' : `Choose a number from ${lowest} to ${highest}.`;
}

// Why a flight that already flies can't be given a number. The keys are what numberProblem in sim/network.js gives.
export const renumberWrong = ({ world, fmt }) => ({ range: `Use a whole number from ${fmt.whole(world.flying.numbers.lowest)} to ${world.flying.numbers.highest}.`, used: 'Another of your flights has that number.', empty: 'That number is kept for your empty flights.', flown: 'A flight with that number has already left today. Choose another, or try again tomorrow.' });

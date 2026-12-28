// The shortest time an aircraft needs on the ground between two flights, worked out from the jobs that have to be done.
import { HOUR } from './clock.js';

// Straight lines between [hours, value] points, and level outside them.
function along(x, points) {
  const i = points.findIndex(([at]) => x <= at);
  if (i < 1) return (i ? points.at(-1) : points[0])[1];
  const [[a, p], [b, q]] = [points[i - 1], points[i]];
  return p + ((q - p) * (x - a)) / (b - a);
}

// How many times as long a cabin takes to clean after a flight of so many hours as after a short one.
export function cleanTimesAfter({ numbers: n }, hours) { return along(hours, [[n.shortHours.value, 1], [n.longHours.value, n.cleanLong.value / n.cleanShort.value]]); }

// craft: { seats, aisles, passengerDoors, holdDoors }. flight: { hoursLanded, hoursNext, fuelKg, abroad, foodTimes }. foodTimes is how much is loaded compared with usual, and cleanTimes how long the cleaning takes beside that. offDoors and onDoors are how many doors people use, where that isn't the usual number.
// How long getting everyone off and the next people on takes with so many doors open.
export const boardMinutes = ({ numbers: n }, craft, doors) => (craft.seats / n.offPerQueue.value + craft.seats / n.onPerQueue.value) / (craft.aisles > 1 ? n.queuesOnTwoAisles.value : doors);
function jobMinutes(rules, craft, { hoursLanded, hoursNext, fuelKg, abroad, foodTimes = 1, cleanTimes = 1, offDoors = craft.passengerDoors, onDoors = craft.passengerDoors }) {
  const n = Object.fromEntries(Object.entries(rules.numbers).map(([name, x]) => [name, x.value])), people = craft.seats, wide = craft.aisles > 1, queues = (doors) => (wide ? n.queuesOnTwoAisles : doors);
  const bags = (people * n.bagsAPassenger) / craft.holdDoors, boxes = Math.ceil((people * n.bagsAPassenger) / n.bagsAContainer) / craft.holdDoors;
  const trolleys = people * along(hoursNext, [[n.shortHours, n.trolleysShort], [n.longHours, n.trolleysLong], [n.longestHours, n.trolleysLongest]]) * foodTimes;
  // A freighter has one loader for one aisle's width of deck and two for a wide one.
  const pallets = n.bagSetUp + (Math.ceil((craft.m3 ?? 0) / n.m3APallet) * n.minutesAPallet) / craft.aisles;
  return { freightOff: pallets, freightOn: pallets, shut: n.closeDoors, open: n.open, off: people / n.offPerQueue / queues(offDoors),
    clean: people * n.cleanShort * cleanTimesAfter(rules, hoursLanded) * cleanTimes,
    food: (trolleys * n.minutesATrolley) / (wide ? n.trucksOnTwoAisles : 1),
    fuel: fuelKg ? n.fuelSetUp + fuelKg / n.fuelKgALitre / (n.fuelPerAisle * craft.aisles) : 0,
    water: n.waterSetUp + people * n.waterAndToilets,
    bagsOff: n.bagSetUp + (wide ? boxes * n.containerOff : bags / n.bagsOff), bagsOn: n.bagSetUp + (wide ? boxes * n.containerOn : bags / n.bagsOn),
    on: people / n.onPerQueue / queues(onDoors), close: (wide ? n.headCountTwoAisles : n.headCountOneAisle) + n.closeDoors,
    leave: n.leave + (abroad ? n.overseasExtra : 0) };
}

// When each job starts and how long it takes, in minutes. main marks the slowest chain, which sets the time.
export function groundJobs(rules, craft, flight) {
  const takes = jobMinutes(rules, craft, flight), done = new Map();
  const list = craft.freight ? rules.freightJobs : rules.jobs; for (const { id, name, after } of list) {
    const last = after.map((x) => done.get(x)).reduce((most, x) => (!most || x.ends > most.ends ? x : most), null), from = last?.ends ?? 0;
    done.set(id, { id, name, from, ends: from + takes[id], long: takes[id], last, main: false });
  }
  for (let job = done.get(list.at(-1).id); job; job = job.last) job.main = true;
  return { exact: done.get(list.at(-1).id).ends, jobs: [...done.values()].map(({ id, name, from, long, main }) => ({ id, name, from, long, main })) };
}

// The same, for one aircraft between two flights of known length. Rounded up, so timetables keep to tidy times.
export function groundTime(world, craft, landed, next, foodTimes, cleanTimes, offDoors, onDoors) {
  const { exact, jobs } = groundJobs(world.turnaround, craft, { hoursLanded: landed.ms / HOUR, hoursNext: next.ms / HOUR, fuelKg: fuelFor(world, craft, next.km), abroad: landed.abroad || next.abroad, foodTimes, cleanTimes, offDoors, onDoors }), step = world.flying.stepMinutes;
  return { minutes: Math.ceil(exact / step) * step, jobs };
}
export const fuelFor = (world, craft, km) => craft.fuelKgPerKm * (km + world.aircraftRunning.fuelExtraKm);

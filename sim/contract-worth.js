// What a contract is likely to be worth to each side, before anyone signs it (sim/agreements.js). Always an estimate: it goes by a usual aircraft of the type, not by one of either airline's.
import { rentOf, valueOf } from './aircraft-market.js';
import { airportOf, headCharges, isAbroad, marketFor, routeId } from './demand.js';
import { flightOn, kindOf, routeCalled, weeklyFor } from './living-costs.js';
import { costOf } from './living-skies.js';
import { feeOf, routesOf } from './agreements.js';

// cost is what one flight takes, before rent and staff. left is what the operator has left each week once the rent, wages and checks of as many aircraft as it needs are paid, if they fly nothing else. rent is a week's for one of them, when it is known. full is how much of the seats have to be sold at the usual fare to pay the fee, and more than 1 when all of them aren't enough.
// A network is worked out as if every route got as many flights.
export function worthOf(world, { type, seats, flights, ...terms }, at, known) {
  const { years, hoursAWeek } = world.agreements.worth, all = routesOf(terms), fee = feeOf(terms), kind = kindOf(world, { type, came: world.cabin.starts.find((s) => s.aircraft === type).id, engines: { built: at } }), mean = (value) => all.reduce((sum, x) => sum + value(x), 0) / all.length;
  const called = ({ route }) => routeCalled(world, routeId(...route)), direct = mean((x) => costOf(world, kind, called(x), at, at, world.service.usual)), hours = mean((x) => flightOn(world, kind, called(x)).hours), n = 2 * flights, week = weeklyFor(world, kind, n * hours, n, years), planes = Math.ceil((n * hours) / hoursAWeek), rent = known ?? rentOf(world, type, valueOf(world, type, years), years);
  const each = mean(({ route }) => { const ends = route.map((x) => airportOf(world, x)), market = marketFor(world, ...ends), abroad = isAbroad(world, ...ends); return ends.reduce((sum, a) => sum + market.fare(a, at) - headCharges(world, a, abroad, at), 0) / ends.length; });
  return { cost: Math.round(direct), left: Math.round(n * (fee - direct) - planes * rent - week.wages - week.checks), full: each > 0 ? fee / each / seats : Infinity };
}

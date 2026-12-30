// What a contract is likely to be worth to each side, before anyone signs it (sim/agreements.js). Always an estimate: it goes by a usual aircraft of the type, not by one of either airline's.
import { rentOf, valueOf } from './aircraft-market.js';
import { airportOf, headCharges, isAbroad, marketFor, routeId } from './demand.js';
import { flightOn, kindOf, routeCalled, weeklyFor } from './living-costs.js';
import { costOf } from './living-skies.js';

// cost is what one flight takes, before rent and staff. left is what the operator has left each week once the rent, wages and checks of as many aircraft as it needs are paid, if they fly nothing else. rent is a week's for one of them, when it is known. full is how much of the seats have to be sold at the usual fare to pay the fee, and more than 1 when all of them aren't enough.
export function worthOf(world, { route, type, seats, fee, flights }, at, known) {
  const { years, hoursAWeek } = world.agreements.worth, ends = route.map((x) => airportOf(world, x)), r = routeCalled(world, routeId(...route)), kind = kindOf(world, { type, came: world.cabin.starts.find((s) => s.aircraft === type).id, engines: { built: at } }), { hours } = flightOn(world, kind, r);
  const direct = costOf(world, kind, r, at, at, world.service.usual), n = 2 * flights, week = weeklyFor(world, kind, n * hours, n, years), planes = Math.ceil((n * hours) / hoursAWeek), rent = known ?? rentOf(world, type, valueOf(world, type, years), years);
  const market = marketFor(world, ...ends), abroad = isAbroad(world, ...ends), each = ends.reduce((sum, a) => sum + market.fare(a, at) - headCharges(world, a, abroad, at), 0) / ends.length; return { cost: Math.round(direct), left: Math.round(n * (fee - direct) - planes * rent - week.wages - week.checks), full: each > 0 ? fee / each / seats : Infinity };
}

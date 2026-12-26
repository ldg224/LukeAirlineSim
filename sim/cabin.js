// Cabin design: where every seat goes, what it costs and how it feels.
export const find = (list, id) => {
  const hit = list.find((x) => x.id === id);
  if (!hit) throw new Error(`Unknown item: ${id}`);
  return hit;
};
const sum = (list) => list.reduce((total, n) => total + n, 0);
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const seatsAcross = (layout) => sum(layout.letters.map((group) => group.length));

// Straight lines between [input, output] points, flat beyond the ends.
export function curve(points, x) {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1], [x1, y1] = points[i];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return points[points.length - 1][1];
}

// True when nobody has to pass a neighbour: one seat at each window, and no more than two between aisles.
const everyoneByAisle = ({ letters }) => letters.every((group, i) => group.length <= (i === 0 || i === letters.length - 1 ? 1 : 2));
// Seats across that leave the aisle clear. A seat made only for bigger or smaller aircraft has none here.
export function layoutsFor(seat, aircraft, catalog) {
  if (seat.forBody && !seat.forBody.includes(aircraft.body)) return [];
  return catalog.layouts.filter((l) => l.letters.length === aircraft.aisles + 1 && (!seat.directAisle || everyoneByAisle(l))
    && seatsAcross(l) * seat.installedWidthM + aircraft.aisles * aircraft.minAisleM <= aircraft.cabinWidthM);
}

function seatsInRow(layout, seat, aircraft) {
  const width = seatsAcross(layout) * seat.installedWidthM;
  const aisle = (aircraft.cabinWidthM - width) / aircraft.aisles;
  const out = [];
  let y = 0;
  layout.letters.forEach((group, g) => {
    [...group].forEach((letter, i) => {
      const window = (g === 0 && i === 0) || (g === layout.letters.length - 1 && i === group.length - 1);
      const aisleSeat = (g > 0 && i === 0) || (g < layout.letters.length - 1 && i === group.length - 1);
      out.push({ letter, yM: y, place: window ? 'Window' : aisleSeat ? 'Aisle' : 'Middle' });
      y += seat.installedWidthM;
    });
    y += aisle;
  });
  return out;
}

// The food, toilet and wardrobe spaces made for this aircraft.
export const spacesFor = (list, aircraft) => list.filter((x) => !x.for || x.for.includes(aircraft.id));

// The seats a class can have on this aircraft, lowest price first, and the classes with at least one. keep is the seat a design already has: it stays on offer even when it is no longer sold.
export const seatsFor = (classId, aircraft, catalog, keep = null) => catalog.seats.filter((s) => s.id === keep || (!s.plain && s.classes.includes(classId) && layoutsFor(s, aircraft, catalog).length)).sort((a, b) => a.price - b.price);
export const classesFor = (aircraft, catalog, keep = null) => catalog.classes.filter((c) => c.id === keep || seatsFor(c.id, aircraft, catalog).length);

// One deck of an aircraft, as an aircraft of its own. The upper deck of a two-deck aircraft has its own size, doors and spaces.
export const deckOf = (aircraft, deck = 0) => (deck ? { ...aircraft, ...aircraft.upper, id: `${aircraft.id}-upper`, main: aircraft } : aircraft);
export const decksOf = (aircraft) => (aircraft.upper ? [0, 1] : [0]);
// What stands at the front and back of a deck, and between two of its cabins.
export const endsOf = (design, deck = 0) => (deck ? design.upper : design);
const spacesOf = (design, catalog) => [design, ...(design.upper ? [design.upper] : [])].flatMap((d) => [find(catalog.front, d.front), find(catalog.rear, d.rear)]).concat(design.cabins.filter((c, i) => c.before && firstOn(design, i) !== i).map((c) => find(catalog.between, c.before)));
const firstOn = (design, i) => design.cabins.findIndex((c) => (c.deck ?? 0) === (design.cabins[i].deck ?? 0));

export function planCabin(design, aircraft, catalog) {
  const rows = [], cabins = [], dividers = [], middles = [], problems = [], decks = [];
  for (const deck of decksOf(aircraft)) {
    const craft = deckOf(aircraft, deck), ends = endsOf(design, deck); if (!ends) { decks.push({ deck, craft, front: null, rear: null, rearStartM: craft.cabinLengthM, freeM: 0 }); continue; }
    const front = find(catalog.front, ends.front), rear = find(catalog.rear, ends.rear); let x = front.lengthM, number = deck ? catalog.upperFirstRow : 1, before = false;
    design.cabins.forEach((cabin, index) => {
      if ((cabin.deck ?? 0) !== deck) return;
      const seat = find(catalog.seats, cabin.seat), layout = find(catalog.layouts, cabin.layout), space = before && cabin.before ? find(catalog.between, cabin.before) : null;
      if (space) { middles.push({ deck, cabin: index, startM: x, space }); x += space.lengthM; } else if (before) { dividers.push({ deck, xM: x + catalog.dividerM / 2 }); x += catalog.dividerM; }
      before = true; const startM = x, places = seatsInRow(layout, seat, craft);
      for (let r = 0; r < cabin.rows; r++) {
        const exit = craft.exits.some((e) => e.atM >= x && e.atM < x + cabin.pitchM), pitchM = exit ? Math.max(cabin.pitchM, craft.exitRowPitchM) : cabin.pitchM;
        rows.push({ cabin: index, deck, number: number++, xM: x, pitchM, exit, seats: places }); x += pitchM;
      }
      cabins[index] = { startM, endM: x, seats: cabin.rows * places.length, seat, layout, deck };
      if (!layoutsFor(seat, craft, catalog).some((l) => l.id === cabin.layout)) problems.push({ kind: 'width', cabin: index });
    });
    const rearStartM = craft.cabinLengthM - rear.lengthM, freeM = rearStartM - x; if (freeM < -catalog.pitchStepM / 2) problems.unshift({ kind: 'length', byM: -freeM, deck });
    decks.push({ deck, craft, front, rear, rearStartM, freeM });
  }
  const seats = sum(cabins.map((c) => c.seats)), spaces = spacesOf(design, catalog), total = (key) => sum(spaces.map((x) => x[key]));
  if (seats > aircraft.maxSeats) problems.push({ kind: 'seats', by: seats - aircraft.maxSeats });
  if (seats === 0) problems.push({ kind: 'empty' });
  return { rows, cabins, dividers, middles, decks, freeM: Math.min(...decks.map((d) => d.freeM)), seats, crew: Math.ceil(seats / catalog.seatsPerCrew), problems, wardrobe: spaces.some((x) => x.wardrobe),
    toilets: total('toilets'), meals: total('meals'), cost: costOf(design, cabins, spaces, catalog) };
}
// The price of every space in a design, by what it is, for working out what a refit has to build.
export const spacePrices = (design, catalog) => spacesOf(design, catalog).map((x) => ({ id: x.id, price: x.price }));

function costOf(design, cabins, spaces, catalog) {
  const perSeat = (list, key) => sum(design.cabins.map((c, i) => cabins[i].seats * find(list, c[key]).price));
  const lines = [
    { id: 'seats', name: 'Seats', amount: sum(cabins.map((c) => c.seats * c.seat.price)) },
    { id: 'equipment', name: 'Screens and Power', amount: perSeat(catalog.screens, 'screens') + perSeat(catalog.power, 'power') },
    { id: 'facilities', name: 'Toilets and Food Space', amount: sum(spaces.map((x) => x.price)) },
    { id: 'wifi', name: 'Wi-Fi', amount: find(catalog.wifi, design.wifi).price },
    { id: 'labour', name: 'Fitting', amount: catalog.fittingLabour.base + catalog.fittingLabour.perSeat * sum(cabins.map((c) => c.seats)) },
  ];
  return { lines, total: sum(lines.map((l) => l.amount)) };
}

// What makes one cabin comfortable, before the length of the flight is counted. null for a cabin with no seats.
function comfortParts(design, plan, catalog) {
  const rules = catalog.comfort;
  return design.cabins.map((cabin, i) => {
    const { seat, seats } = plan.cabins[i];
    if (!seats) return null;
    const cm = (cabin.pitchM - seat.standardPitchM) * catalog.cmPerM;
    return [
      { id: 'seat', name: 'Seat', value: seat.comfort - rules.neutral },
      { id: 'room', name: 'Legroom', value: cm * (cm < 0 ? rules.tighterPerCm : rules.roomierPerCm) },
      { id: 'screens', name: 'Screens', value: find(catalog.screens, cabin.screens).comfort },
      { id: 'power', name: 'Power Sockets', value: find(catalog.power, cabin.power).comfort },
      { id: 'wifi', name: 'Wi-Fi', value: find(catalog.wifi, design.wifi).comfort },
      { id: 'toilets', name: 'Toilets', value: curve(rules.seatsPerToilet, plan.toilets ? plan.seats / plan.toilets : Infinity) },
      { id: 'food', name: 'Food Space', value: curve(rules.mealCover, plan.meals / plan.seats) },
      { id: 'wardrobe', name: 'Wardrobe', value: plan.wardrobe && rules.wardrobe.classes.includes(cabin.class) ? rules.wardrobe.comfort : 0 },
    ];
  });
}
// Comfort out of 10 for each cabin, with every part that made it. Comfort counts for more the longer the flight.
export function rateCabins(design, plan, hours, catalog) {
  const rules = catalog.comfort, weight = rules.shortFlightWeight + (1 - rules.shortFlightWeight) * clamp(hours / rules.fullWeightHours, 0, 1);
  return comfortParts(design, plan, catalog).map((all) => {
    if (!all) return null;
    const parts = all.map((p) => ({ ...p, value: p.value * weight }));
    return { score: clamp(rules.neutral + sum(parts.map((p) => p.value)), rules.min, rules.max), parts };
  });
}
// How much better each cabin feels than a normal one of its class, in comfort points. Screens, wi-fi and food are left out, because the service rules count those.
export function feelOf(design, plan, catalog) {
  const { neutral, usual, countedInService } = catalog.comfort;
  return comfortParts(design, plan, catalog).map((all, i) => (all ? neutral + sum(all.filter((p) => !countedInService.includes(p.id)).map((p) => p.value)) - usual[design.cabins[i].class] : 0));
}

// How many more rows of this cabin would still fit.
export function rowsThatFit(design, index, aircraft, catalog) {
  const fits = (rows) => planCabin({ ...design, cabins: design.cabins.map((c, i) => (i === index ? { ...c, rows } : c)) }, aircraft, catalog)
    .problems.every((p) => (p.kind !== 'length' || p.deck !== (design.cabins[index].deck ?? 0)) && p.kind !== 'seats');
  let rows = 0;
  while (rows < catalog.maxRows && fits(rows + 1)) rows++;
  return rows;
}

// The same stretch of cabin with another seat in it: as many rows as go where the old ones were, so nothing else has to move.
export function withSeat(design, index, seatId, aircraft, catalog) {
  const was = design.cabins[index], craft = deckOf(aircraft, was.deck), seat = find(catalog.seats, seatId), fits = layoutsFor(seat, craft, catalog), across = Math.max(...fits.map(seatsAcross)); if (!fits.length) return null;
  const layout = fits.some((l) => l.id === was.layout) && seatsAcross(find(catalog.layouts, was.layout)) === across ? was.layout : fits.find((l) => seatsAcross(l) === across).id, next = { ...was, seat: seatId, layout, pitchM: seat.standardPitchM, rows: 0 }, old = planCabin(design, aircraft, catalog).cabins[index], room = old.endM - old.startM;
  const long = (rows) => { const c = planCabin({ ...design, cabins: design.cabins.map((x, i) => (i === index ? { ...next, rows } : x)) }, aircraft, catalog).cabins[index]; return c.endM - c.startM; };
  let rows = Math.min(catalog.maxRows, Math.floor(room / seat.standardPitchM + catalog.pitchStepM)); while (rows > 0 && long(rows) > room + catalog.pitchStepM / 2) rows--; return { ...next, rows };
}
// One inch more or less between rows: the design with it, and with fewer rows if they no longer fit. null when the seat can't go that far.
export function withInch(design, index, by, aircraft, catalog) {
  const c = design.cabins[index], seat = find(catalog.seats, c.seat), pitchM = Math.round(c.pitchM * catalog.cmPerM + by * catalog.cmPerInch) / catalog.cmPerM; if (pitchM > seat.maxPitchM + catalog.pitchStepM / 2 || pitchM < seat.minPitchM - catalog.pitchStepM / 2) return null;
  const next = { ...design, cabins: design.cabins.map((x, i) => (i === index ? { ...x, pitchM } : x)) }, room = rowsThatFit(next, index, aircraft, catalog); next.cabins[index].rows = by > 0 ? Math.min(c.rows, room) : Math.min(room, rowsThatFit(design, index, aircraft, catalog) <= c.rows ? room : c.rows); return next;
}

// Another toilet or food space at the front or rear of a deck (at is the deck), or before a cabin (at is the cabin). Rows that no longer fit are taken off the back of that deck.
export function withSpace(design, key, at, id, aircraft, catalog) {
  const next = structuredClone(design), deck = key === 'before' ? next.cabins[at].deck ?? 0 : at; if (key !== 'before') endsOf(next, deck)[key] = id; else if (id) next.cabins[at].before = id; else delete next.cabins[at].before;
  for (let i = next.cabins.length - 1; i >= 0; i--) if ((next.cabins[i].deck ?? 0) === deck && planCabin(next, aircraft, catalog).problems.some((p) => p.kind === 'length' && p.deck === deck)) next.cabins[i].rows = Math.min(next.cabins[i].rows, rowsThatFit(next, i, aircraft, catalog));
  return next;
}

// How well toilets and food space serve everyone on board. share is how full its bar should be.
export function serviceLevels(plan, catalog) {
  const rules = catalog.comfort, perToilet = plan.toilets ? plan.seats / plan.toilets : Infinity, cover = plan.seats ? plan.meals / plan.seats : 0;
  const enough = rules.seatsPerToilet.find(([, effect]) => effect === 0)[0];
  return {
    toilets: { perToilet, effect: curve(rules.seatsPerToilet, perToilet), share: clamp(enough / perToilet, 0, 1) },
    meals: { cover, effect: curve(rules.mealCover, cover), share: clamp(cover, 0, 1) },
  };
}

// A name no other design has: the same name with the next free number, cut to fit if it has to be.
export function freeName(name, taken, longest) {
  if (!taken.includes(name)) return name;
  const plain = name.replace(/ \d+$/, ''), stem = taken.includes(plain) ? plain : name;
  for (let n = 2; ; n++) {
    const end = ` ${n}`, letters = [...stem];
    while (letters.join('').trimEnd().length + end.length > longest) letters.pop();
    const next = letters.join('').trimEnd() + end;
    if (!taken.includes(next)) return next;
  }
}

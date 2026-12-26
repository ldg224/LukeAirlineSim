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

export function planCabin(design, aircraft, catalog) {
  const front = find(catalog.front, design.front), rear = find(catalog.rear, design.rear);
  const rows = [], cabins = [], dividers = [];
  let x = front.lengthM, number = 1;
  design.cabins.forEach((cabin, index) => {
    const seat = find(catalog.seats, cabin.seat), layout = find(catalog.layouts, cabin.layout);
    if (index > 0) { dividers.push(x + catalog.dividerM / 2); x += catalog.dividerM; }
    const startM = x;
    const places = seatsInRow(layout, seat, aircraft);
    for (let r = 0; r < cabin.rows; r++) {
      const roomy = Math.max(cabin.pitchM, aircraft.exitRowPitchM);
      const exit = aircraft.exits.some((e) => e.atM >= x && e.atM < x + cabin.pitchM);
      const pitchM = exit ? roomy : cabin.pitchM;
      rows.push({ cabin: index, number: number++, xM: x, pitchM, exit, seats: places });
      x += pitchM;
    }
    cabins.push({ startM, endM: x, seats: cabin.rows * places.length, seat, layout });
  });
  const roomM = aircraft.cabinLengthM - rear.lengthM;
  const seats = sum(cabins.map((c) => c.seats));
  const crew = Math.ceil(seats / catalog.seatsPerCrew);
  const freeM = roomM - x;
  const problems = [];
  if (freeM < -catalog.pitchStepM / 2) problems.push({ kind: 'length', byM: -freeM });
  if (seats > aircraft.maxSeats) problems.push({ kind: 'seats', by: seats - aircraft.maxSeats });
  if (seats === 0) problems.push({ kind: 'empty' });
  design.cabins.forEach((c, index) => {
    if (!layoutsFor(cabins[index].seat, aircraft, catalog).some((l) => l.id === c.layout)) problems.push({ kind: 'width', cabin: index });
  });
  return { front, rear, rows, cabins, dividers, rearStartM: roomM, freeM, seats, crew, problems,
    toilets: front.toilets + rear.toilets, meals: front.meals + rear.meals, cost: costOf(design, cabins, front, rear, catalog) };
}

function costOf(design, cabins, front, rear, catalog) {
  const perSeat = (list, key) => sum(design.cabins.map((c, i) => cabins[i].seats * find(list, c[key]).price));
  const lines = [
    { id: 'seats', name: 'Seats', amount: sum(cabins.map((c) => c.seats * c.seat.price)) },
    { id: 'equipment', name: 'Screens and Power', amount: perSeat(catalog.screens, 'screens') + perSeat(catalog.power, 'power') },
    { id: 'facilities', name: 'Toilets and Food Space', amount: front.price + rear.price },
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
      { id: 'wardrobe', name: 'Wardrobe', value: plan.front.wardrobe && rules.wardrobe.classes.includes(cabin.class) ? rules.wardrobe.comfort : 0 },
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
    .problems.every((p) => p.kind !== 'length' && p.kind !== 'seats');
  let rows = 0;
  while (rows < catalog.maxRows && fits(rows + 1)) rows++;
  return rows;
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

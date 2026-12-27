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

// A ready layout by its name. The earlier ones hold fewer or more seats than the one that took their place: they are never offered, and only aircraft that came with one still have it.
export const layoutCalled = (catalog, id) => [...catalog.starts, ...catalog.earlier].find((s) => s.id === id);

// The way in through each full-size door. A food space in the middle of a wide cabin leaves both sides clear, so only that may stand in line with one.
const waysIn = (craft) => craft.doors.map((d) => ({ from: d.atM, to: d.atM + d.widthM, side: d.side, beside: d.beside, across: craft.aisles === 1 })).sort((a, b) => a.from - b.from);
const sidesOf = (block) => (block.side === 'full' ? ['left', 'middle', 'right'] : [block.side]);
// The first doorway that something from one point to another would block. room is how much it may overlap by.
const blockedWay = (ways, side, from, to, room) => ways.find((w) => (side === 'middle' ? w.across : side === 'full' || !w.side || w.side === side) && Math.min(to, w.to) - Math.max(from, w.from) > room);

// Toilets and food space as they stand on this aircraft. Where the usual arrangement would block a door, each part goes just before or after it, as the makers do. startM is the front of the space, or endM the back of a rear one.
function standing(space, ways, catalog, { startM, endM }) {
  const from = startM ?? endM - space.lengthM, easy = catalog.pitchStepM / 2, usual = { ...space, startM: from }; if (!space.blocks.some((b) => blockedWay(ways, b.side, from + b.atM, from + b.atM + b.lengthM, easy))) return usual;
  const next = {}, forward = startM !== undefined, order = [...space.blocks].sort((a, b) => (forward ? a.atM - b.atM : b.atM + b.lengthM - a.atM - a.lengthM));
  const blocks = order.map((b) => {
    const sides = sidesOf(b); let at = forward ? Math.max(from + b.atM, ...sides.map((s) => next[s] ?? from)) : Math.min(...sides.map((s) => next[s] ?? from + b.atM + b.lengthM)) - b.lengthM;
    for (let way; (way = blockedWay(ways, b.side, at, at + b.lengthM, easy));) at = forward ? way.to : way.from - b.lengthM;
    // Behind the last door the big food space is at the very back, with room to work in front of it. The rest fills in from there.
    for (const s of ['left', 'middle', 'right']) if (sides.includes(s)) next[s] = forward ? at + b.lengthM : at - (b.side === 'full' && s === 'middle' ? catalog.doorways.workM : 0); else if (!forward) next[s] ??= endM;
    return { ...b, at };
  });
  const first = forward ? from : Math.min(...blocks.map((b) => b.at)), last = forward ? Math.max(from + space.lengthM, ...blocks.map((b) => b.at + b.lengthM)) : endM;
  return { ...space, startM: first, lengthM: last - first, blocks: blocks.map(({ at, ...b }) => ({ ...b, atM: at - first })) };
}

// One deck laid out. clear keeps every doorway free. Without it nothing moves out of the way of a door, as before doors counted.
function layDeck(design, deck, craft, ends, catalog, clear, exitRows = true) {
  const rows = [], cabins = [], dividers = [], middles = [], easy = catalog.pitchStepM / 2, all = clear ? waysIn(craft) : [], ways = all.filter((w) => !w.beside);
  const front = standing(find(catalog.front, ends.front), all, catalog, { startM: 0 }), rear = standing(find(catalog.rear, ends.rear), all, catalog, { endM: craft.cabinLengthM }), door = ways.findLast((w) => w.from < front.lengthM - easy);
  // The front space ends with its door, or with whatever stands behind it.
  let x = door ? Math.min(front.lengthM, Math.max(door.to, ...front.blocks.map((b) => b.atM + b.lengthM))) : front.lengthM, number = deck ? catalog.upperFirstRow : 1, before = false, rearStartM = rear.startM;
  // No row goes in the last bit of floor between a door and the rear space.
  for (let way; (way = ways.findLast((w) => w.from < rearStartM - easy && rearStartM - w.to < catalog.doorways.leastRowM));) rearStartM = way.from;
  const crossed = ways.filter((w) => w.from < rearStartM - easy);
  design.cabins.forEach((cabin, index) => {
    if ((cabin.deck ?? 0) !== deck) return;
    const seat = find(catalog.seats, cabin.seat), layout = find(catalog.layouts, cabin.layout), between = before && cabin.before ? find(catalog.between, cabin.before) : null;
    if (between) { const space = standing(between, all, catalog, { startM: x }); middles.push({ deck, cabin: index, startM: x, space }); x += space.lengthM; }
    else if (before) { for (let way; (way = blockedWay(all, 'full', x, x + catalog.dividerM, easy));) x = way.to; dividers.push({ deck, xM: x + catalog.dividerM / 2 }); x += catalog.dividerM; }
    before = true; const startM = x, places = seatsInRow(layout, seat, craft);
    // Legroom may reach into a doorway, but the seats start after it.
    const past = (pitchM) => { const gap = pitchM - seat.depthM; for (let way; (way = crossed.find((w) => Math.min(x + pitchM, w.to) - Math.max(x + gap, w.from) > easy));) x = way.to - gap; };
    for (let r = 0; r < cabin.rows; r++) {
      past(cabin.pitchM); const exit = exitRows && craft.exits.some((e) => e.atM >= x && e.atM < x + cabin.pitchM), pitchM = exit ? Math.max(cabin.pitchM, craft.exitRowPitchM) : cabin.pitchM; if (exit) past(pitchM);
      rows.push({ cabin: index, deck, number: number++, xM: x, pitchM, exit, seats: places }); x += pitchM;
    }
    cabins[index] = { startM, endM: x, seats: cabin.rows * places.length, seat, layout, deck };
  });
  return { rows, cabins, dividers, middles, deck: { deck, craft, front, rear, rearStartM, freeM: rearStartM - x } };
}

// The whole cabin. A design with doorsClear must leave every door free. One saved before that rule keeps all its seats: it is laid out clear of the doors when it fits that way, and just as it was when it doesn't (its deck then has blocked).
export function planCabin(design, aircraft, catalog) {
  const rows = [], cabins = [], dividers = [], middles = [], problems = [], decks = [], tooLong = (made) => made.deck.freeM < -catalog.pitchStepM / 2;
  for (const deck of decksOf(aircraft)) {
    const craft = deckOf(aircraft, deck), ends = endsOf(design, deck); if (!ends) { decks.push({ deck, craft, front: null, rear: null, rearStartM: craft.cabinLengthM, freeM: 0 }); continue; }
    let made = layDeck(design, deck, craft, ends, catalog, true);
    if (tooLong(made) && !design.doorsClear) { const old = [true, false].map((exitRows) => layDeck(design, deck, craft, ends, catalog, false, exitRows)), fits = old.find((x) => !tooLong(x)); made = fits ?? old[1]; if (fits) made.deck.blocked = true; }
    rows.push(...made.rows); dividers.push(...made.dividers); middles.push(...made.middles); decks.push(made.deck); made.cabins.forEach((c, i) => { cabins[i] = c; });
    if (tooLong(made)) problems.unshift({ kind: 'length', byM: -made.deck.freeM, deck });
    made.cabins.forEach((c, i) => { if (!layoutsFor(c.seat, craft, catalog).some((l) => l.id === c.layout.id)) problems.push({ kind: 'width', cabin: i }); });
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

// The same stretch of cabin with another seat in it: as many rows as go where the old ones were, so nothing else has to move. If that puts a later row beside an exit and the deck gets too long, it has fewer.
export function withSeat(design, index, seatId, aircraft, catalog) {
  const was = design.cabins[index], craft = deckOf(aircraft, was.deck), seat = find(catalog.seats, seatId), fits = layoutsFor(seat, craft, catalog), across = Math.max(...fits.map(seatsAcross)); if (!fits.length) return null;
  const layout = fits.some((l) => l.id === was.layout) && seatsAcross(find(catalog.layouts, was.layout)) === across ? was.layout : fits.find((l) => seatsAcross(l) === across).id, next = { ...was, seat: seatId, layout, pitchM: seat.standardPitchM, rows: 0 };
  const tooLong = (p) => p.problems.some((x) => x.kind === 'length' && x.deck === (was.deck ?? 0)), before = planCabin(design, aircraft, catalog), old = before.cabins[index], room = old.endM - old.startM;
  const goes = (rows) => { const p = planCabin({ ...design, cabins: design.cabins.map((x, i) => (i === index ? { ...next, rows } : x)) }, aircraft, catalog), c = p.cabins[index]; return c.endM - c.startM <= room + catalog.pitchStepM / 2 && (tooLong(before) || !tooLong(p)); };
  let rows = Math.min(catalog.maxRows, Math.floor(room / seat.standardPitchM + catalog.pitchStepM)); while (rows > 0 && !goes(rows)) rows--; return { ...next, rows };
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

// The spare room shared out: the rows move apart a centimetre at a time until the room is used, or they are as far apart as an airline would have them. Cabins of one class stay alike unless alone is set. Seats and spaces stay as they are.
export function shareRoom(design, aircraft, catalog, alone = false) {
  let next = design; const kindOf = (c) => (alone ? next.cabins.indexOf(c) : `${c.deck ?? 0} ${c.class} ${c.seat}`), kinds = new Map(design.cabins.map((c) => [kindOf(c), 0])), { widestRowsM, triesAhead } = catalog.spareRoom;
  const most = (c) => Math.min(find(catalog.seats, c.seat).maxPitchM, widestRowsM[c.class]) + catalog.pitchStepM / 2, fits = (d) => planCabin(d, aircraft, catalog).problems.every((p) => p.kind !== 'length');
  const wider = (kind, steps) => ({ ...next, cabins: next.cabins.map((c) => (kindOf(c) === kind ? { ...c, pitchM: Math.round((c.pitchM + steps * catalog.pitchStepM) * catalog.cmPerM) / catalog.cmPerM } : c)) });
  // Whichever kind of cabin has gained least goes next, and all of that kind go together. A step that only fails because a row lands beside an exit may fit a little further on.
  while (kinds.size) {
    const kind = [...kinds.keys()].reduce((best, k) => (kinds.get(k) < kinds.get(best) ? k : best)); let steps = 1, made = wider(kind, steps); const allowed = () => made.cabins.every((c, i) => kindOf(next.cabins[i]) !== kind || c.pitchM <= most(c));
    while (steps < triesAhead && allowed() && !fits(made)) made = wider(kind, ++steps);
    if (allowed() && fits(made)) { next = made; kinds.set(kind, kinds.get(kind) + steps); } else kinds.delete(kind);
  }
  return next;
}
// Neighbouring cabins that are the same in everything but where they stand, as one.
export const joined = (design) => ({ ...design, cabins: design.cabins.reduce((list, c) => { const last = list.at(-1), same = last && ['class', 'seat', 'layout', 'deck', 'screens', 'power'].every((key) => last[key] === c[key]); if (same) last.rows += c.rows; else list.push({ ...c }); return list; }, []) });
// Where one class is broken in two, the space between is moved to the nearest door, a few rows either way, wasting as little floor as it can. The class keeps its rows.
function atDoors(design, aircraft, catalog) {
  const away = (d, i) => { const { space, startM } = planCabin(d, aircraft, catalog).middles.find((m) => m.cabin === i), craft = deckOf(aircraft, d.cabins[i].deck); return Math.min(...[...craft.doors, ...craft.exits].map(({ atM }) => Math.max(0, startM - atM, atM - startM - space.lengthM))) - planCabin(d, aircraft, catalog).decks[d.cabins[i].deck ?? 0].freeM; };
  return design.cabins.reduce((d, c, i) => {
    if (!c.before || d.cabins[i - 1].seat !== c.seat || d.cabins[i - 1].class !== c.class) return d; const { least, move } = catalog.spareRoom.breakRows[deckOf(aircraft, c.deck).body]; let best = d;
    for (let by = -move; by <= move; by++) { const made = { ...d, cabins: d.cabins.map((x, k) => (k === i ? { ...x, rows: x.rows - by } : k === i - 1 ? { ...x, rows: x.rows + by } : x)) }; if (made.cabins[i].rows >= least && made.cabins[i - 1].rows >= least && planCabin(made, aircraft, catalog).problems.length === 0 && away(made, i) < away(best, i) - catalog.pitchStepM) best = made; }
    return best;
  }, design);
}
// An empty floor filled as an airline would, one step at a time until sharing out the rest uses it up: a long cabin broken in two by toilets and food space, at a door if one is near its middle, or a bigger rear food space. Every cabin keeps its seats.
export function fillFloor(design, aircraft, catalog) {
  const { mostEmptyM, breakRows, seatsPerToilet } = catalog.spareRoom, plan = (d) => planCabin(d, aircraft, catalog), free = (d, deck) => plan(d).decks[deck].freeM, over = (d) => plan(d).decks.some((x) => x.freeM > mostEmptyM); let next = design;
  // Moving a break to its door can free a little room, so what is left is shared again.
  const settled = (d) => { const once = atDoors(shareRoom(d, aircraft, catalog), aircraft, catalog), twice = shareRoom(once, aircraft, catalog); return over(twice) ? shareRoom(twice, aircraft, catalog, true) : twice; };
  for (const deck of decksOf(aircraft).filter((n) => endsOf(design, n))) {
    const craft = deckOf(aircraft, deck), rule = breakRows[craft.body], rears = spacesFor(catalog.rear, craft).sort((a, b) => a.lengthM - b.lengthM);
    const step = (d) => {
      const p = plan(d), index = d.cabins.reduce((best, c, i) => ((c.deck ?? 0) === deck && (best < 0 || c.rows > d.cabins[best].rows) ? i : best), -1), c = d.cabins[index], rear = find(catalog.rear, endsOf(d, deck).rear), fits = (x) => plan(x).decks[deck].freeM >= 0;
      if (rule && c?.rows >= rule.from && d.cabins.length < catalog.maxCabins) {
        const starts = p.rows.filter((r) => r.cabin === index).map((r) => r.xM), half = (p.cabins[index].startM + p.cabins[index].endM) / 2, doors = [...craft.doors, ...craft.exits].map((x) => x.atM).filter((x) => x > starts[rule.least] && x < starts[c.rows - rule.least]).sort((a, b) => Math.abs(a - half) - Math.abs(b - half));
        const more = p.seats > p.toilets * seatsPerToilet, spaces = spacesFor(catalog.between, craft).sort((a, b) => (more ? b.toilets - a.toilets : a.toilets - b.toilets) || b.lengthM - a.lengthM);
        for (const at of [...doors, half]) for (const space of spaces) { const rows = starts.reduce((best, x, k) => (Math.abs(x - at) < Math.abs(starts[best] - at) ? k : best), 0), made = { ...d, cabins: d.cabins.toSpliced(index, 1, { ...c, rows }, { ...c, rows: c.rows - rows, before: space.id }) }; if (fits(made)) return made; }
      }
      const longer = d.cabins.map((x, i) => [x, i]).filter(([x, i]) => x.before && (x.deck ?? 0) === deck && d.cabins[i - 1].seat === x.seat).map(([x, i]) => { const now = find(catalog.between, x.before).lengthM, [next] = spacesFor(catalog.between, craft).filter((b) => b.lengthM > now).sort((a, b) => a.lengthM - b.lengthM); return next && { ...d, cabins: d.cabins.with(i, { ...x, before: next.id }) }; }).find((x) => x && fits(x));
      const bigger = rears.find((x) => x.lengthM > rear.lengthM), made = bigger && (deck ? { ...d, upper: { ...d.upper, rear: bigger.id } } : { ...d, rear: bigger.id }); return made && fits(made) ? made : longer ?? null;
    };
    for (let made = free(next, deck) > mostEmptyM ? step(next) : null; made; made = free(settled(next), deck) > mostEmptyM ? step(next) : null) next = made;
  }
  return over(design) ? settled(next) : design;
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

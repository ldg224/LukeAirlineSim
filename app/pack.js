// A big airline's save would be more than a browser will keep, because every flight repeats the same names. Past a certain size, each long list is kept
// as rows, with the names once. A smaller save stays as it is, and so does every backup.
const LISTS = ['flights', 'ledger', 'days', 'months', 'dayTotals', 'cancelled', 'notes'], isGroup = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
// What isn't there is left out, as it is in plain letters: a row would bring it back as null, and an airline with that can't be opened. Every row is its shape, then its values. A shape is the list of names, with a name inside a group written as group.name. This runs on every flight at every save, so it makes nothing it doesn't keep.
function rowsOf(list) {
  const shapes = new Map(), rows = list.map((x) => {
    const row = [0]; let names = '';
    for (const key of Object.keys(x)) { const v = x[key]; if (v === undefined) continue; const inner = isGroup(v) ? Object.keys(v).filter((k) => v[k] !== undefined) : []; if (inner.length) for (const k of inner) { names += `,${key}.${k}`; row.push(v[k]); } else { names += `,${key}`; row.push(v); } }
    if (!shapes.has(names)) shapes.set(names, shapes.size); row[0] = shapes.get(names); return row;
  });
  return { names: [...shapes.keys()].map((x) => x.slice(1).split(',')), rows };
}
function listOf({ names, rows }) {
  const shapes = names.map((shape) => shape.map((name) => name.split('.')));
  return rows.map((row) => { const x = {}, shape = shapes[row[0]]; for (let i = 0; i < shape.length; i++) { const [key, inner] = shape[i]; if (inner === undefined) x[key] = row[i + 1]; else (x[key] ??= {})[inner] = row[i + 1]; } return x; });
}
// The other airlines' aircraft and routes are lists inside each airline, so each airline's name goes in front of its rows and every airline shares the same shapes. Trips are written as one word: SYD2 is two a day there.
const named = (airlines, key) => Object.entries(airlines).flatMap(([id, a]) => (key === 'planes' ? a.planes : Object.entries(a.routes).map(([route, x]) => ({ route, ...x }))).map((x) => ({ id, ...x })));
function livingIn(living) {
  const bare = Object.fromEntries(Object.entries(living.airlines).map(([id, { planes, routes, ...a }]) => [id, a]));
  return { ...living, airlines: bare, planes: rowsOf(named(living.airlines, 'planes').map((x) => ({ ...x, trips: x.trips.map((t) => `${t.to}${t.perDay}`).join() }))), routes: rowsOf(named(living.airlines, 'routes')), moves: rowsOf(living.moves), table: { weeks: living.table.map((t) => [t.week, t.places.length]), ...rowsOf(living.table.flatMap((t) => t.places)) } };
}
function livingOut({ planes, routes, moves, table, ...living }) {
  const places = listOf(table), weeks = table.weeks.map(([week, count]) => ({ week, places: places.splice(0, count) }));
  const airlines = Object.fromEntries(Object.entries(living.airlines).map(([id, a]) => [id, { ...a, planes: [], routes: {} }]));
  for (const { id, ...x } of listOf(planes)) airlines[id].planes.push({ ...x, trips: x.trips ? x.trips.split(',').map((t) => ({ to: t.match(/^\D+/)[0], perDay: Number(t.match(/\d+$/)[0]) })) : [] });
  for (const { id, route, ...x } of listOf(routes)) airlines[id].routes[route] = x; return { ...living, airlines, moves: listOf(moves), table: weeks };
}
let wasBig = false;
export function pack(save, fromLetters) {
  const lists = LISTS.filter((k) => save[k]), rows = () => JSON.stringify({ ...save, packed: lists, ...Object.fromEntries(lists.map((k) => [k, rowsOf(save[k])])), ...(save.living ? { living: livingIn(save.living) } : {}) });
  // An airline that was big last time nearly always still is. Rows are the shorter way for one, so if those are past the size, so is the plain one, and there is no need to write it out as well.
  if (wasBig) { const packed = rows(); if (packed.length >= fromLetters) return packed; }
  const plain = JSON.stringify(save); wasBig = plain.length >= fromLetters; return wasBig ? rows() : plain;
}
// Airlines packed before 28 December 2026 have null for the cabins of a flight with only one. Those are put right here, so they open again.
const mended = (flights) => { for (const f of flights ?? []) if (f.cabins === null) delete f.cabins; return flights; };
export function unpack(text) {
  const { packed, ...save } = JSON.parse(text); if (!packed) return save;
  const lists = Object.fromEntries(packed.map((k) => [k, listOf(save[k])])); mended(lists.flights); return { ...save, ...lists, ...(save.living ? { living: livingOut(save.living) } : {}) };
}

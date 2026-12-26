// A big airline's save would be more than a browser will keep, because every flight repeats the same names. Past a certain size, each long list is kept
// as rows, with the names once. A smaller save stays as it is, and so does every backup.
const LISTS = ['flights', 'ledger', 'days', 'months', 'dayTotals', 'cancelled', 'notes'], isGroup = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const flat = (x) => Object.entries(x).flatMap(([key, v]) => (isGroup(v) && Object.keys(v).length ? Object.entries(v).map(([k, w]) => [`${key}.${k}`, w]) : [[key, v]]));

function rowsOf(list) {
  const shapes = new Map(), rows = list.map((x) => { const all = flat(x), names = all.map(([key]) => key).join(); if (!shapes.has(names)) shapes.set(names, shapes.size); return [shapes.get(names), ...all.map(([, v]) => v)]; });
  return { names: [...shapes.keys()].map((x) => x.split(',')), rows };
}
const listOf = ({ names, rows }) => rows.map(([shape, ...values]) => {
  const x = {};
  names[shape].forEach((name, i) => { const [key, inner] = name.split('.'); if (inner === undefined) x[key] = values[i]; else (x[key] ??= {})[inner] = values[i]; });
  return x;
});
export function pack(save, fromLetters) {
  const plain = JSON.stringify(save); if (plain.length < fromLetters) return plain;
  return JSON.stringify({ ...save, packed: LISTS.filter((k) => save[k]), ...Object.fromEntries(LISTS.filter((k) => save[k]).map((k) => [k, rowsOf(save[k])])) });
}
export function unpack(text) {
  const { packed, ...save } = JSON.parse(text);
  return packed ? { ...save, ...Object.fromEntries(packed.map((k) => [k, listOf(save[k])])) } : save;
}

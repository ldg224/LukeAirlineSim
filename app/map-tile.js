// Reads one piece of the detailed map. The pieces are Mapbox Vector Tiles: layers of shapes, packed as protocol buffers.
// Numbers written 0x are that file format's own, not choices of ours.
const LAYERS = 0x3, NAME = 0x1, SHAPES = 0x2, KEYS = 0x3, VALUES = 0x4, ACROSS = 0x5, TAGS = 0x2, KIND = 0x3, DRAWING = 0x4;
export const POINT = 0x1, LINE = 0x2, AREA = 0x3;

// Goes through the fields of one message: on(field, value, end). A field with a length gives where it starts and ends.
function fields(bytes, from, to, on) {
  let at = from;
  const number = () => { let sum = 0, times = 1, b; do { b = bytes[at++]; sum += (b & 0x7f) * times; times *= 0x80; } while (b >= 0x80); return sum; };
  while (at < to) {
    const tag = number(), field = tag >>> 0x3, form = tag & 0x7;
    if (form === 0) on(field, number());
    else if (form === 0x2) { const long = number(), start = at; at += long; on(field, start, at); } else { const start = at; at += form === 0x1 ? 0x8 : 0x4; on(field, start, at); }
  }
}
// The next packed number, one after another.
function numbers(bytes, from, to) {
  let at = from;
  return { left: () => at < to, next() { let sum = 0, times = 1, b; do { b = bytes[at++]; sum += (b & 0x7f) * times; times *= 0x80; } while (b >= 0x80); return sum; } };
}
const letters = new TextDecoder(), signed = (n) => (n % 2 ? -(n + 1) / 2 : n / 2);

// each({ layer, across, kind, say, walk }) is told of every shape in the layers wanted. say(key) is what the shape says about itself, and walk(pen) draws it with moveTo, lineTo and closePath, in units of which across fit the piece.
export function readTile(bytes, wanted, each) {
  fields(bytes, 0, bytes.length, (field, start, end) => {
    if (field !== LAYERS) return;
    let layer = '', across = 0x1000; const shapes = [], keys = [], values = [], text = (a, b) => letters.decode(bytes.subarray(a, b));
    fields(bytes, start, end, (f, a, b) => { if (f === NAME) layer = text(a, b); else if (f === SHAPES) shapes.push(a, b); else if (f === KEYS) keys.push(text(a, b)); else if (f === VALUES) values.push([a, b]); else if (f === ACROSS) across = a; });
    if (!wanted.has(layer)) return;
    const known = new Map(), value = (n) => { if (!known.has(n)) { let v = null; fields(bytes, ...values[n], (f, a, b) => { v = f === 0x1 ? text(a, b) : b === undefined ? (f === 0x6 ? signed(a) : a) : new DataView(bytes.buffer, bytes.byteOffset + a, b - a)[b - a === 0x4 ? 'getFloat32' : 'getFloat64'](0, true); }); known.set(n, v); } return known.get(n); };
    for (let i = 0; i < shapes.length; i += 2) {
      let kind = 0, tags = null, drawing = null;
      fields(bytes, shapes[i], shapes[i + 1], (f, a, b) => { if (f === TAGS) tags = [a, b]; else if (f === KIND) kind = a; else if (f === DRAWING) drawing = [a, b]; });
      if (!drawing) continue;
      const say = (key) => { const want = keys.indexOf(key); if (want < 0 || !tags) return undefined; const n = numbers(bytes, ...tags); while (n.left()) { const k = n.next(), v = n.next(); if (k === want) return value(v); } return undefined; };
      each({ layer, across, kind, say, walk: (pen) => walk(numbers(bytes, ...drawing), pen) });
    }
  });
}
// A shape is a list of orders, each with how many times it is given: 1 moves the pen, 2 draws a line, 7 closes the shape. Every place is counted from the one before.
function walk(n, pen) {
  let x = 0, y = 0;
  while (n.left()) {
    const order = n.next(), what = order & 0x7, times = order >>> 0x3;
    if (what === 0x7) { pen.closePath(); continue; }
    for (let i = 0; i < times; i++) { x += signed(n.next()); y += signed(n.next()); if (what === 0x1) pen.moveTo(x, y); else pen.lineTo(x, y); }
  }
}

// A map that goes all the way round the world has no left or right end: every place is there again one whole turn further on. This says which copy of a place to use. On a map of one region each place is there once.
// x is across the game's own flat map, as projection in app/map.js gives it.
export function roundOf(map) {
  const degrees = 360, turn = (map.widthPx / (map.east - map.west)) * degrees, whole = map.east - map.west >= degrees;
  // The copy closest to mid.
  const near = (x, mid) => (whole ? x + Math.round((mid - x) / turn) * turn : x);
  return {
    turn, whole, near,
    // The same place, on the map itself.
    within: (x) => (whole ? ((x % turn) + turn) % turn : x),
    // Two places as the ends of one line: the second is moved, so the line takes the short way round.
    short: (a, b) => { const x = near(b.x, a.x); return x === b.x ? b : { ...b, x }; },
    // How far to move something that reaches from low to high for each time it can be seen between from and until.
    copies(low, high, from, until) { if (!whole) return high < from || low > until ? [] : [0]; const out = []; for (let n = Math.ceil((from - high) / turn); n <= Math.floor((until - low) / turn); n++) out.push(n * turn + 0); return out; },
    // Places moved so they lie as close together as they can: the widest gap between two of them is left outside.
    together(xs) {
      if (!whole || xs.length < 2) return xs; const all = xs.map((x) => ((x % turn) + turn) % turn), sorted = [...all].sort((a, b) => a - b); let widest = sorted[0] + turn - sorted.at(-1), first = sorted[0];
      sorted.forEach((x, i) => { if (i && x - sorted[i - 1] > widest) { widest = x - sorted[i - 1]; first = x; } }); return all.map((x) => (x < first ? x + turn : x));
    },
  };
}

// An aircraft seen from above with its nose to the right, for the maps. Made from its type's real length, wingspan, body and engines, in metres, so every type has its own shape. How the parts sit is in data/flight-map.json (drawing), as shares of the length or the wingspan.
const kept = new Map();

export function planeShape(world, id) {
  const drawing = world.flightMap.drawing, had = kept.get(id); if (had?.drawing === drawing) return had;
  const type = world.aircraftTypes.types.find((t) => t.id === id), { lengthM: long, wingspanM: span } = type, atTail = drawing.atTail.includes(id), props = type.body === 'turboprop', d = { ...drawing.bodies[type.body], ...(atTail && drawing.tailEngined) };
  const wide = world.aircraft.find((a) => a.id === id)?.bodyWidthM ?? long * drawing.body, half = wide / 2, nose = long / 2, tail = -nose, n = (v) => Number(v.toFixed(2)), at = (x, y) => `${n(x)} ${n(y)}`;
  // Both sides of anything are drawn in one go, the same way round, so parts lying over each other never cut holes.
  const both = (points) => `M${[...points, ...[...points].reverse().map(([x, y]) => [x, -y])].map(([x, y]) => at(x, y)).join('L')}Z`;
  const point = nose - wide * d.nose, narrows = tail + long * d.tailCone, end = half * d.tailEnd, body = `M${at(nose, 0)}C${at(nose, half * d.round)} ${at(point + wide * d.nose * d.round, half)} ${at(point, half)}L${at(narrows, half)}Q${at(narrows - long * d.tailCone * d.round, half)} ${at(tail, end)}L${at(tail, -end)}Q${at(narrows - long * d.tailCone * d.round, -half)} ${at(narrows, -half)}L${at(point, -half)}C${at(point + wide * d.nose * d.round, -half)} ${at(nose, -half * d.round)} ${at(nose, 0)}Z`;
  // A wing: its front edge leans back by lean, and its back edge breaks where the engines hang.
  const wing = (front, root, reach, tip, lean, bend) => both([[front, 0], [front - reach * lean, reach], [front - reach * lean - root * tip, reach], ...(bend ? [[front - root - reach * d.bendAt * lean * d.bendBack, reach * d.bendAt]] : []), [front - root, 0]]);
  const front = nose - long * d.wingAt, root = span * d.wingRoot, wings = wing(front, root, span / 2, d.wingTip, d.lean, !props), tailplane = wing(tail + long * d.tailAt + span * d.tailRoot, span * d.tailRoot, (span * d.tailSpan) / 2, d.tailTip, d.lean, false);
  // Engines, out from the middle. An odd one is in the nose of a small aircraft and in the tail of a big one.
  const count = parseInt(type.engines, 10), pairs = Math.floor(count / 2), size = span * d.engine, parts = [], pod = (x, y, l, w) => parts.push(...(y ? [y, -y] : [0]).map((s) => `M${at(x, s - w / 2)}L${at(x - l * d.podBack, s - (w / 2) * d.podEnd)}L${at(x - l * d.podBack, s + (w / 2) * d.podEnd)}L${at(x, s + w / 2)}Q${at(x + l * d.podNose, s)} ${at(x, s - w / 2)}Z`));
  const disc = (x, y) => parts.push(...(y ? [y, -y] : [0]).map((s) => `M${at(x, s - span * d.blade)}L${at(x - span * d.bladeWide, s - span * d.blade)}L${at(x - span * d.bladeWide, s + span * d.blade)}L${at(x, s + span * d.blade)}Z`));
  for (let i = 0; i < pairs; i++) {
    if (atTail) { pod(tail + long * d.podAt, half + size / 2, size * d.podLong, size); continue; }
    const y = (span / 2) * d.engines[pairs - 1][i], x = front - y * d.lean + size * d.podAhead; pod(x, y, size * d.podLong, size); if (props) disc(x + size * d.podNose, y);
  }
  if (count % 2) { if (count === 1) disc(nose, 0); else pod(tail + size * d.podLong, 0, size * d.podLong, size); }
  const shape = { drawing, id, path: [wings, tailplane, ...parts, body].join(''), lines: `${body}M${at(tail + long * d.tailCone * d.fin, 0)}L${at(tail, 0)}`, half: Math.max(long, span) / 2, longM: Math.max(long, span) };
  kept.set(id, shape); return shape;
}

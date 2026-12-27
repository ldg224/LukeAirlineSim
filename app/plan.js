// Draws a cabin from above, to scale, from the plan worked out in sim/cabin.js.
import { esc } from './dom.js';

export function drawPlan(plan, design, aircraft, catalog, drawing, options = {}) {
  // A two-deck aircraft is drawn as two plans, with the main deck first.
  return plan.decks.filter((d) => d.front).map((d) => (plan.decks.length > 1 ? `<div class="plan-deck" style="--long:${d.craft.bodyLengthM / Math.max(...plan.decks.map((x) => x.craft.bodyLengthM))}"><b>${esc(catalog.deckNames[d.deck])}</b>${drawDeck(d, plan, design, catalog, drawing, { ...options, label: `${options.label ?? 'Seat plan'}, ${catalog.deckNames[d.deck]}` })}</div>` : drawDeck(d, plan, design, catalog, drawing, options))).join('');
}
function drawDeck({ deck, craft: aircraft, front, rear, freeM }, plan, design, catalog, drawing, { upright = false, selected = null, detail = true, label = 'Seat plan' } = {}) {
  const U = drawing.unitsPerM, n = (v) => (v * U).toFixed(1);
  const wall = (aircraft.bodyWidthM - aircraft.cabinWidthM) / 2;
  const L = aircraft.bodyLengthM, W = aircraft.bodyWidthM, M = drawing.marginM;
  // Along the aircraft is x, across it is y. Upright swaps the two for phones.
  const rect = (x, y, w, h, extra = '', round = 0) => (upright
    ? `<rect x="${n(y)}" y="${n(x)}" width="${n(h)}" height="${n(w)}" rx="${n(round)}" ${extra}`
    : `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(round)}" ${extra}`);
  const pt = (x, y) => (upright ? `${n(y)} ${n(x)}` : `${n(x)} ${n(y)}`);
  const inX = (x) => aircraft.cabinStartM + x, inY = (y) => wall + y;
  const tail = (W * (1 - aircraft.tailWidthShare)) / 2;
  const { noseM: N, tailM: T } = aircraft, half = W / 2, tip = half * aircraft.noseBlunt, bend = T * aircraft.tailBlunt;
  const hull = `M${pt(0, half)} C${pt(0, half - tip)} ${pt(N / 2, 0)} ${pt(N, 0)} L${pt(L - T, 0)} C${pt(L - T + bend, 0)} ${pt(L - bend / 2, tail)} ${pt(L, tail)} Q${pt(L + tail / 2 / 2, half)} ${pt(L, W - tail)} C${pt(L - bend / 2, W - tail)} ${pt(L - T + bend, W)} ${pt(L - T, W)} L${pt(N, W)} C${pt(N / 2, W)} ${pt(0, half + tip)} ${pt(0, half)}Z`;
  const out = [`<path class="hull" d="${hull}"/>`, rect(inX(0), wall, aircraft.cabinLengthM, aircraft.cabinWidthM, 'class="floor"/>'), `<path class="hull" style="fill:none" d="${hull}"/>`];

  const block = (b, zoneX) => {
    const y = b.side === 'right' ? aircraft.cabinWidthM - b.widthM : b.side === 'left' ? 0 : (aircraft.cabinWidthM - b.widthM) / 2;
    const name = catalog.blockNames[b.kind];
    const x = inX(zoneX + b.atM), size = Math.min(b.lengthM, b.widthM, drawing.iconM), cx = x + (b.lengthM - size) / 2, cy = inY(y) + (b.widthM - size) / 2;
    const mark = `<use href="assets/icons.svg#${esc(catalog.blockIcons[b.kind])}" x="${n(upright ? cy : cx)}" y="${n(upright ? cx : cy)}" width="${n(size)}" height="${n(size)}"/>`;
    return `<g class="block block-${esc(b.kind)}">${rect(x, inY(y), b.lengthM, b.widthM, `><title>${esc(name)}</title></rect>`, drawing.gapM * 2)}${detail ? mark : ''}</g>`;
  };
  out.push(...front.blocks.map((b) => block(b, 0)), ...rear.blocks.map((b) => block(b, rear.startM)), ...plan.middles.filter((m) => m.deck === deck).flatMap((m) => m.space.blocks.map((b) => block(b, m.startM))));
  plan.dividers.filter((d) => d.deck === deck).forEach((d) => out.push(rect(inX(d.xM), wall, drawing.armM, aircraft.cabinWidthM, 'class="divider"/>')));
  const openings = [...aircraft.doors.map((d) => [d, d.widthM, 'door', 'Door']), ...aircraft.exits.map((e) => [e, drawing.exitWidthM, 'exit', 'Overwing Exit'])];
  openings.forEach(([o, width, kind, name]) => [['left', 0], ['right', W - drawing.exitDepthM]].filter(([side]) => !o.side || o.side === side).forEach(([, y]) => out.push(rect(inX(o.atM), y, width, drawing.exitDepthM, `class="${kind}"><title>${name}</title></rect>`))));

  design.cabins.forEach((cabin, i) => {
    if ((cabin.deck ?? 0) !== deck) return;
    const type = catalog.classes.find((c) => c.id === cabin.class), { seat } = plan.cabins[i];
    const rows = plan.rows.filter((r) => r.cabin === i).map((row) => {
      const x = inX(row.xM + row.pitchM - seat.depthM);
      const seats = row.seats.map((s) => {
        const y = inY(s.yM) + drawing.armM, w = seat.installedWidthM - 2 * drawing.armM;
        const tip = detail ? `><title>${row.number}${s.letter}. ${esc(type.name)}, ${s.place.toLowerCase()}, ${Math.round(row.pitchM * catalog.cmPerM)} cm row spacing${row.exit ? ', exit row' : ''}</title></rect>` : '/>';
        return rect(x, y, seat.depthM, w, `class="seat"${tip}`, drawing.seatRoundM)
          + rect(x + seat.depthM * (1 - drawing.headrestShare), y, seat.depthM * drawing.headrestShare, w, 'class="headrest"/>', drawing.seatRoundM);
      }).join('');
      const middle = detail ? `<text ${upright ? `x="${n(W / 2)}" y="${n(x + seat.depthM / 2)}"` : `x="${n(x + seat.depthM / 2)}" y="${n(W / 2)}"`} font-size="${n(drawing.numberSizeM)}">${row.number}</text>` : '';
      return seats + middle;
    }).join('');
    out.push(`<g class="cabin${selected === i ? ' is-selected' : ''}" data-cabin="${i}" style="--c:var(--class-${esc(cabin.class)})">${rows}</g>`);
  });
  const overrun = Math.max(0, -freeM), box = [-M, -M, L + 2 * M + overrun, W + 2 * M].map(n);
  const view = upright ? [box[1], box[0], box[1 + 2], box[2]] : box;
  return `<svg class="plan${upright ? ' is-upright' : ''}" viewBox="${view.join(' ')}" role="img" aria-label="${esc(label)}">${out.join('')}</svg>`;
}
// One toilet and food space on its own, to scale, for choosing between them. No space is a dividing wall with floor either side. longestM keeps every choice at the same scale.
export function drawSpace(space, aircraft, catalog, drawing, longestM) {
  const n = (v) => (v * drawing.unitsPerM).toFixed(1), rect = (x, y, w, h, extra) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" ${extra}`, wide = aircraft.cabinWidthM;
  const parts = (space?.blocks ?? []).map((b) => { const y = b.side === 'right' ? wide - b.widthM : b.side === 'left' ? 0 : (wide - b.widthM) / 2, size = Math.min(b.lengthM, b.widthM, drawing.iconM); return `<g class="block block-${esc(b.kind)}">${rect(b.atM, y, b.lengthM, b.widthM, `rx="${n(drawing.gapM * 2)}"/>`)}<use href="assets/icons.svg#${esc(catalog.blockIcons[b.kind])}" x="${n(b.atM + (b.lengthM - size) / 2)}" y="${n(y + (b.widthM - size) / 2)}" width="${n(size)}" height="${n(size)}"/></g>`; }).join('');
  return `<svg class="plan cb-space" viewBox="0 0 ${n(longestM)} ${n(wide)}" aria-hidden="true">${rect(0, 0, space?.lengthM ?? longestM, wide, 'class="floor"/>')}${space ? parts : rect((longestM - drawing.armM) / 2, 0, drawing.armM, wide, 'class="divider"/>')}</svg>`;
}

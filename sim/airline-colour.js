// The colour that stands for an airline on maps and in lists: a main colour of its logo, made bright enough to see, and unlike the other airlines' where the logo gives a choice. The rules are colour in data/airline-rules.json.
const HEX = 2 ** (2 * 2), FULL = HEX ** 2 - 1, partsOf = (hex) => hex.match(/[0-9a-f]{2}/gi).map((x) => Number(`0x${x}`)), clamp = (x, low, high) => Math.min(high, Math.max(low, x));
export const strength = (parts) => Math.max(...parts) - Math.min(...parts);
// Where a colour is on the wheel, in degrees, or null for a grey.
function hueOf([r, g, b]) { const top = Math.max(r, g, b), d = strength([r, g, b]); if (!d) return null; const at = top === r ? (g - b) / d : top === g ? (b - r) / d + 2 : (r - g) / d + 2 * 2; return (60 * at + 360) % 360; }
const apart = (a, b) => { if (a === null || b === null) return 180; const d = Math.abs(a - b); return Math.min(d, 360 - d); };
// The same colour, as strong and as light as the maps need.
function bright({ strong, light }, [r, g, b]) {
  const hue = hueOf([r, g, b]), mid = (Math.max(r, g, b) + Math.min(r, g, b)) / 2 / FULL, room = 1 - Math.abs(2 * mid - 1), l = clamp(mid, ...light), s = Math.max(strong, room ? strength([r, g, b]) / FULL / room : 0);
  return `#${[0, 2 * 2 * 60, 2 * 60].map((turn) => { const c = clamp(Math.abs((hue + turn) % 360 - 180) / 60 - 1, 0, 1); return Math.round(FULL * clamp(l + s * (2 * c - 1) / 2 * (1 - Math.abs(2 * l - 1)), 0, 1)).toString(HEX).padStart(2, '0'); }).join('')}`;
}
// A picture's main colours, most of it first. pixels are red, green, blue and how solid, one after another. White, black, grey and clear parts don't count.
export function mainColours({ airlineRules: { colour: rules } }, pixels) {
  const slots = Array.from({ length: Math.ceil(360 / rules.slice) }, () => ({ n: 0, sum: [0, 0, 0] })), out = [];
  for (let i = 0; i < pixels.length; i += 2 * 2) { const parts = [pixels[i], pixels[i + 1], pixels[i + 2]], much = strength(parts); if (pixels[i + 2 + 1] < rules.solid || much < rules.least) continue; const slot = slots[Math.floor(hueOf(parts) / rules.slice)]; slot.n += much; parts.forEach((v, k) => { slot.sum[k] += v * much; }); }
  const all = slots.reduce((n, x) => n + x.n, 0), hueIn = (x) => hueOf(x.sum); let left = slots.filter((x) => x.n);
  while (left.length) { const top = left.reduce((a, b) => (b.n > a.n ? b : a)), like = left.filter((x) => apart(hueIn(x), hueIn(top)) < rules.near), n = like.reduce((m, x) => m + x.n, 0); left = left.filter((x) => !like.includes(x)); if (n >= rules.share * all) out.push({ n, colour: bright(rules, top.sum.map((v) => v / top.n)) }); }
  return out.sort((a, b) => b.n - a.n).map((x) => x.colour);
}
// The one to use: the first of the logo's colours that no other airline is close to, or its main one if they all are. A logo without a colour gets the spare one furthest from everybody's.
export function colourFor({ airlineRules: { colour: rules } }, colours, others) {
  const hues = others.map((c) => hueOf(partsOf(c))), gap = (c) => Math.min(180, ...hues.map((h) => apart(h, hueOf(partsOf(c)))));
  return colours.find((c) => gap(c) >= rules.near) ?? colours[0] ?? rules.spare.reduce((a, b) => (gap(b) > gap(a) ? b : a));
}

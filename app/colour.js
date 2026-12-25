// Turns the airline's own colour into shades that stay readable on every surface.
// The contrast formula's figures (WCAG 2.2) are in config/settings.json.
export function colourTools(rules) {
  const pair = 2, hex = rules.hexBase;
  const parse = (c) => [0, 1, 2].map((i) => Number.parseInt(c.slice(1 + i * pair, 1 + (i + 1) * pair), hex));
  const write = (rgb) => '#' + rgb.map((v) => Math.round(v).toString(hex).padStart(pair, '0')).join('');
  const light = (c) => parse(c).reduce((total, v, i) => {
    const s = v / rules.fullChannel;
    return total + rules.weights[i] * (s <= rules.linearBelow ? s / rules.linearDivide : ((s + rules.offset) / (1 + rules.offset)) ** rules.power);
  }, 0);
  const contrast = (a, b) => { const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x); return (hi + rules.floor) / (lo + rules.floor); };
  const mix = (a, b, share) => { const [p, q] = [parse(a), parse(b)]; return write(p.map((v, i) => v + (q[i] - v) * share)); };
  // Moves a colour towards white or black until it can be read on the background.
  const readable = (colour, background, white, black) => {
    const goal = contrast(white, background) > contrast(black, background) ? white : black;
    for (let share = 0; share < 1; share += rules.step) { const c = mix(colour, goal, share); if (contrast(c, background) >= rules.minimum) return c; }
    return goal;
  };
  return { contrast, readable };
}

export function applyAccent(colour, rules) {
  const root = document.documentElement;
  const token = (name) => getComputedStyle(root).getPropertyValue(name).trim();
  const { contrast, readable } = colourTools(rules);
  const [white, black] = [rules.white, token('--ocean-900')];
  root.style.setProperty('--accent', colour);
  root.style.setProperty('--accent-ink', contrast(white, colour) >= contrast(black, colour) ? white : black);
  root.style.setProperty('--accent-text', readable(colour, token('--panel'), white, black));
  root.style.setProperty('--accent-map', readable(colour, black, white, black));
}

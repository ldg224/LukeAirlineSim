// Big numbers in the game's own numerals, drawn to match the wordmark. The shapes are in assets/figures.json.
import { esc } from './dom.js';

export const drawFigures = (set) => (text, label = text) => {
  const letters = [...String(text)];
  if (letters.some((ch) => !set.glyphs[ch])) return `<b>${esc(text)}</b>`;
  let x = set.start;
  const drawn = letters.map((ch, i) => {
    const g = set.glyphs[ch], at = x - (i && g.back ? g.back : 0);
    x = at + g.step;
    return `<g transform="translate(${at} 0)">${['stroke', 'thin', 'fill'].filter((kind) => g[kind]).map((kind) => `<path class="${kind}" d="${g[kind]}"/>`).join('')}</g>`;
  }).join('');
  return `<svg class="figure" viewBox="0 ${set.top} ${x + set.after} ${set.height}" role="img" aria-label="${esc(label)}"><g transform="skewX(${set.leanDeg})">${drawn}</g></svg>`;
};

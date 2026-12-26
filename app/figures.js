// Big numbers: plain, upright and bold.
import { esc } from './dom.js';

export const drawFigures = () => (text, label = text) => `<b class="figure"${label === text ? '' : ` role="img" aria-label="${esc(label)}"`}>${esc(text)}</b>`;

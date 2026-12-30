// Finds each page's own file. A page is called the same thing in data/menu.json, in its address (#stations) and in app/views/ (stations.js),
// so making one never means changing this file or another page. A page's file has:
//   show(root, ctx, id, ...rest)  draws the page. #stations/SYD gives id 'SYD'. It may return a function that tidies up when the player leaves.
//   styles  names of its own files in styles/, if it has any: ['stations.tokens', 'stations']. Sizes and timings are named in the tokens file, colours always in tokens.css.
//   needs   names of data files only this page uses, such as ['gate-maps']. They arrive in world, as world.gateMaps.
import { read, camel } from './store.js';

const ready = new Map();
// A menu line can hold several pages as tabs: { page, name, tabs: [{ page, name }] }. A tab marked hidden can be opened and marks the line, and isn't listed anywhere.
export const linesIn = (items) => items.flatMap((x) => (x.holds ? linesIn(x.holds) : [x]));
export const pagesIn = (items) => linesIn(items).flatMap((x) => x.tabs ?? [x]);
export const isOn = (line, page) => (line.tabs ? line.tabs.some((x) => x.page === page) : line.page === page);
export const pageReady = (page) => ready.get(page);
const style = (name) => new Promise((done, failed) => {
  const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: globalThis.fileNow?.(`styles/${name}.css`) ?? `styles/${name}.css`, onload: done, onerror: () => { link.remove(); failed(new Error(`Could not load styles/${name}.css`)); } }); document.head.append(link);
});
export async function loadPage(world, page) {
  if (ready.has(page)) return;
  const file = await import(`./views/${page}.js`), missing = (file.needs ?? []).filter((name) => !(camel(name) in world));
  const [parts] = await Promise.all([Promise.all(missing.map((name) => read(`data/${name}.json`))), ...(file.styles ?? []).map(style)]);
  missing.forEach((name, i) => { world[camel(name)] = parts[i]; }); ready.set(page, file);
}

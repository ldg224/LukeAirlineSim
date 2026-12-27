// Lists in index.html every file the first page needs, so the browser asks for them all at once instead of finding them one after another.
// Run it after adding or removing files:   node tools/preload.mjs
// The game works without it, only slower to open.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), text = (path) => readFileSync(`${root}/${path}`, 'utf8'), START = '<!-- first files: written by tools/preload.mjs -->', END = '<!-- end of first files -->';
const code = new Set();
// Follows what a file always imports. What it imports only when needed (import()) is left out.
function follow(path) {
  if (code.has(path)) return; code.add(path);
  for (const [, from] of text(path).matchAll(/^\s*(?:import|export)\s[^;]*?from\s+'(\.[^']+)'/gm)) follow(posix.join(posix.dirname(path), from));
  for (const [, from] of text(path).matchAll(/^\s*import\s+'(\.[^']+)'/gm)) follow(posix.join(posix.dirname(path), from));
}

export async function firstFiles() {
  code.clear(); const settings = JSON.parse(text('config/settings.json')), { pagesIn } = await import(pathToFileURL(`${root}/app/pages.js`).href), first = pagesIn(JSON.parse(text('data/menu.json')))[0].page, view = `app/views/${first}.js`;
  // The player's airlines are asked for before anything else is ready (app/online/early.js), so what that needs comes first.
  follow('app/online/early.js'); const early = [...code]; follow('app/main.js'); follow(view);
  // What the world is made of is asked for by app/store.js, so it is run here with a stand-in for the browser's own fetch.
  const asked = [], real = globalThis.fetch; globalThis.fetch = async (path) => { asked.push(path); return { ok: true, json: async () => JSON.parse(text(path)) }; };
  try { await (await import(pathToFileURL(`${root}/app/store.js`).href)).loadWorld(); } finally { globalThis.fetch = real; }
  const page = await import(pathToFileURL(`${root}/${view}`).href), data = new Set([...asked, 'config/online.json', ...(page.needs ?? []).map((name) => `data/${name}.json`)]);
  return { early, code: [...code], data: [...data], styles: (page.styles ?? []).map((name) => `styles/${name}.css`), settings };
}
export const listed = (html) => [...html.slice(html.indexOf(START), html.indexOf(END)).matchAll(/href="([^"]+)"/g)].map(([, path]) => path);
export const missing = (paths) => paths.filter((path) => !existsSync(`${root}/${path}`));

async function write() {
  const { early, code: files, data, styles } = await firstFiles(), first = [...early, 'config/online.json'], one = (x) => (x.endsWith('.js') ? `<link rel="modulepreload" href="${x}">` : `<link rel="preload" as="fetch" crossorigin href="${x}">`), lines = [...first, ...[...files, ...data].filter((x) => !first.includes(x))].map(one).concat(styles.map((x) => `<link rel="preload" as="style" href="${x}">`)), html = text('index.html'), nl = html.includes('\r\n') ? '\r\n' : '\n';
  const block = [START, ...lines, END].join(nl), had = html.includes(START), next = had ? html.slice(0, html.indexOf(START)) + block + html.slice(html.indexOf(END) + END.length) : html.replace('<script type="module"', () => `${block}${nl}<script type="module"`);
  writeFileSync(`${root}/index.html`, next); console.log(`${files.length} code files, ${data.length} data files and ${styles.length} style files listed`);
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await write();

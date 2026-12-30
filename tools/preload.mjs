// Lists in index.html every file the first page needs, so the browser asks for them all at once instead of finding them one after another.
// It also writes the version of every file there, made from what is in it, so that a browser never mixes files from before an update with files from after it.
// Run it after any change, before publishing:   node tools/preload.mjs     tests/preload.test.js fails when it was forgotten.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), text = (path) => readFileSync(`${root}/${path}`, 'utf8'), START = '<!-- first files: written by tools/preload.mjs -->', END = '<!-- end of first files -->', LIST = '<!-- file versions: written by tools/preload.mjs -->', LIST_END = '<!-- end of file versions -->';
const plain = (path) => path.split('?')[0];
const code = new Set();
// Follows what a file always imports. What it imports only when needed (import()) is left out.
function follow(path) {
  if (code.has(path)) return; code.add(path);
  for (const [, from] of text(path).matchAll(/^\s*(?:import|export)\s[^;]*?from\s+'(\.[^']+)'/gm)) follow(posix.join(posix.dirname(path), plain(from)));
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
export const listed = (html) => [...html.slice(html.indexOf(START), html.indexOf(END)).matchAll(/href="([^"]+)"/g)].map(([, path]) => plain(path));
// The version of every file the game reads by name. Line ends differ from one computer to another, so they don't count.
const stamp = (words) => createHash('sha256').update(words.replaceAll('\r\n', '\n')).digest('hex').slice(0, 8);
export function versions() {
  const all = ['app', 'sim', 'config', 'data', 'styles'].flatMap((folder) => readdirSync(`${root}/${folder}`, { recursive: true }).map((x) => posix.join(folder, x.replaceAll('\\', '/')))).filter((x) => /\.(js|json|css)$/.test(x)).concat(JSON.parse(text('config/settings.json')).figures).sort();
  return Object.fromEntries(all.map((path) => [path, `${path}?v=${stamp(text(path))}`]));
}
// The map's helper runs on its own, where the list in index.html doesn't reach. So its files name the versions of the ones they import, the innermost first.
const HELPER = ['app/map-paint.js', 'app/map-helper.js', 'app/map-worker.js'];
export const helperFiles = HELPER, stampedHelper = (path) => text(path).replace(/^(import .* from '\.\/)([^'?]+)(?:\?v=\w+)?';/gm, (_, start, file) => `${start}${file}?v=${stamp(text(`app/${file}`))}';`);
const between = (html, from, to, lines, nl) => html.slice(0, html.indexOf(from)) + [from, ...lines, to].join(nl) + html.slice(html.indexOf(to) + to.length);
// index.html as it should be now.
export async function pageNow() {
  const { early, code: files, data, styles } = await firstFiles(), is = versions(), at = (x) => is[x] ?? x, first = [...early, 'config/online.json'], one = (x) => (x.endsWith('.js') ? `<link rel="modulepreload" href="${at(x)}">` : `<link rel="preload" as="fetch" crossorigin href="${at(x)}">`), html = text('index.html'), nl = html.includes('\r\n') ? '\r\n' : '\n';
  const lines = [...first, ...[...files, ...data].filter((x) => !first.includes(x))].map(one).concat(styles.map((x) => `<link rel="preload" as="style" href="${at(x)}">`)), map = ['<script type="importmap" id="versions">', '{"imports":{', Object.entries(is).map(([path, now]) => `"./${path}":"./${now}"`).join(`,${nl}`), '}}', '</script>'];
  const page = between(between(html, START, END, lines, nl), LIST, LIST_END, map, nl).replace(/(<link rel="stylesheet" href="|<script type="module" src=")([^"]+)"/g, (_, tag, path) => `${tag}${at(plain(path))}"`); return { page, files, data, styles };
}
export const missing = (paths) => paths.filter((path) => !existsSync(`${root}/${path}`));

async function write() {
  for (const path of HELPER) writeFileSync(`${root}/${path}`, stampedHelper(path));
  const { page, files, data, styles } = await pageNow(); writeFileSync(`${root}/index.html`, page); console.log(`${files.length} code files, ${data.length} data files and ${styles.length} style files listed`);
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await write();

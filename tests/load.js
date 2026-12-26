import { readFileSync, readdirSync } from 'node:fs';
const root = new URL('../', import.meta.url);
export const text = (path) => readFileSync(new URL(path, root), 'utf8');
export const json = (path) => JSON.parse(text(path));
export const files = (dir, ending) => readdirSync(new URL(dir, root), { recursive: true }).map((f) => dir + String(f).replaceAll('\\', '/')).filter((f) => f.endsWith(ending));
// Everything a save is checked against.
const camel = (name) => name.replace(/-(.)/g, (_, letter) => letter.toUpperCase());
export const world = Object.fromEntries(files('data/', '.json').filter((f) => !f.includes('sources/')).map((f) => { const name = f.slice('data/'.length, -'.json'.length); return [camel(name), json(f)]; }));

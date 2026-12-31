// A stand-in for the online store that several accounts can use at once, through the game's own cloud.js. It keeps the parts of config/firestore.rules that decide who may do what:
// only the owner changes a card or an airline, the first one in has a claim, nobody changes one, and removing something that isn't there is refused.
import { json } from './load.js';
import { makeCloud } from '../app/online/cloud.js';
import { allowedContract, changed } from './contract-rules.js';
import { allowedAlly, isAlly } from './alliance-rules.js';

export const rules = { ...json('config/online.json'), project: 'p', key: 'k' };
export function makeStore(start) {
  const docs = new Map(), store = { docs, at: start, reads: 0, down: false, asked: [] }; let clock = 0;
  const say = (status, body) => ({ ok: status < 400, status, json: async () => body }), no = (status, code) => say(code, { error: { code, status, message: 'no' } });
  const short = (name) => name.split('/documents/')[1], time = (ms) => new Date(ms).toISOString(), valueOf = (v) => v.timestampValue ?? v.stringValue;
  const allowed = (uid, w) => { const [kind, id] = short(w.delete ?? w.update.name).split('/'), had = docs.get(w.delete ?? w.update.name); if (kind === 'agreements') return allowedContract(uid, id, had, w, store.at + 1); const owns = (d) => new RegExp(`^${uid}-[0-9]+$`).test(d?.fields.by.stringValue); return ['airlines', 'players'].includes(kind) ? id === uid : w.delete ? owns(had) : !had && owns(w.update); };
  store.put = (path, fields, at = store.at) => docs.set(`projects/p/databases/(default)/documents/${path}`, { name: `projects/p/databases/(default)/documents/${path}`, fields: { ...fields, at: { timestampValue: time(at) } }, updateTime: `t${++clock}` });
  store.names = (kind) => [...docs.keys()].map(short).filter((x) => x.startsWith(`${kind}/`)).map((x) => x.slice(kind.length + 1)).sort();
  store.drop = (path) => docs.delete(`projects/p/databases/(default)/documents/${path}`);
  store.fetch = async (url, { body, headers }) => {
    if (store.down) throw new Error('offline'); if (url.startsWith(rules.addresses.tokens)) { const uid = body.get('refresh_token'); return say(200, { id_token: uid, refresh_token: uid, expires_in: '3600' }); }
    const uid = headers.Authorization.slice('Bearer '.length), sent = JSON.parse(body), what = url.split(':').at(-1), readTime = time(store.at); store.asked.push(what); await null;
    if (what === 'batchGet') { store.reads += sent.documents.length; return say(200, sent.documents.map((name) => (docs.has(name) ? { found: docs.get(name), readTime } : { missing: name, readTime }))); }
    if (what === 'runQuery') {
      const people = sent.structuredQuery.where?.fieldFilter; if (sent.structuredQuery.from[0].collectionId === 'agreements') { if (people?.value.stringValue !== uid || !(sent.structuredQuery.limit <= json('data/agreements.json').read)) return no('PERMISSION_DENIED', 403); const mine = [...docs.values()].filter((d) => short(d.name).startsWith('agreements/') && d.fields.people.arrayValue.values.some((x) => x.stringValue === uid)); store.reads += Math.max(1, mine.length); return say(200, mine.length ? mine.map((document) => ({ document, readTime })) : [{ readTime }]); }
      const { from, where, orderBy, limit } = sent.structuredQuery; if (!(limit <= (['players', 'alliances', 'members', 'invites'].includes(from[0].collectionId) ? 100 : 1000))) return no('PERMISSION_DENIED', 403);
      const tests = { EQUAL: (a, b) => a === b, GREATER_THAN: (a, b) => a > b, GREATER_THAN_OR_EQUAL: (a, b) => a >= b, LESS_THAN: (a, b) => a < b }, filters = (where?.compositeFilter?.filters ?? (where ? [where] : [])).map((x) => x.fieldFilter), [{ field, direction } = { field: null }] = orderBy ?? [];
      const found = [...docs.values()].filter((d) => short(d.name).split('/')[0] === from[0].collectionId && filters.every((f) => tests[f.op](valueOf(d.fields[f.field.fieldPath]), valueOf(f.value))));
      if (field) found.sort((a, b) => (valueOf(a.fields[field.fieldPath]) < valueOf(b.fields[field.fieldPath]) ? -1 : 1) * (direction === 'DESCENDING' ? -1 : 1)); const out = found.slice(0, limit); store.reads += Math.max(1, out.length); return say(200, out.length ? out.map((document) => ({ document, readTime })) : [{ readTime }]);
    }
    const allied = sent.writes.length > 0 && sent.writes.every((w) => isAlly(w.delete ?? w.update.name)); if (allied ? !allowedAlly(uid, sent.writes, docs, store.at + 1) : !sent.writes.every((w) => allowed(uid, w))) return no('PERMISSION_DENIED', 403);
    for (const w of sent.writes) if (w.currentDocument) { const had = docs.get(w.delete ?? w.update.name); if (w.currentDocument.exists === false ? had : had?.updateTime !== w.currentDocument.updateTime) return no('FAILED_PRECONDITION', 400); }
    const updateTime = `t${++clock}`; store.at += 1; for (const w of sent.writes) if (w.delete) docs.delete(w.delete); else if (allied || short(w.update.name).startsWith('agreements/')) docs.set(w.update.name, { name: w.update.name, updateTime, fields: changed(docs.get(w.update.name), w, store.at) }); else docs.set(w.update.name, { ...w.update, updateTime, fields: { ...w.update.fields, ...(w.updateTransforms && { at: { timestampValue: time(store.at) } }) } });
    return say(200, { writeResults: sent.writes.map(() => ({ updateTime })), commitTime: time(store.at) });
  };
  // One device of one account.
  store.device = (uid) => { const cloud = makeCloud({ rules, now: () => store.at }); cloud.use({ uid, refresh: uid, email: '' }); return cloud; };
  return store;
}

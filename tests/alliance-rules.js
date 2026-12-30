// The alliance part of config/firestore.rules, for the stand-ins for the online store. The real rules are tried with Google's own checker; this says the same in the game's own language.
import { json } from './load.js';
import { changed } from './contract-rules.js';
const DAY = 24 * 60 * 60 * 1000, { answerDays } = json('data/alliance-rules.json'), KINDS = ['alliances', 'allynames', 'members', 'invites'];
export const isAlly = (name) => KINDS.includes(name.split('/').at(-2));
const plainOf = (fields) => fields && Object.fromEntries(Object.entries(fields).map(([key, x]) => [key, x.stringValue ?? x.booleanValue ?? Date.parse(x.timestampValue)]));
// Whether one player may send these changes together. docs is a Map of what is there, by full name, and at the store's own time.
export function allowedAlly(uid, writes, docs, at) {
  const root = (writes[0].delete ?? writes[0].update.name).split('/').slice(0, -2).join('/'), after = new Map(docs); for (const w of writes) if (w.delete) after.delete(w.delete); else after.set(w.update.name, { fields: changed(docs.get(w.update.name), w, at) });
  const read = (from) => (kind, id) => plainOf(from.get(`${root}/${kind}/${id}`)?.fields), before = read(docs), then = read(after), owns = (x) => new RegExp(`^${uid}-[0-9]+$`).test(x ?? ''), isIn = (m, id) => m?.alliance === id && m.state === 'member';
  return writes.every((w) => {
    const [kind, id] = (w.delete ?? w.update.name).split('/').slice(-2), was = before(kind, id), d = w.delete ? null : then(kind, id), only = (...keys) => [...new Set([...Object.keys(was), ...Object.keys(d)])].every((key) => was[key] === d[key] || keys.includes(key)), has = (...keys) => Object.keys(d).every((key) => keys.includes(key)); if (d && d.at !== at) return false;
    if (kind === 'allynames') return w.delete ? owns(before('alliances', was?.alliance)?.leader) : !was && owns(then('alliances', d.alliance)?.leader);
    if (kind === 'alliances') {
      if (!d) return false; const leads = isIn(then('members', d.leader), id) && then('allynames', `code-${d.code}`)?.alliance === id; if (!was) return owns(id) && d.state === 'open' && d.made === at && owns(d.leader) && leads; return owns(was.leader) && was.state === 'open' && d.made === was.made && (d.state === 'closed' || leads);
    }
    if (kind === 'invites') {
      if (!d) return owns(was?.to); const leads = (x) => owns(before('alliances', x)?.leader); if (d.state === 'open') return has('alliance', 'to', 'state', 'until', 'at') && id === `${d.alliance}_${d.to}` && !owns(d.to) && d.until > at && d.until <= at + (answerDays + 1) * DAY && leads(d.alliance) && before('alliances', d.alliance).state === 'open';
      return was?.state === 'open' && only('state', 'at') && (d.state === 'withdrawn' ? leads(was.alliance) : ['declined', 'accepted'].includes(d.state) && owns(was.to));
    }
    if (!d) return owns(id) && was?.state !== 'member'; const group = before('alliances', d.alliance), next = then('alliances', d.alliance);
    if (owns(id) && was?.state !== 'member') {
      if (d.state === 'asked') return has('alliance', 'state', 'at') && group?.state === 'open' && group.open; const ticket = `${d.alliance}_${id}`, invite = before('invites', ticket);
      if (d.state === 'member' && d.since === at && has('alliance', 'state', 'since', 'at') && next?.state === 'open' && ((!group && next.leader === id) || (invite?.state === 'open' && at < invite.until && then('invites', ticket).state === 'accepted'))) return true;
      if (was?.state === 'asked' && d.state === 'none') return only('state', 'at');
    }
    if (!was) return false; if (owns(id) && was.state === 'member' && d.state === 'left' && !d.by) return d.left === at && only('state', 'left', 'at') && (next.leader !== id || next.state === 'closed');
    if (!owns(group?.leader) || group.state !== 'open') return false; if (was.state === 'asked') return d.state === 'member' ? d.since === at && only('state', 'since', 'at') : d.state === 'refused' && only('state', 'at');
    return was.state === 'member' && d.state === 'left' && d.left === at && d.by === group.leader && d.by !== id && only('state', 'left', 'by', 'at');
  });
}

// The contract part of config/firestore.rules, for the stand-ins for the online store. The real rules are tried with Google's own checker; this says the same in the game's own language.
import { json } from './load.js';
const DAY = 24 * 60 * 60 * 1000, { slots, answerDays, keptDays, noticeDays, mostLetters } = json('data/agreements.json'), OFFER = ['at', 'from', 'made', 'over', 'people', 'state', 'terms', 'to', 'until'];
const text = (f, key) => f?.[key]?.stringValue, time = (f, key) => (f?.[key] ? Date.parse(f[key].timestampValue) : undefined);
// What a record holds once a write is done: what was there, changed where the write says so, with the store's own time stamped on.
export function changed(had, w, at) { const stamped = Object.fromEntries((w.updateTransforms ?? []).map((x) => [x.fieldPath, { timestampValue: new Date(at).toISOString() }])); return { ...(w.updateMask ? had?.fields : {}), ...w.update.fields, ...stamped }; }
export function allowedContract(uid, id, had, w, at) {
  const was = had?.fields, mine = (airline) => new RegExp(`^${uid}-[0-9]+$`).test(airline ?? ''), state = text(was, 'state'), done = Boolean(was) && (['declined', 'withdrawn'].includes(state) || (state === 'offered' && at > time(was, 'until')) || (state === 'signed' && (at > time(was, 'over') + keptDays * DAY || (was.notice && at > time(was, 'notice') + (keptDays + 2 * noticeDays) * DAY))));
  const people = (f) => f.people.arrayValue.values.map((x) => x.stringValue); if (w.delete) return done && people(was).includes(uid);
  const f = changed(had, w, at), now = (key) => time(f, key) === at, differ = [...new Set([...Object.keys(was ?? {}), ...Object.keys(f)])].filter((key) => JSON.stringify(was?.[key]) !== JSON.stringify(f[key])), only = (...keys) => differ.every((x) => keys.includes(x)) && now('at');
  if ((!was || done) && !w.updateMask) { const [a, b] = people(f), place = Number(id.slice(uid.length + 1)); return id === `${uid}-${place}` && place < slots && JSON.stringify(Object.keys(f).sort()) === JSON.stringify(OFFER) && text(f, 'state') === 'offered' && mine(text(f, 'from')) && a === uid && b !== uid && people(f).length === 2 && new RegExp(`^${b}-[0-9]+$`).test(text(f, 'to')) && text(f, 'terms').length <= mostLetters && now('made') && now('at') && time(f, 'until') > at && time(f, 'until') <= at + (answerDays + 1) * DAY && time(f, 'over') > time(f, 'until'); }
  if (!was) return false;
  if (state === 'offered' && text(f, 'state') === 'withdrawn') return mine(text(was, 'from')) && only('state', 'at');
  if (state === 'offered') return mine(text(was, 'to')) && at <= time(was, 'until') && ['signed', 'declined'].includes(text(f, 'state')) && now('answered') && only('state', 'answered', 'at');
  return state === 'signed' && !was.notice && now('notice') && mine(text(f, 'by')) && [text(was, 'from'), text(was, 'to')].includes(text(f, 'by')) && only('notice', 'by', 'at');
}

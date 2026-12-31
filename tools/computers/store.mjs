// The online store as the job for the computer airlines uses it. address and token say which one: the real one, or the stand-in for tests.
import { createSign } from 'node:crypto';
const b64 = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
export async function tokenFrom(key) {
  const at = Math.floor(Date.now() / 1000), body = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat: at, exp: at + 3600 })}`;
  const reply = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${body}.${createSign('RSA-SHA256').update(body).sign(key.private_key, 'base64url')}` }) });
  if (!reply.ok) throw new Error(`Could not sign in to the store: ${reply.status}`); return (await reply.json()).access_token;
}
export function storeFor(project, token, address = 'https://firestore.googleapis.com/v1') {
  const docs = `projects/${project}/databases/(default)/documents`, short = (d) => ({ ...d, name: d.name.split('/').at(-1) });
  // Tried again when the store is busy. A write that did arrive the first time is refused the second, because the state has changed since.
  async function ask(what, body) {
    for (let turn = 0; ; turn++) {
      const r = await fetch(`${address}/${docs}:${what}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) }), said = await r.json().catch(() => null); if (r.ok) return said;
      const code = (Array.isArray(said) ? said[0] : said)?.error?.status ?? String(r.status); if (turn < 3 && (r.status === 429 || r.status >= 500)) { await new Promise((d) => setTimeout(d, 2000 * 2 ** turn)); continue; } throw Object.assign(new Error(`the store said ${code}`), { code });
    }
  }
  return {
    players: async () => (await ask('runQuery', { structuredQuery: { from: [{ collectionId: 'players' }] } })).filter((x) => x.document).map((x) => short(x.document)),
    get: async (path) => (await ask('batchGet', { documents: [`${docs}/${path}`] })).find((x) => x.found)?.found ?? null,
    // All of them or none: writes is [{ path, data, time }]. time is the copy it replaces, null when there may be none yet, and left out when it doesn't matter. False when somebody else changed one first.
    async commit(writes) {
      try { await ask('commit', { writes: writes.map(({ path, data, time }) => ({ update: { name: `${docs}/${path}`, fields: { data: { bytesValue: data } } }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }], ...(time !== undefined && { currentDocument: time ? { updateTime: time } : { exists: false } }) })) }); return true; } catch (error) { if (/FAILED_PRECONDITION|ALREADY_EXISTS|NOT_FOUND|ABORTED/.test(error.code)) return false; throw error; }
    },
  };
}

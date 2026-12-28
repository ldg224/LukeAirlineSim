// Reading one of the game's files when the connection drops now and then.
import test from 'node:test'; import assert from 'node:assert/strict'; import { read } from '../app/browser.js';
const answering = async (answers, job) => { const real = globalThis.fetch, asked = []; globalThis.fetch = async (path, options) => { asked.push(options?.cache); const x = answers[asked.length - 1] ?? answers.at(-1); if (x instanceof Error) throw x; return x; }; try { return { got: await job().catch((e) => e), asked }; } finally { globalThis.fetch = real; } };
const good = { ok: true, status: 200, json: async () => ({ a: 1 }) }, busy = { ok: false, status: 503 }, cut = { ok: true, status: 200, json: async () => { throw new SyntaxError('cut off'); } }, lost = new TypeError('Failed to fetch');
test('a file that is lost, refused or cut off is asked for again, past what the browser kept', async () => { const { got, asked } = await answering([lost, busy, cut, good], () => read('x', [0, 0, 0])); assert.deepEqual(got, { a: 1 }); assert.deepEqual(asked, [undefined, 'reload', 'reload', 'reload']); });
test('it gives up in the end', async () => {
  const never = await answering([lost], () => read('x', [0, 0])); assert.match(never.got.message, /Could not load x/); assert.equal(never.asked.length, 3);
});

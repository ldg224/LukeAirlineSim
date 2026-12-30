// The two things needed before the rest of the game is here (app/online/early.js): reading one of its files, and what the browser itself keeps.
// index.html knows which version of each file belongs to this version of the game (fileNow), so an old one the browser still has is never used.
// A file that doesn't come is asked for again after each pause index.html gives (ask-again, in milliseconds): one lost file out of hundreds shouldn't stop the game. They are kept there because nothing else has been read yet.
const pausesMs = () => globalThis.document?.querySelector('meta[name="ask-again"]')?.content.split(' ').map(Number) ?? [];
export const read = async (path, pauses = pausesMs()) => {
  for (let turn = 0; ; turn++) {
    const reply = await fetch(globalThis.fileNow?.(path) ?? path, turn ? { cache: 'reload' } : undefined).catch(() => null), last = turn >= pauses.length;
    if (reply?.ok) { try { return await reply.json(); } catch (error) { if (last) throw error; } } else if (last) throw new Error(`Could not load ${path}`);
    await new Promise((done) => setTimeout(done, pauses[turn]));
  }
};
export const browser = { read: (key) => { try { return localStorage.getItem(key); } catch { return null; } }, write: (key, value) => { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); return true; } catch { return false; } }, names: () => Object.keys(localStorage) };

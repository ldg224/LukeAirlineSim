// The two things needed before the rest of the game is here (app/online/early.js): reading one of its files, and what the browser itself keeps.
export const read = async (path) => {
  const reply = await fetch(path);
  if (!reply.ok) throw new Error(`Could not load ${path}`);
  return reply.json();
};
export const browser = { read: (key) => { try { return localStorage.getItem(key); } catch { return null; } }, write: (key, value) => { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); return true; } catch { return false; } }, names: () => Object.keys(localStorage) };

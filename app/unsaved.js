// Keeps what the player is part way through changing in this browser, from the moment it is changed, so a refresh, an update or a closed tab loses none of it.
// Nothing here is part of the airline yet: that happens when they press Save. from is what they started from. If that is different now, what was kept no longer fits and is left out.
import { browser } from './browser.js';

export function unsaved(ctx, name, store = browser) {
  const { unsavedKey: key } = ctx.world.settings.game, mine = String(ctx.save.foundedAt);
  const all = () => { try { return JSON.parse(store.read(key)) ?? {}; } catch { return {}; } };
  return {
    read(from) { const kept = all()[mine]?.[name]; return kept && kept.from === from ? kept.value : null; },
    // value is null once it is saved or undone.
    write(from, value) {
      const { [mine]: { [name]: old, ...others } = {}, ...rest } = all(); if (value === null && !old) return;
      const next = value === null ? others : { ...others, [name]: { from, value } }, kept = Object.keys(next).length ? { ...rest, [mine]: next } : rest;
      store.write(key, Object.keys(kept).length ? JSON.stringify(kept) : null);
    },
  };
}

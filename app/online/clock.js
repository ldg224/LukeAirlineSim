// What time it is. With accounts on it is the online store's time, never the computer's: a clock that is wrong, or was put forward on purpose, would fly an airline ahead of everyone else's.
// Every answer from the store says when it was given. From then on the time is counted by the browser's stopwatch, which nobody can set. Before the first answer, or without accounts, it is the computer's clock.
export function makeClock({ wall = Date.now, steady = () => performance.now() } = {}) {
  let last = null; const now = () => (last ? last.at + Math.floor(steady() - last.steady) : wall());
  return {
    now,
    // An answer is always a moment old when it comes, so one that is behind what is already known says nothing new.
    hear(text) { const at = Date.parse(text); if (Number.isFinite(at)) last = { at: last ? Math.max(at, now()) : at, steady: steady(), wall: wall() }; },
    // The stopwatch can stand still while a computer sleeps. Then the two have moved apart, and it is time to ask again.
    isApart: (ms) => Boolean(last) && Math.abs((wall() - last.wall) - (steady() - last.steady)) > ms,
  };
}
export const clock = makeClock();

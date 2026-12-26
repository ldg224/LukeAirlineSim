// Luck that always comes out the same for the same name, from 0 up to 1. A flight's luck depends only on the airline and the flight, never on what else has happened.
export function chance(name, { start, prime, mixOne, mixTwo, shifts, size }) {
  let h = start;
  for (const letter of name) h = Math.imul(h ^ letter.codePointAt(0), prime);
  const [a, b, c] = shifts;
  h = Math.imul(h ^ (h >>> a), mixOne); h = Math.imul(h ^ (h >>> b), mixTwo); h ^= h >>> c;
  return (h >>> 0) / size;
}

// Cuts everything an account owns into pieces, so a change only sends the few pieces it touched and not the whole lot, which matters on a phone.
// The cuts follow what the text says, not how far along it is: adding a line near the front moves everything after it, but the pieces after it stay the same.

// Each piece is at least so many letters. The cut then goes at the quote mark, within the next so many (window), whose own few letters (ahead) mix to the lowest number.
// Text without a quote mark there, like a picture, runs on to the next one, or to the most a piece may be.
// known is the pieces that are online already. Wherever the text still has one of them, it is used as it is, which is quicker than looking for the cut again.
export function cut(text, { least, window, most, ahead, mix }, known = []) {
  const out = [], starts = new Map(); for (const piece of known) if (piece.length >= least) { const start = piece.slice(0, ahead); if (starts.has(start)) starts.get(start).push(piece); else starts.set(start, [piece]); }
  for (let from = 0; from < text.length;) {
    const same = starts.get(text.slice(from, from + ahead))?.find((piece) => text.startsWith(piece, from)); if (same) { out.push(same); from += same.length; continue; }
    const end = Math.min(from + most, text.length); let to = end, lowest = Infinity;
    for (let at = text.indexOf('"', from + least); at !== -1 && at < end; at = text.indexOf('"', at + 1)) {
      if (at > from + least + window && lowest < Infinity) break;
      let sum = 0; for (let i = 0; i < ahead; i++) sum = (Math.imul(sum, mix) + text.charCodeAt(at + i)) >>> 0;
      if (sum < lowest) { lowest = sum; to = at; }
    }
    // Some signs are two letters long inside, and mustn't be cut in half.
    if (to < text.length && text.codePointAt(to - 1) > text.charCodeAt(to - 1)) to += 1;
    out.push(text.slice(from, to)); from = to;
  }
  return out;
}

// A name that only this text has, so two copies of a piece can be told to be the same without comparing them.
export async function nameOf(piece, letters) { return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(piece))))).slice(0, letters); }

// Makes a save about a fifth of its size, to send or to keep, and brings it back exactly as it was.
const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
export async function squash(text) {
  const bytes = await through(new TextEncoder().encode(text), new CompressionStream('gzip'));
  let raw = ''; for (let i = 0; i < bytes.length; i++) raw += String.fromCharCode(bytes[i]); return btoa(raw);
}
export async function unsquash(letters) {
  const raw = atob(letters), bytes = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return new TextDecoder().decode(await through(bytes, new DecompressionStream('gzip')));
}

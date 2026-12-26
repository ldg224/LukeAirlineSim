// Makes a save about a fifth of its size, to send or to keep, and brings it back exactly as it was.
const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
export async function squash(text) {
  const bytes = await through(new TextEncoder().encode(text), new CompressionStream('gzip'));
  return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
}
export async function unsquash(letters) {
  return new TextDecoder().decode(await through(Uint8Array.from(atob(letters), (c) => c.charCodeAt(0)), new DecompressionStream('gzip')));
}

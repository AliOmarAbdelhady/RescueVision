// Streaming SHA-256. crypto.subtle needs the whole file in memory, which a 2 GiB video or archive cannot have.
const primes: number[] = [];
for (let n = 2; primes.length < 64; n++) if (primes.every(p => n % p)) primes.push(n);
const bits = (value: number) => Math.floor((value - Math.floor(value)) * 2 ** 32) | 0;
const rounds = Int32Array.from(primes, p => bits(Math.cbrt(p)));
const start = primes.slice(0, 8).map(p => bits(Math.sqrt(p)));

export function sha256() {
  const state = Int32Array.from(start);
  const words = new Int32Array(64);
  const block = new Uint8Array(64);
  const view = new DataView(block.buffer);
  let used = 0;
  let total = 0;
  const at = (list: Int32Array, index: number) => list[index] ?? 0;
  function compress(source: DataView, offset: number) {
    for (let i = 0; i < 16; i++) words[i] = source.getInt32(offset + i * 4);
    for (let i = 16; i < 64; i++) {
      const x = at(words, i - 15), y = at(words, i - 2);
      const s0 = (x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ x >>> 3;
      const s1 = (y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ y >>> 10;
      words[i] = at(words, i - 16) + s0 + at(words, i - 7) + s1 | 0;
    }
    let a = at(state, 0), b = at(state, 1), c = at(state, 2), d = at(state, 3);
    let e = at(state, 4), f = at(state, 5), g = at(state, 6), h = at(state, 7);
    for (let i = 0; i < 64; i++) {
      const s1 = (e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7);
      const one = h + s1 + (e & f ^ ~e & g) + at(rounds, i) + at(words, i) | 0;
      const s0 = (a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10);
      const two = s0 + (a & b ^ a & c ^ b & c) | 0;
      h = g; g = f; f = e; e = d + one | 0; d = c; c = b; b = a; a = one + two | 0;
    }
    [a, b, c, d, e, f, g, h].forEach((value, i) => { state[i] = at(state, i) + value | 0; });
  }
  function update(bytes: Uint8Array) {
    total += bytes.length;
    let offset = 0;
    if (used) {
      offset = Math.min(64 - used, bytes.length);
      block.set(bytes.subarray(0, offset), used);
      used += offset;
      if (used < 64) return;
      compress(view, 0);
      used = 0;
    }
    const source = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (; offset + 64 <= bytes.length; offset += 64) compress(source, offset);
    block.set(bytes.subarray(offset));
    used = bytes.length - offset;
  }
  function hex() {
    const size = total;
    const tail = new Uint8Array((used < 56 ? 64 : 128) - used);
    tail[0] = 128;
    const end = new DataView(tail.buffer);
    end.setUint32(tail.length - 8, Math.floor(size / 2 ** 29));
    end.setUint32(tail.length - 4, size % 2 ** 29 * 8);
    update(tail);
    return Array.from(state, word => (word >>> 0).toString(16).padStart(8, "0")).join("");
  }
  return { update, hex };
}

export async function hashFile(file: Blob, signal: AbortSignal, step = 4 * 1024 * 1024) {
  const digest = sha256();
  for (let offset = 0; offset < file.size; offset += step) {
    signal.throwIfAborted();
    digest.update(new Uint8Array(await file.slice(offset, offset + step).arrayBuffer()));
  }
  signal.throwIfAborted();
  return digest.hex();
}

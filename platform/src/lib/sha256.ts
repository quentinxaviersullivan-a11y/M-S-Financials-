/** Small synchronous SHA-256, used to chain audit entries (Web Crypto is async and needs HTTPS). */
const K = new Uint32Array(64), H0 = new Uint32Array(8)
{ let n = 0, c = 2; const fr = (x: number) => ((x - Math.floor(x)) * 4294967296) >>> 0
  while (n < 64) { let p = true; for (let i = 2; i * i <= c; i++) if (c % i === 0) { p = false; break }
    if (p) { if (n < 8) H0[n] = fr(Math.sqrt(c)); K[n++] = fr(Math.cbrt(c)) } c++ } }
const rr = (x: number, n: number) => (x >>> n) | (x << (32 - n))
export function sha256(msg: string): string {
  const b = new TextEncoder().encode(msg), l = b.length, tot = ((l + 9 + 63) >> 6) << 6, d = new Uint8Array(tot), dv = new DataView(d.buffer)
  d.set(b); d[l] = 0x80; dv.setUint32(tot - 8, Math.floor(l / 536870912)); dv.setUint32(tot - 4, (l << 3) >>> 0)
  const h = Uint32Array.from(H0), w = new Uint32Array(64)
  for (let o = 0; o < tot; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4)
    for (let i = 16; i < 64; i++) { const a = w[i - 15], e = w[i - 2]; w[i] = w[i - 16] + (rr(a, 7) ^ rr(a, 18) ^ (a >>> 3)) + w[i - 7] + (rr(e, 17) ^ rr(e, 19) ^ (e >>> 10)) }
    const v = Array.from(h)
    for (let i = 0; i < 64; i++) {
      const t1 = (v[7] + (rr(v[4], 6) ^ rr(v[4], 11) ^ rr(v[4], 25)) + ((v[4] & v[5]) ^ (~v[4] & v[6])) + K[i] + w[i]) >>> 0
      const t2 = ((rr(v[0], 2) ^ rr(v[0], 13) ^ rr(v[0], 22)) + ((v[0] & v[1]) ^ (v[0] & v[2]) ^ (v[1] & v[2]))) >>> 0
      v.pop(); v.unshift((t1 + t2) >>> 0); v[4] = (v[4] + t1) >>> 0
    }
    for (let i = 0; i < 8; i++) h[i] += v[i]
  }
  return Array.from(h, x => x.toString(16).padStart(8, '0')).join('')
}

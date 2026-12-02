/**
 * Minimal, dependency-free EVM helpers for E-ALLOW (Appendix A.3): Keccak-256 (the Ethereum variant, padding 0x01) and the few ABI
 * decodings the trace check needs (static words, and `(string,address,string)[]` for `Deploy.deploy`'s return value). Every decoder
 * returns null on malformed input; callers treat null as "cannot verify" (fail closed), never as a default.
 */
const RC: bigint[] = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n, 0x000000000000808bn, 0x0000000080000001n,
  0x8000000080008081n, 0x8000000000008009n, 0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n, 0x8000000000008002n, 0x8000000000000080n,
  0x000000000000800an, 0x800000008000000an, 0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];
const ROT = [0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15, 21, 8, 18, 2, 61, 56, 14];
const M64 = (1n << 64n) - 1n;
const rotl = (x: bigint, n: number) => (n === 0 ? x : ((x << BigInt(n)) | (x >> BigInt(64 - n))) & M64);

function keccakF(s: bigint[]): void {
  for (let round = 0; round < 24; round++) {
    const c = [0, 1, 2, 3, 4].map((x) => s[x]! ^ s[x + 5]! ^ s[x + 10]! ^ s[x + 15]! ^ s[x + 20]!);
    for (let x = 0; x < 5; x++) { const d = c[(x + 4) % 5]! ^ rotl(c[(x + 1) % 5]!, 1); for (let y = 0; y < 25; y += 5) s[x + y] = s[x + y]! ^ d; }
    const b = new Array<bigint>(25).fill(0n);
    for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) b[y + 5 * ((2 * x + 3 * y) % 5)] = rotl(s[x + 5 * y]!, ROT[x + 5 * y]!);
    for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) s[x + 5 * y] = b[x + 5 * y]! ^ (~b[((x + 1) % 5) + 5 * y]! & M64 & b[((x + 2) % 5) + 5 * y]!);
    s[0] = s[0]! ^ RC[round]!;
  }
}

/** Keccak-256 of `data` (bytes, or a UTF-8 string), as 64 lowercase hex characters. */
export function keccak256(data: Uint8Array | string): string {
  const msg = typeof data === "string" ? Buffer.from(data, "utf8") : Buffer.from(data);
  const rate = 136; const padLen = rate - (msg.length % rate);
  const p = Buffer.alloc(msg.length + padLen); msg.copy(p); p[msg.length] = 0x01; p[p.length - 1] = p[p.length - 1]! | 0x80;
  const s = new Array<bigint>(25).fill(0n);
  for (let off = 0; off < p.length; off += rate) {
    for (let i = 0; i < rate / 8; i++) s[i] = s[i]! ^ p.readBigUInt64LE(off + i * 8);
    keccakF(s);
  }
  const out = Buffer.alloc(32); for (let i = 0; i < 4; i++) out.writeBigUInt64LE(s[i]!, i * 8);
  return out.toString("hex");
}
/** the 4-byte selector of a canonical signature, e.g. `deal(address,uint256)` → `c88a5e6d` */
export const selectorOf = (signature: string) => keccak256(signature).slice(0, 8);

/** hex string (with or without 0x) → lowercase hex without 0x, or null when it is not hex of whole bytes */
export function cleanHex(h: unknown): string | null {
  if (typeof h !== "string") return null;
  const s = h.startsWith("0x") || h.startsWith("0X") ? h.slice(2) : h;
  return /^[0-9a-fA-F]*$/.test(s) && s.length % 2 === 0 ? s.toLowerCase() : null;
}
/** the i-th 32-byte word of an ABI payload (hex, no selector), as a bigint, or null when the payload is too short */
export function word(payload: string, i: number): bigint | null {
  const w = payload.slice(i * 64, i * 64 + 64);
  return w.length === 64 ? BigInt(`0x${w}`) : null;
}
/** an `address` word: null unless the upper 12 bytes are zero (strict ABI) */
export function wordAddress(payload: string, i: number): string | null {
  const w = word(payload, i); if (w === null || w >> 160n !== 0n) return null;
  return `0x${w.toString(16).padStart(40, "0")}`;
}
export const normAddr = (a: string) => `0x${a.toLowerCase().replace(/^0x/, "").padStart(40, "0")}`;

function readString(payload: string, byteOff: number): string | null {
  const wi = byteOff / 32; if (!Number.isInteger(wi)) return null;
  const len = word(payload, wi); if (len === null || len > 1_000_000n) return null;
  const n = Number(len); const hex = payload.slice((byteOff + 32) * 2, (byteOff + 32) * 2 + n * 2);
  return hex.length === n * 2 ? Buffer.from(hex, "hex").toString("utf8") : null;
}
/** decodes the return value of `deploy(address,address) returns ((string,address,string)[])`; null on any malformation */
export function decodeDeployed(output: string): Array<{ name: string; account: string; kind: string }> | null {
  try {
    const head = word(output, 0); if (head === null || head % 32n !== 0n) return null;
    const base = Number(head); const len = word(output, base / 32); if (len === null || len > 10_000n) return null;
    const arr = base + 32; const res: Array<{ name: string; account: string; kind: string }> = [];
    for (let i = 0; i < Number(len); i++) {
      const off = word(output, arr / 32 + i); if (off === null || off % 32n !== 0n) return null;
      const t = arr + Number(off);
      const nOff = word(output, t / 32); const account = wordAddress(output, t / 32 + 1); const kOff = word(output, t / 32 + 2);
      if (nOff === null || kOff === null || !account) return null;
      const name = readString(output, t + Number(nOff)); const kind = readString(output, t + Number(kOff));
      if (name === null || kind === null) return null;
      res.push({ name, account, kind });
    }
    return res;
  } catch { return null; }
}

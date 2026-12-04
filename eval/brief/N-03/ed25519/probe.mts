import { createPublicKey, verify } from "node:crypto";
const W = process.argv[2]!;
const { parseApprovalPublicKey, weakPublicKeyReason } = await import(`${W}/apps/api/src/approvals/signed.ts`);
const identity = "01" + "00".repeat(31);
const spki = (hex: string) => createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(hex, "hex")]), format: "der", type: "spki" });
let premise: string; try { premise = String(verify(null, Buffer.from("any message"), spki(identity), Buffer.concat([Buffer.from(identity, "hex"), Buffer.alloc(32)]))); } catch (e) { premise = `throws: ${(e as Error).message}`; }
console.log(`node ${process.version} openssl ${process.versions.openssl}: library accepts identity-key forgery = ${premise}`);
const small = [identity, "00".repeat(32), "26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05", "c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a", "ec" + "ff".repeat(30) + "7f"];
const withSign = (hex: string) => { const b = Buffer.from(hex, "hex"); b[31] = b[31]! | 0x80; return b.toString("hex"); };
const nonCanonical = ["ed" + "ff".repeat(30) + "7f", "ee" + "ff".repeat(30) + "7f", "ff".repeat(32), "f0" + "ff".repeat(30) + "7f"];
let refused = 0, total = 0;
for (const hex of [...small, ...small.map(withSign), ...nonCanonical]) { total++; let threw = false; try { parseApprovalPublicKey(Buffer.from(hex, "hex").toString("base64")); } catch { threw = true; } if (threw && weakPublicKeyReason(Buffer.from(hex, "hex")) !== null) refused++; }
console.log(`our parser refuses ${refused} of ${total} weak or non-canonical keys`);

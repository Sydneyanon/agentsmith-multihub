import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILES, hashFile, identitiesOf, SALT } from "./dev-pool-hashes.js";

// made-up identities only; the hasher's input files are never read by a test
describe("dev-pool hasher (TSK #19)", () => {
  it("finds URL, bare and owner__repo identities, lowercased", () => {
    const s = identitiesOf('{"repo_url":"https://github.com/Acme/Vault.git","p":"acme/router","dir":"store/acme__lend.json","x":"a/b/c"}');
    expect([...s]).toEqual(expect.arrayContaining(["acme/lend", "acme/router", "acme/vault"])); expect(s.has("a/b")).toBe(false); // over-inclusive: "store/acme__lend.json" also counts
  });
  it("writes salted, sorted hashes and a count, and refuses when a file yields nothing", () => {
    const body = hashFile([[FILES[0], new Set(["acme/vault", "acme/router"])], [FILES[1], new Set(["acme/vault"])]])!;
    const j = JSON.parse(body) as { count: number; sha256: string[]; sources: string[] };
    expect(j.count).toBe(2); expect(j.sources).toEqual([...FILES]);
    expect(j.sha256).toEqual([createHash("sha256").update(`${SALT}acme/vault`).digest("hex"), createHash("sha256").update(`${SALT}acme/router`).digest("hex")].sort());
    expect(body).not.toMatch(/acme/);
    expect(hashFile([[FILES[0], new Set(["acme/vault"])], [FILES[1], new Set()]])).toBeNull();
  });
  it("reads exactly the two allowed files and prints no name", () => {
    expect(FILES).toEqual(["eval/dev-pool/pool.json", "eval/dev-pool/used.json"]);
    const src = readFileSync(new URL("./dev-pool-hashes.ts", import.meta.url), "utf8");
    expect(src.match(/console\.(log|error)\(/g)).toHaveLength(6);
    expect(src).not.toMatch(/readdirSync|console\.log\([^)]*\bn\b/);
  });
});

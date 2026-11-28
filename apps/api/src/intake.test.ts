import { describe, expect, it } from "vitest";
import { intakeSchema, isAllowedIntakeUrl, repositoryIntakeTarget } from "./intake.js";
import { resolveSourceReference } from "./source-resolver.js";

describe("research intake validation", () => {
  it("accepts a project URL with optional notes", () => {
    const result = intakeSchema.safeParse({
      kind: "url",
      value: "https://github.com/example/project",
      source: "user",
      notes: "Review the withdrawal flow",
    });
    expect(result.success).toBe(true);
  });

  it("accepts a plain research idea", () => {
    const result = intakeSchema.safeParse({
      kind: "idea",
      value: "Check whether role changes invalidate existing sessions",
    });
    expect(result.success).toBe(true);
  });

  it("rejects empty and oversized submissions", () => {
    expect(intakeSchema.safeParse({ kind: "idea", value: " " }).success).toBe(false);
    expect(intakeSchema.safeParse({ kind: "idea", value: "x".repeat(4_001) }).success).toBe(false);
  });

  it("rejects unexpected fields", () => {
    expect(intakeSchema.safeParse({
      kind: "idea",
      value: "Test idea",
      execute_now: true,
    }).success).toBe(false);
  });

  it("only permits HTTP and HTTPS URL schemes", () => {
    expect(isAllowedIntakeUrl("https://example.com")).toBe(true);
    expect(isAllowedIntakeUrl("http://example.com")).toBe(true);
    expect(isAllowedIntakeUrl("file:///etc/passwd")).toBe(false);
    expect(isAllowedIntakeUrl("javascript:alert(1)")).toBe(false);
  });
});

describe("which intake URLs become a real repository_research run", () => {
  const target = (url: string) => repositoryIntakeTarget(resolveSourceReference(url));
  it("takes a repository URL, with or without a /tree/<sha-or-ref>", () => {
    expect(target("https://github.com/crytic/not-so-smart-contracts")).toEqual({ repository: "crytic/not-so-smart-contracts" });
    expect(target("https://github.com/crytic/not-so-smart-contracts.git")).toEqual({ repository: "crytic/not-so-smart-contracts" });
    expect(target("https://www.github.com/acme/vault/")).toEqual({ repository: "acme/vault" });
    expect(target(`https://github.com/acme/vault/tree/${"a".repeat(40)}`)).toEqual({ repository: "acme/vault", ref: "a".repeat(40) });
    expect(target("https://github.com/acme/vault/tree/v1.2.0")).toEqual({ repository: "acme/vault", ref: "v1.2.0" });
  });
  it("keeps the template workflow for every other URL and for ideas", () => {
    expect(repositoryIntakeTarget(null)).toBeNull();
    expect(target("https://github.com/acme/vault/blob/main/src/Vault.sol")).toBeNull();
    expect(target("https://github.com/acme/vault/tree/main/src")).toBeNull(); // a ref plus a path: ambiguous, not taken
    expect(target("https://github.com/acme/vault/issues/1")).toBeNull();
    expect(target("https://github.com/acme/vault/tree/..lock")).toBeNull(); // an unsafe ref is refused
    expect(target("https://gitlab.com/acme/vault")).toBeNull();
    expect(target("https://example.com/acme/vault")).toBeNull();
    expect(target("https://x.com/acme/status/1")).toBeNull();
  });
  it("still refuses unsafe URLs before any of this (SSRF layer one)", () => {
    for (const bad of ["http://127.0.0.1/acme/vault", "https://github.com:8443/acme/vault", "https://user:pw@github.com/acme/vault", "http://localhost/a/b", "http://10.0.0.1/a/b"]) {
      expect(() => resolveSourceReference(bad)).toThrow();
    }
  });
  it("accepts the optional analysis switches and nothing else", () => {
    expect(intakeSchema.safeParse({ kind: "url", value: "https://github.com/a/b", analysis: { dependencies: true } }).success).toBe(true);
    expect(intakeSchema.safeParse({ kind: "url", value: "https://github.com/a/b", analysis: { apex_shadow: true } }).success).toBe(false);
  });
});

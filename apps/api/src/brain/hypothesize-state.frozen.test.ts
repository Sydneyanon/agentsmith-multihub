import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildProtocolModel } from "../analysis/solidity/protocol-model.js";
import { buildSharedModel } from "../analysis/solidity/shared-model.js";
import { buildStateConditions } from "../analysis/solidity/state-conditions.js";
import { generateStateHypotheses } from "./hypothesize-state.js";

/**
 * The measured versions stay reproducible: builder state-conditions/1 and rule brain-hypotheses-state/1 were measured on real code
 * (eval/dev/brain-h2-nssc-1). These hashes were computed on every state fixture BEFORE any version 2 code was written. A change
 * here means a measured version changed: never update the pins, add a version instead.
 */
const PINNED: Record<string, [string, string]> = {
  "InitAgain.sol": [
    "c9b51f950367061421877555aa38c7121bbafe9136ca465e6d584308f0c251e6",
    "826012700f28665d08ee3f6623281486ee4a2e26948199ebdbc91c9993a3aa0e"
  ],
  "OracleGate.sol": [
    "abde3708d3acfd4ce25c4fad83de0a828d65a258bfae27de58f67558670aa7b3",
    "b4c369b2e5e2ea462aea745e067280a9bb4ba0dafc57e545d84f64d5d361e30f"
  ],
  "PauseCtorArgs.sol": [
    "8c666a71df87124d0ee05422477e70efb8324cd127bef6f8664137836206ce5d",
    "9fdf1a2ae1928491bf20553411ca6642732142227b34026ff332bb78d12bbd67"
  ],
  "PauseGuarded.sol": [
    "1d3f1065127928af5e47de7fc1c53c255fdc5562e7bfbc37d89f2854deca39ff",
    "4b16c97b58b5d31cf118183e3b1ffcc16a3b0aaa11a87d5e8c0b19c9d20d9d9f"
  ],
  "PauseOpen.sol": [
    "9511ee6879222bfc7618fb4dd043dadb70f2f254609b8fc8f3e79834285427f4",
    "3f3b4d0cb0247fd33b4932ba3bda2e1c2a482a6a8ddb8c88fed975a845b4d5d3"
  ],
  "StartByDesign.sol": [
    "9d2e490a2a2f2ba81341b188f3be70cf5ca5b4515d83b64d7a2b48bac0b5a788",
    "adbff38723d1b4ef49ea9e9ec941f51b59c57db05ea0a53cb294f14bf1c78893"
  ]
};
const D = "apps/api/src/engine/reproduction/testing/brain/state";
const SNAP = { repository: "synthetic/conditions", commit_sha: "0".repeat(40), manifest_sha256: "0".repeat(64) };
describe("frozen: state-conditions/1 and brain-hypotheses-state/1", () => {
  for (const [n, [doc, hyps]] of Object.entries(PINNED)) it(n, () => {
    const sources = [{ path: `contracts/${n}`, text: readFileSync(`${D}/${n}`, "utf8") }];
    const pm = buildProtocolModel(sources); const v1 = buildSharedModel(sources, pm, { snapshot: SNAP, dependencies: null });
    const x = buildStateConditions(sources, { sha256: v1.sha256, base_sha256: pm.sha256 }, SNAP);
    expect(x.sha256).toBe(doc);
    expect(createHash("sha256").update(JSON.stringify(generateStateHypotheses(v1.doc, x.doc, v1.sha256))).digest("hex")).toBe(hyps);
  });
});

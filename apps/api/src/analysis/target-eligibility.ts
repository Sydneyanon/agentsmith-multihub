/**
 * Which files may be the TARGET of a vulnerability lead, and what a repository holds (owner decision, 2026-12-03, after the first
 * production Cap run: 12 of its 13 leads were in test, mock or archive files).
 *
 * Non-production files are never lead targets, but they are not removed: acquisition still stores them, and every engine still reads
 * them as context (the protocol model, the shared model and the call graph are built from ALL sources). Only the place a lead points
 * at must be production code.
 */

/** Directory names that hold no deployed contract code: tests, fixtures, mocks, archived code and deployment scripts. */
const NON_PRODUCTION_DIRS = new Map<string, string>([
  ["test", "test_directory"], ["tests", "test_directory"], ["testing", "test_directory"],
  ["fixture", "test_fixture"], ["fixtures", "test_fixture"], ["test-utils", "test_fixture"], ["test_utils", "test_fixture"], ["testutils", "test_fixture"],
  ["mock", "mock"], ["mocks", "mock"],
  // only explicit archives: `legacy/` or `deprecated/` can hold contracts that are still deployed and in scope
  ["archive", "archived"], ["archived", "archived"],
  ["script", "script"], ["scripts", "script"],
  ["echidna", "fuzz_harness"], ["fuzz", "fuzz_harness"], ["halmos", "fuzz_harness"], ["certora", "formal_harness"],
  ["node_modules", "vendored_dependency"],
]);

export type NonProductionReason = "test_directory" | "test_fixture" | "mock" | "archived" | "script" | "fuzz_harness" | "formal_harness" | "vendored_dependency" | "test_file" | "script_file" | "mock_file";

/**
 * Why this path is not production contract code, or null when it is (or may be). Directory names are matched whole and
 * case-insensitively, so `contracts/testnet/` or `contracts/Attestation.sol` stay eligible; file names catch Foundry tests (`.t.sol`),
 * scripts (`.s.sol`) and mock contracts (`Mock*.sol`, `*Mock.sol`).
 */
export function nonProductionReason(path: string): NonProductionReason | null {
  const parts = path.replace(/\\/g, "/").split("/").filter(Boolean);
  const name = parts.pop() ?? "";
  for (const dir of parts) { const r = NON_PRODUCTION_DIRS.get(dir.toLowerCase()); if (r) return r as NonProductionReason; }
  if (/\.t\.sol$/i.test(name) || /^Test[A-Z_].*\.sol$/.test(name) || /[A-Za-z0-9]Test\.sol$/.test(name) || /\.test\.sol$/i.test(name)) return "test_file";
  if (/\.s\.sol$/i.test(name)) return "script_file";
  if (/^Mock[A-Z0-9_].*\.sol$/.test(name) || /[A-Za-z0-9]Mock\.sol$/.test(name) || /^Mock\.sol$/.test(name)) return "mock_file";
  return null;
}

export const isProductionTarget = (path: string): boolean => nonProductionReason(path) === null;

/** Contract source languages the engines recognise; only Solidity is analysed today (Vyper is counted, never targeted). */
const CONTRACT_SOURCE = /\.(sol|vy)$/i;
const ANALYSED_SOURCE = /\.sol$/i;
const REPORT_FILE = /\.(pdf|md|markdown|docx?|txt|html?)$/i;
const AUDIT_NAME = /(audit|review|assessment|report|security)/i;

export type RepositoryInventory = {
  files: number; contractSources: number; analysedSources: number; productionSources: number;
  nonProduction: Partial<Record<NonProductionReason, number>>; reports: number; auditReports: number; truncated: boolean;
  kind: "contract_repository" | "audit_reports_only" | "no_contract_source" | "non_production_contracts_only";
};

/**
 * What a repository holds, from its file list alone (the pinned commit's tree: no file is downloaded): its contract sources, how many
 * of them are production code the engines can analyse, and its report documents. An audit-report repository is one with report
 * documents named as audits or reviews and no production contract source.
 */
export function inventoryRepository(paths: ReadonlyArray<string>, truncated = false): RepositoryInventory {
  let contractSources = 0; let analysedSources = 0; let productionSources = 0; let reports = 0; let auditReports = 0; let pdfs = 0;
  const nonProduction: Partial<Record<NonProductionReason, number>> = {};
  for (const p of paths) {
    if (CONTRACT_SOURCE.test(p)) {
      contractSources++;
      if (!ANALYSED_SOURCE.test(p)) continue;
      analysedSources++;
      const why = nonProductionReason(p);
      if (why) nonProduction[why] = (nonProduction[why] ?? 0) + 1; else productionSources++;
    } else if (REPORT_FILE.test(p)) { reports++; if (/\.pdf$/i.test(p)) pdfs++; if (AUDIT_NAME.test(p)) auditReports++; }
  }
  const kind: RepositoryInventory["kind"] = productionSources > 0 ? "contract_repository"
    : analysedSources > 0 ? "non_production_contracts_only"
    : auditReports > 0 || pdfs > 0 ? "audit_reports_only" : "no_contract_source";
  return { files: paths.length, contractSources, analysedSources, productionSources, nonProduction, reports, auditReports, truncated, kind };
}

export function describeInventory(i: RepositoryInventory): string {
  const np = Object.entries(i.nonProduction).map(([k, v]) => `${v} ${k.replace(/_/g, " ")}`).join(", ");
  const base = `${i.files} files: ${i.productionSources} production Solidity source${i.productionSources === 1 ? "" : "s"}${np ? ` (plus ${np})` : ""}, ${i.reports} report document${i.reports === 1 ? "" : "s"}${i.auditReports ? ` (${i.auditReports} named as audits or reviews)` : ""}`;
  const what = i.kind === "contract_repository" ? "" : i.kind === "audit_reports_only" ? "; an audit-report repository with no deployable contract source"
    : i.kind === "non_production_contracts_only" ? "; only tests, mocks, scripts or archived contracts" : "; no supported contract source";
  return `${base}${what}${i.truncated ? "; the file list was truncated by GitHub" : ""}`;
}

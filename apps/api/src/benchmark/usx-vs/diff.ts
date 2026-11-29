/**
 * A strict unified-diff parser and applier for the recorded changes of the answer key (PREREGISTRATION.md §2.4 "fix", §2.7 V5/V6).
 * No fuzz, no offsets, no file creation or deletion: every hunk must match the original text exactly at its stated line. Several
 * diffs are applied SIMULTANEOUSLY against the original, so they compose only if their footprints (the original lines a hunk covers,
 * context included) are pairwise disjoint; that is the mechanical form of "fixes of one protocol's seeds touch disjoint lines" (M6).
 *
 * Accepted text: optional preamble lines that are empty or start with `#` (the canary header), then per file `--- a/<path>`,
 * `+++ b/<path>` (the same path, relative to the instance root), then hunks `@@ -s,n +s,n @@` with lines ` `, `-`, `+`.
 * Refused: `\ No newline at end of file`, /dev/null, renames, binary patches, a hunk whose counts do not match its lines.
 */
export type Hunk = { oldStart: number; oldLen: number; newStart: number; newLen: number; lines: Array<{ op: " " | "-" | "+"; text: string }> };
export type FilePatch = { path: string; hunks: Hunk[] };
export type Patch = { files: FilePatch[] };

const PATH_RE = /^[A-Za-z0-9_.\-/]+$/;
export function parseUnifiedDiff(text: string): { patch: Patch | null; problems: string[] } {
  const problems: string[] = [];
  if (!text.endsWith("\n")) return { patch: null, problems: ["the diff does not end with a newline"] };
  const lines = text.slice(0, -1).split("\n");
  let i = 0;
  while (i < lines.length && !lines[i]!.startsWith("--- ")) {
    if (lines[i] !== "" && !lines[i]!.startsWith("#")) return { patch: null, problems: [`line ${i + 1}: only empty or '#' lines may precede the first '--- ' header`] };
    i++;
  }
  const files: FilePatch[] = [];
  while (i < lines.length) {
    const a = lines[i]!; const b = lines[i + 1] ?? "";
    const ma = /^--- a\/(\S+)(\t.*)?$/.exec(a); const mb = /^\+\+\+ b\/(\S+)(\t.*)?$/.exec(b);
    if (!ma || !mb) return { patch: null, problems: [`line ${i + 1}: expected '--- a/<path>' and '+++ b/<path>' (no /dev/null: files are never created or deleted)`] };
    if (ma[1] !== mb[1]) return { patch: null, problems: [`line ${i + 1}: the old and new paths differ (${ma[1]} vs ${mb[1]}); renames are refused`] };
    const path = ma[1]!;
    if (!PATH_RE.test(path) || path.split("/").some((s) => s === "" || s === "." || s === "..")) return { patch: null, problems: [`line ${i + 1}: unsafe path ${JSON.stringify(path)}`] };
    if (files.some((f) => f.path === path)) return { patch: null, problems: [`${path} appears twice in one diff`] };
    i += 2;
    const hunks: Hunk[] = [];
    while (i < lines.length && lines[i]!.startsWith("@@")) {
      const h = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@.*$/.exec(lines[i]!);
      if (!h) return { patch: null, problems: [`line ${i + 1}: malformed hunk header`] };
      const hunk: Hunk = { oldStart: Number(h[1]), oldLen: h[2] === undefined ? 1 : Number(h[2]), newStart: Number(h[3]), newLen: h[4] === undefined ? 1 : Number(h[4]), lines: [] };
      i++;
      let o = 0; let n = 0;
      while (i < lines.length && (o < hunk.oldLen || n < hunk.newLen)) {
        const l = lines[i]!; const op = l[0];
        if (l.startsWith("\\")) return { patch: null, problems: [`line ${i + 1}: '\\ No newline at end of file' is refused (every file ends with a newline)`] };
        if (op !== " " && op !== "-" && op !== "+") return { patch: null, problems: [`line ${i + 1}: a hunk line must start with ' ', '-' or '+'`] };
        hunk.lines.push({ op, text: l.slice(1) });
        if (op !== "+") o++; if (op !== "-") n++;
        i++;
      }
      if (o !== hunk.oldLen || n !== hunk.newLen) return { patch: null, problems: [`${path}: a hunk's line counts do not match its header`] };
      if (!hunk.lines.some((x) => x.op !== " ")) return { patch: null, problems: [`${path}: a hunk changes nothing`] };
      if (hunk.oldLen === 0) hunk.oldStart += 1; // `@@ -k,0` inserts after line k
      hunks.push(hunk);
    }
    if (!hunks.length) return { patch: null, problems: [`${path}: no hunks`] };
    for (let k = 1; k < hunks.length; k++) if (hunks[k]!.oldStart < hunks[k - 1]!.oldStart + hunks[k - 1]!.oldLen) return { patch: null, problems: [`${path}: hunks overlap or are out of order`] };
    files.push({ path, hunks });
    if (i < lines.length && !lines[i]!.startsWith("--- ")) return { patch: null, problems: [`line ${i + 1}: unexpected text after a hunk`] };
  }
  if (!files.length) problems.push("the diff changes no file");
  return { patch: problems.length ? null : { files }, problems };
}

/** the original lines [start, end) a hunk covers (context included); an insertion-only hunk covers the line it is inserted before */
export const footprint = (h: Hunk): [number, number] => [h.oldStart, h.oldStart + Math.max(h.oldLen, 1)];

/**
 * Applies several patches simultaneously to `files` (path → text). Returns the new texts, or the problems (a hunk that does not match
 * exactly, a missing file, or footprints of different patches that overlap).
 */
export function applyPatches(files: ReadonlyMap<string, string>, patches: ReadonlyArray<{ name: string; patch: Patch }>): { files: Map<string, string> | null; problems: string[] } {
  const problems: string[] = [];
  const byPath = new Map<string, Array<{ name: string; hunk: Hunk }>>();
  for (const p of patches) for (const f of p.patch.files) for (const h of f.hunks) { const l = byPath.get(f.path) ?? []; l.push({ name: p.name, hunk: h }); byPath.set(f.path, l); }
  const out = new Map(files);
  for (const [path, hs] of byPath) {
    const text = files.get(path);
    if (text === undefined) { problems.push(`${path}: not a file of the instance`); continue; }
    if (!text.endsWith("\n")) { problems.push(`${path}: does not end with a newline`); continue; }
    const orig = text.slice(0, -1).split("\n");
    hs.sort((a, b) => a.hunk.oldStart - b.hunk.oldStart);
    for (let k = 1; k < hs.length; k++) {
      const [, e0] = footprint(hs[k - 1]!.hunk); const [s1] = footprint(hs[k]!.hunk);
      if (s1 < e0) problems.push(`${path}: the changes of ${hs[k - 1]!.name} and ${hs[k]!.name} overlap (original lines ${s1}..${e0 - 1}); recorded changes must touch disjoint lines`);
    }
    if (problems.length) continue;
    const res: string[] = []; let cur = 1; // 1-based next original line to copy
    for (const { name, hunk } of hs) {
      while (cur < hunk.oldStart) { if (cur > orig.length) break; res.push(orig[cur - 1]!); cur++; }
      let ln = hunk.oldStart;
      for (const l of hunk.lines) {
        if (l.op === "+") { res.push(l.text); continue; }
        if (orig[ln - 1] !== l.text) { problems.push(`${path}:${ln}: ${name} does not apply (expected ${JSON.stringify(l.text).slice(0, 80)}, found ${JSON.stringify(orig[ln - 1] ?? "<end of file>").slice(0, 80)})`); break; }
        if (l.op === " ") res.push(l.text);
        ln++;
      }
      cur = hunk.oldStart + hunk.oldLen;
    }
    while (cur <= orig.length) { res.push(orig[cur - 1]!); cur++; }
    out.set(path, res.join("\n") + "\n");
  }
  return { files: problems.length ? null : out, problems };
}

/** number of changed lines (added + removed) of a patch */
export const patchSize = (p: Patch) => p.files.reduce((n, f) => n + f.hunks.reduce((m, h) => m + h.lines.filter((l) => l.op !== " ").length, 0), 0);

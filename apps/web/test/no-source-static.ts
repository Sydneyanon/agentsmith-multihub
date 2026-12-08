import ts from "typescript";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * The static half of "no source, no number" (Grok b06039ef #15 section 8): it reads the view and helper files with the TypeScript checker
 * and reports every place a NUMBER is turned into visible text without num(): String(n), n.toFixed(), n.toLocaleString(), `${n}` in a
 * template, "text" + n, plural(n, …), or a number passed as a child to h(). "A number" is anything whose type is number, or any/unknown
 * (a record value the code has not narrowed). Attribute values (style, title, aria-*, data-*, …) are not visible text and are not reported.
 *
 * Two ways out, both reviewed before merge and both listed below:
 *   - STATIC_ALLOW: one entry per line that may do it, matched by file and a fragment of the line, with the reason;
 *   - a region between the comments  no-source-scan: off · <reason>  and  no-source-scan: on  (code of other pages sharing the file).
 * An allow-list entry that matches nothing fails the check, so the list cannot outgrow the code.
 */
export const SCANNED = ["num.ts", "format.ts", "view-brain.ts", "brain-hero.ts", "overview.ts", "headline.ts", "plain.ts", "readiness.ts", "view-loop.ts", "pipeline.ts", "view-library.ts", "live.ts", "live-investigation.ts", "view-live.ts"];

export const STATIC_ALLOW: Array<{ file: string; line: string; reason: string }> = [
  // the sanctioned path: the named formatters are where a sourced number becomes text
  { file: "num.ts", line: "count: (n: number) => String(Math.round(n)),", reason: "named formatter fmt.count, reached only through num()" },
  { file: "num.ts", line: "exact: (n: number) => String(n),", reason: "named formatter fmt.exact, reached only through num()" },
  { file: "num.ts", line: "ms: (n: number) => `${Math.round(n)} ms`,", reason: "named formatter fmt.ms, reached only through num()" },
  { file: "num.ts", line: "s: (n: number) => `${n} s`,", reason: "named formatter fmt.s, reached only through num()" },
  { file: "num.ts", line: "pct: (n: number) => `${Math.round(n * 100)}%`,", reason: "named formatter fmt.pct, reached only through num()" },
  { file: "num.ts", line: "ordinal: (n: number) => `#${Math.round(n)}`,", reason: "named formatter fmt.ordinal, reached only through num()" },
  { file: "num.ts", line: "plus: (n: number) => `+${Math.round(n)}`,", reason: "named formatter fmt.plus, reached only through num()" },
  { file: "num.ts", line: "usd: (n: number) => `US$${n}`,", reason: "named formatter fmt.usd, reached only through num()" },
  { file: "num.ts", line: "fixed1: (n: number) => n.toFixed(1),", reason: "named formatter fmt.fixed1, reached only through num()" },
  { file: "num.ts", line: "fixed2: (n: number) => n.toFixed(2),", reason: "named formatter fmt.fixed2, reached only through num()" },
  { file: "num.ts", line: "pct1: (n: number) => `${(n * 100).toFixed(1)}%`,", reason: "named formatter fmt.pct1, reached only through num()" },
  { file: "num.ts", line: "money: (n: number) => (n >= 1e6 ?", reason: "named formatter fmt.money, reached only through num()" },
  { file: "num.ts", line: "dur: (n: number) => (n < 90 ?", reason: "named formatter fmt.dur, reached only through num()" },
  // times: the walker's ALLOW list accepts them ("N min ago", an exact UTC time)
  { file: "format.ts", line: "if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;", reason: "relative time (walker ALLOW: relative time)" },
  { file: "format.ts", line: "if (seconds < 86_400) return `${Math.round(seconds / 3600)} h ago`;", reason: "relative time (walker ALLOW: relative time)" },
  { file: "format.ts", line: "return `${Math.round(seconds / 86_400)} d ago`;", reason: "relative time (walker ALLOW: relative time)" },
  // format.ts helpers kept for the pages outside #8.1 part 2; the Brain, Loop and readiness views no longer call them
  { file: "format.ts", line: "if (n < 1024) return `${n} B`;", reason: "bytes(): used by other pages only" },
  { file: "format.ts", line: "if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KiB`;", reason: "bytes(): used by other pages only" },
  { file: "format.ts", line: "if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(1)} MiB`;", reason: "bytes(): used by other pages only" },
  { file: "format.ts", line: "return `${(n / 1024 ** 3).toFixed(2)} GiB`;", reason: "bytes(): used by other pages only" },
  { file: "format.ts", line: "if (seconds < 90) return `${seconds} s`;", reason: "duration(): used by other pages only" },
  { file: "format.ts", line: "if (seconds < 5400) return `${Math.round(seconds / 60)} min`;", reason: "duration(): used by other pages only" },
  { file: "format.ts", line: "return `${(seconds / 3600).toFixed(1)} h`;", reason: "duration(): used by other pages only" },
  { file: "format.ts", line: "export const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? \"\" : \"s\"}`;", reason: "plural(): used by other pages; the views here use num.ts pl() instead" },
  // identifiers and attribute-only helpers
  { file: "view-brain.ts", line: "h(\"code\", { \"data-ident\": \"\" }, `${e.path}:${e.from}", reason: "an evidence span file:line-line, an identifier rendered in <code data-ident>" },
  { file: "view-loop.ts", line: "const pct = (x: number) => `${Math.round(x * 100)}%`;", reason: "used only for the progress bar's style width and aria-label, never as visible text" },
  { file: "view-library.ts", line: "const share = (n: number) => `${s.entries ? (100 * n / s.entries).toFixed(2) : 0}%`;", reason: "used only for the mix bar's style widths, never as visible text" },
  { file: "brain-hero.ts", line: "canvas.setAttribute(\"aria-label\", mode === \"replay\"", reason: "the canvas's aria-label (screen-reader name of the picture), not visible text; the chips beside it carry the sources" },
  { file: "brain-hero.ts", line: "const weekLabel = (w: string): string =>", reason: "a calendar date (\"5 Oct 2026\"), accepted by the walker's ALLOW list (day date)" },
  // the canvas: pixels, not DOM text; the same counts are in the sourced chips beside the picture
  { file: "brain-hero.ts", line: "export const stepLabel = (k: RegionKey): string => `${RING.indexOf(k) + 1} ${STEP_NAME[k]}`;", reason: "a fixed step label (\"3 Checks\"), rendered as an identifier (data-ident)" },
  { file: "brain-hero.ts", line: "const label = `${RING.indexOf(r.key) + 1} ${small && r.key === \"sentinel\"", reason: "canvas pixels: the fixed step label drawn in the picture" },
  { file: "brain-hero.ts", line: "return v === undefined ? \"—\" : `${v} by then`; }", reason: "canvas pixels: the replay count drawn in the picture (the chip beside it carries the source)" },
  { file: "brain-hero.ts", line: "return r.lit ? String(r.records) : \"no records\";", reason: "canvas pixels: the count drawn in the picture (the chip beside it carries the source)" },
];

export interface Finding { file: string; line: number; text: string; what: string }

const ATTR = new Set(["style", "title", "class", "className", "id", "href", "role", "for", "rows", "colspan", "tabindex", "minlength", "maxlength", "width", "height", "font", "cssText", "lineWidth", "globalAlpha", "shadowBlur", "placeholder", "value", "key"]);
const isAttrName = (n: string) => ATTR.has(n) || n.startsWith("aria-") || n.startsWith("data-");

function propName(n: ts.PropertyName | ts.MemberName): string | null {
  return ts.isIdentifier(n) || ts.isStringLiteral(n) || ts.isPrivateIdentifier(n) ? n.text : null;
}
/** inside an identifier (I(), ident(), stepNo(): rendered with data-ident), an attribute value (an h() attrs entry, el.title = …, setAttribute, dataset, a canvas property), a Map key, a source text, or an Error */
function inNonText(node: ts.Node): boolean {
  for (let p: ts.Node | undefined = node.parent; p; p = p.parent) {
    if (ts.isPropertyAssignment(p)) { const n = propName(p.name); if (n && isAttrName(n)) return true; }
    if (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(p.left)) {
      const n = p.left.name.text; const obj = p.left.expression;
      if (isAttrName(n) || (ts.isPropertyAccessExpression(obj) && (obj.name.text === "style" || obj.name.text === "dataset"))) return true;
    }
    if (ts.isCallExpression(p)) {
      const c = p.expression; const n = ts.isPropertyAccessExpression(c) ? c.name.text : ts.isIdentifier(c) ? c.text : "";
      if (["setAttribute", "I", "ident", "stepNo", "derived", "konst", "live", "Error", "get", "post", "Date", "parse", "find", "includes", "startsWith", "querySelector", "querySelectorAll", "RegExp"].includes(n)) return true;
    }
    if (ts.isNewExpression(p)) return true;
    if (ts.isElementAccessExpression(p) || ts.isAsExpression(p) && ts.isElementAccessExpression(p.parent)) return true;
    if (ts.isFunctionLike(p) || ts.isSourceFile(p)) return false;
  }
  return false;
}

export function scan(webRoot: string): { findings: Finding[]; unused: typeof STATIC_ALLOW; regions: Array<{ file: string; from: number; to: number; reason: string }> } {
  const cfg = ts.getParsedCommandLineOfConfigFile(join(webRoot, "tsconfig.json"), {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} })!;
  const files = SCANNED.map((f) => join(webRoot, "src", f));
  const program = ts.createProgram(files, { ...cfg.options, noEmit: true });
  const checker = program.getTypeChecker();
  const numeric = (e: ts.Expression): boolean => {
    const t = checker.getTypeAtLocation(e);
    const all = t.isUnion() ? t.types : [t];
    return all.some((x) => (x.flags & (ts.TypeFlags.NumberLike | ts.TypeFlags.BigIntLike | ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0);
  };
  const stringy = (e: ts.Expression): boolean => { const t = checker.getTypeAtLocation(e); const all = t.isUnion() ? t.types : [t]; return all.some((x) => (x.flags & ts.TypeFlags.StringLike) !== 0); };
  const findings: Finding[] = []; const regions: Array<{ file: string; from: number; to: number; reason: string }> = [];
  for (const f of SCANNED) {
    const sf = program.getSourceFile(join(webRoot, "src", f))!; const text = readFileSync(join(webRoot, "src", f), "utf8"); const lines = text.split("\n");
    // scan-off regions, by line
    const off: Array<[number, number]> = []; let open: { at: number; reason: string } | null = null;
    lines.forEach((l, i) => { const m = /\/\* no-source-scan: off · (.+?) \*\//.exec(l); if (m) open = { at: i + 1, reason: m[1]! };
      if (/\/\* no-source-scan: on \*\//.test(l) && open) { off.push([open.at, i + 1]); regions.push({ file: f, from: open.at, to: i + 1, reason: open.reason }); open = null; } });
    if (open) regions.push({ file: f, from: (open as { at: number }).at, to: -1, reason: "UNCLOSED REGION" });
    const report = (n: ts.Node, what: string) => {
      const line = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
      if (off.some(([a, b]) => line >= a && line <= b) || inNonText(n)) return;
      findings.push({ file: f, line, text: lines[line - 1]!.trim(), what });
    };
    const visit = (n: ts.Node): void => {
      if (ts.isCallExpression(n)) {
        const c = n.expression;
        if (ts.isIdentifier(c) && c.text === "String" && n.arguments[0] && numeric(n.arguments[0])) report(n, "String(number)");
        if (ts.isPropertyAccessExpression(c) && ["toFixed", "toLocaleString", "toPrecision"].includes(c.name.text)) report(n, `.${c.name.text}()`);
        if (ts.isIdentifier(c) && c.text === "plural") report(n, "plural(number, …)");
        if (ts.isIdentifier(c) && (c.text === "h" || c.text === "s")) n.arguments.slice(2).forEach((a) => { if (!ts.isSpreadElement(a) && numeric(a) && !stringy(a)) report(a, "number as an h() child"); });
      }
      if (ts.isTemplateExpression(n) && !(ts.isTaggedTemplateExpression(n.parent))) for (const sp of n.templateSpans) if (numeric(sp.expression)) report(sp.expression, "number in a template literal");
      if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken && ((stringy(n.left) && numeric(n.right) && !stringy(n.right)) || (stringy(n.right) && numeric(n.left) && !stringy(n.left)))) report(n, "string + number");
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  const allowed = (x: Finding) => STATIC_ALLOW.find((a) => a.file === x.file && x.text.includes(a.line));
  const unused = STATIC_ALLOW.filter((a) => !findings.some((x) => x.file === a.file && x.text.includes(a.line)));
  return { findings: findings.filter((x) => !allowed(x)), unused, regions };
}

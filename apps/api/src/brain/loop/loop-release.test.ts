import { describe, expect, it } from "vitest";
import { loopView } from "./loop.js";
import { validateLedger } from "./validate.js";
import { LEDGER } from "./ledger.generated.js";

// Release subset of the dev branch's loop.test.ts (planner and candidate tests stay on claude/brain-loop-1796403043 @ 44e6dda).
describe("loop release: the committed ledger as the page shows it", () => {
  it("the ledger passes its structural checks", () => { expect(validateLedger(LEDGER)).toEqual([]); });
  it("the view reports every recorded improvement and claims no verified security improvement", () => {
    const v = loopView(LEDGER) as unknown as { improvements: Array<{ id: string; state: string }> };
    expect(v.improvements.map((i) => i.id)).toEqual(LEDGER.improvements.map((i) => i.id));
    expect(LEDGER.improvements.filter((i) => ["LX-0004", "LX-0005", "LX-0006"].includes(i.id)).map((i) => i.state)).toEqual(["failed", "failed", "failed"]);
  });
});

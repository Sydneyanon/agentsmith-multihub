/**
 * GET /v1/brain/library: the understanding map and what drives it, from the generated record (`npm run brain:cycle`). Records only:
 * levels are derived (understanding.ts), proposals ranked by fixed rules (proposals.ts). Never a claim about unseen code.
 */
import { LIBRARY_RECORD } from "./library.generated.js";
import { libraryViewOf } from "./view-shape.js";

export function libraryView() { return libraryViewOf(LIBRARY_RECORD); }
export type LibraryView = ReturnType<typeof libraryView>;

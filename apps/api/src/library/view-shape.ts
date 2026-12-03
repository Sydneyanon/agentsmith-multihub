/** The shape of GET /v1/brain/library around the generated record; kept apart from view.ts so the generator never imports its own output. */
export const LIBRARY_VIEW_VERSION = "agentsmith-library-view/1";
export const LIBRARY_RULE = "Levels are derived from study records by fixed thresholds; nothing above 'understood on real code' exists without a blind result. The library proposes; it never builds, merges or promotes by itself.";
export const libraryViewOf = <T extends object>(record: T) => ({ version: LIBRARY_VIEW_VERSION, rule: LIBRARY_RULE, ...record });

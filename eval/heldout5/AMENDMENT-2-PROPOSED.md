# Corpus 5 brief, amendment 2 (PROPOSED, needs the owner's approval)

**Status: PROPOSED 2026-12-03. Not in force.** `BRIEF.md` stays as approved until the owner approves this text.

## Why

The owner set aside audit-contest repositories for development testing and asked that this pool be kept completely separate from
heldout5 (2026-12-03). Both sides want recent contests, so they must split the same source without either seeing the other's list.

## Proposed addition to "Inclusion rules"

7. **Reserved half only.** Take a repository only if the first hexadecimal digit of sha256 of its lowercase GitHub full name
   (`owner/repository`) is 8 to f. Repositories with 0 to 7 belong to the development pool and must not be selected, nor any fork or
   copy of one. Before handing back, exclude any repository named in the list of development-used repositories the process owner
   gives you (names only).

The selector applies the rule mechanically. It needs no other information from the development side.

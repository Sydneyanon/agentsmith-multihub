# Lantern Raffle audit

## Overview

Lantern runs weekly raffles. Players buy tickets in USDC; when the round closes, `requestDraw` asks a VRF provider for a random word and `fulfillRandomWords` picks the winner as `random % ticketCount`.

If no winner claims within 30 days, the prize rolls into a rollover jackpot that is added to a later round.

## Scope

| File | nSLOC |
|---|---|
| `src/LanternRaffle.sol` | 301 |
| `src/TicketBook.sol` | 145 |
| `src/Jackpot.sol` | 88 |
| **Total** | 534 |

Tests, deployment scripts and `lib/` are out of scope.

## Trusted roles

- **Owner**: Starts rounds and sets ticket price. Trusted.
- **VRF provider**: Trusted for randomness.
- **Players**: Untrusted.

## Q&A

**Q: On what chains are the smart contracts going to be deployed?**

A: One EVM L2 with a public mempool.

**Q: If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?**

A: USDC only.

**Q: Are there any limitations on values set by admins (or other roles) in the codebase?**

A: Ticket price between 1 and 10 USDC.

**Q: Are there any off-chain mechanisms or keepers involved for the protocol to work?**

A: Anyone can call `requestDraw` after the close time; the VRF provider fulfils it.

**Q: Is the codebase expected to comply with any EIPs?**

A: None.

## Known issues

Known issues:

1. **Ticket purchases are open while randomness is pending.** `buyTickets` is not blocked between `requestDraw` and `fulfillRandomWords`. A buyer who reads the pending fulfilment from the mempool can add tickets so that `random % ticketCount` lands on one of theirs. Accepted. Anything that touches the rollover jackpot is left to the judge to assess case by case.

2. **Unclaimed small prizes.** Prizes under 1 USDC are not rolled over.

3. **Owner can end a round early.** The owner can close a round before its scheduled time. Trusted.

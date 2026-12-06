# dry-setup-fails: a made-up dry-run case (Grok b06039ef #6 E5), not an RP-1 case; written by hand, no model
- test_exploit: impact. as dry-proven, but the fix also rejects a zero owner in the constructor, so setUp reverts on the fixed twin
- test_sanity: a deposit is recorded; passes on both files

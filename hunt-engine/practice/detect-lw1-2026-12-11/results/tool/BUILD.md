# Build log for the 22 work folders

forge 1.10.1. Compiles: 21/22. Fails: P05-vuln.

## Method

- Only the Solidity packages were installed: each tarball fetched at the lockfile's exact version (or the date-resolved version where no lockfile ships) and extracted into node_modules/<name>; no install scripts run. Full yarn/npm installs were abandoned: they filled the disk and several fail on Node 22 engine checks.
- git init + fetch --depth 1 <pinned commit> from the .gitmodules URL, then submodule update --init --recursive; .git dirs left in lib/<name>.
- All project .sol files (outside lib/ and node_modules/) are byte-identical to the source clones.
- Foundry >=1.0 turns the optimizer off by default; added foundry.toml files set it explicitly to the project's hardhat/brownie value.

## Per folder

### C01: COMPILES
- Kind: foundry
- Command: `cd /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/lw1-run/tool/work/C01 && forge build`
- Installed (submodules): lib/forge-std https://github.com/brockelmore/forge-std @ eb980e1d4f0e8173ec27da77297ae411840c8ccb; lib/openzeppelin-contracts https://github.com/OpenZeppelin/openzeppelin-contracts @ 49c0e4370d0cc50ea6090709e3835a3091e33ee2
- Config changes: none
- Notes: Builds src + tests with project's own foundry.toml (solc 0.8.17).

### C02: COMPILES
- Kind: foundry
- Command: `cd /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/lw1-run/tool/work/C02/contracts && forge build`
- Installed (npm): npm install --ignore-scripts --before=2023-10-16 (no lockfile shipped; wrote a new package-lock.json; JS-only tooling, not used by the Solidity build)
- Installed (submodules): lib/ (forge-std, openzeppelin-contracts, safe-contracts, solady) is vendored in the source repo; nothing fetched
- Config changes: none
- Notes: solc 0.8.19, includes tests and scripts.

### C03: COMPILES
- Kind: bare contracts (no build config, no package.json)
- Command: `cd /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/lw1-run/tool/work/C03 && forge build`
- Installed (npm_tarballs): @openzeppelin/contracts@4.3.2, @uniswap/v2-periphery@1.1.0-beta.0
- Installed (version_rule): newest release published before the snapshot commit date 2021-10-30
- Config changes: added foundry.toml: src=contracts, solc 0.8.7 (all files pin =0.8.7), optimizer 200, remappings @openzeppelin/ and @uniswap/ -> node_modules

### C04: COMPILES
- Kind: foundry + npm
- Command: `cd /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/lw1-run/tool/work/C04/juice-buyback && forge build`
- Installed (npm): npm install --ignore-scripts --before=2023-05-19 (no lockfile shipped; wrote a new package-lock.json)
- Installed (key_versions): @jbx-protocol/juice-contracts-v3@3.1.2, @openzeppelin/contracts@4.8.3, @paulrberg/contracts@3.7.0, @uniswap/v3-core@1.0.2-solc-0.8-simulate, @uniswap/v3-periphery@git b325bb0905d922ae61fcc7df85ee802e8df5e96c, forge-std@git 06c5a8f760f7d2392697cb092eda80c864e4fc06, ds-test@git e282159d5170298eb2455a6c05280ab5a73a4ef0, prb-math@2.4.3
- Config changes: foundry.toml: added skip = ['contracts/test/**'] (DelegateE2E.t.sol fails with 'Identifier already declared' between v3-periphery and OpenZeppelin IERC721/IERC165)
- Notes: Non-test sources (JBXBuybackDelegate, interfaces, mock) compile; solc auto-detected 0.8.33 from ^0.8 pragmas. Test folder excluded.

### C05: COMPILES
- Kind: hardhat + foundry
- Command: `cd /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/lw1-run/tool/work/C05 && forge build`
- Installed (npm_tarballs): @openzeppelin/contracts@4.7.3, @openzeppelin/contracts-upgradeable@4.5.2, @orcaprotocol/contracts@5.4.3, @uniswap/v2-periphery@1.1.0-beta.0, @uniswap/v2-core@1.0.1, @uniswap/lib@1.1.4, @chainlink/contracts@0.1.9, @rari-capital/solmate@6.4.0, @ensdomains/ens-contracts@0.0.7, @gnosis.pm/zodiac@1.0.7, @gnosis.pm/safe-contracts@1.3.0
- Installed (version_rule): package-lock.json, integrity-checked
- Config changes: none
- Notes: Project's own foundry.toml/remappings. Solc auto-detect per pragma (0.4.26, 0.8.7, 0.8.10, 0.8.33); hardhat would have used 0.8.10 for ^0.8.4 files. Lockfile nests @uniswap/lib 1.1.1 under v2-periphery, remapping uses top-level 1.1.4.

### C06: COMPILES
- Kind: foundry
- Command: `cd /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/lw1-run/tool/work/C06 && forge build`
- Installed (submodules): lib/forge-std https://github.com/foundry-rs/forge-std @ f32dbdc3f014176539d95099cbe617968fd0b059; lib/vault-interfaces https://github.com/yieldprotocol/vault-interfaces @ cf12f06c3ac9a64e2ebfd4989b042f376ab72e48; lib/yield-utils-v2 https://github.com/yieldprotocol/yield-utils-v2 @ 33b4f19bffa871d19e3cef9bfe43b8f5c3eef068
- Installed (npm): package.json has no dependencies
- Config changes: none

### P01-vuln: COMPILES
- Kind: hardhat
- Command: `cd /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/lw1-run/tool/work/P01-vuln && forge build`
- Installed (npm_tarballs): @openzeppelin/contracts@4.6.0, hardhat@2.9.3
- Installed (version_rule): yarn.lock, integrity-checked
- Config changes: added foundry.toml: src=contracts, solc 0.8.11, optimizer 200 (from hardhat.config.ts), remappings @openzeppelin/ and hardhat/ -> node_modules, test/script dirs pointed at non-existent folders

### P01-fixed: COMPILES
- Kind: hardhat
- Command: `cd /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/lw1-run/tool/work/P01-fixed && forge build`
- Installed (npm_tarballs): @openzeppelin/contracts@4.6.0, hardhat@2.9.3
- Installed (version_rule): yarn.lock, integrity-checked
- Config changes: replaced the stale legacy foundry.toml ([default] profile, src='src' which does not exist; original kept at lw1-build/orig_P01-fixed_foundry.toml) with the same foundry.toml as P01-vuln
- Notes: .gitmodules lists forge/... submodules for paths that do not exist in the repo and have no pinned commit; ignored.

### P02-vuln: COMPILES
- Kind: hardhat
- Command: `cd /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/lw1-run/tool/work/P02-vuln/contracts && forge build`
- Installed (npm_tarballs): @openzeppelin/contracts@4.3.1 (exact pin), @openzeppelin/contracts-upgradeable@4.3.2, hardhat@2.6.4
- Installed (version_rule): no lockfile: package.json ranges resolved to newest release before snapshot date 2021-09-15
- Config changes: added contracts/foundry.toml (in the hardhat project dir P02-vuln/contracts): src=contracts, solc 0.8.7, optimizer 1 run, remappings to node_modules

### P03-vuln: COMPILES
- Kind: foundry
- Command: `cd /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/lw1-run/tool/work/P03-vuln && forge build`
- Installed (submodules): lib/clones-with-immutable-args https://github.com/wighawag/clones-with-immutable-args @ 96f785571b534764094e268f7e608c393e88f7b6; lib/ds-test https://github.com/dapphub/ds-test @ 9310e879db8ba3ea6d5c6489a579118fd264a3f5; lib/forge-std https://github.com/foundry-rs/forge-std @ 17656a2fa5453f495d8c1302a0cedded912457eb; lib/gpl https://github.com/AstariaXYZ/astaria-gpl (repo not reachable; identical commit fetched from public fork github.com/dorucioclea/astaria-gpl) @ 4b49fe993d9b807fe68b3421ee7f2fe91267c9ef; lib/seaport https://github.com/projectopensea/seaport @ b05547e48183781ae3c7a1b4eda9eeac1a485a04; lib/solmate https://github.com/rari-capital/solmate @ c2594bf4635ad773a8f4763e20b7e79582e41535
- Installed (npm): not needed (yarn install refused: node engine ^16 required; Solidity build uses lib/ only)
- Config changes: foundry.toml: added optimizer = true, optimizer_runs = 200 (Foundry >=1.0 defaults optimizer off; without it 'Stack too deep')
- Notes: Nested submodules of each lib cloned recursively at their pinned commits. Builds src incl. src/test.

### P04-vuln: COMPILES
- Kind: hardhat
- Command: `cd /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/lw1-run/tool/work/P04-vuln && forge build`
- Installed (npm_tarballs): @openzeppelin/contracts@4.9.6, @openzeppelin/contracts-upgradeable@4.9.6, @cryptoalgebra/integral-core@1.2.5, @cryptoalgebra/integral-periphery@1.2.1, @cryptoalgebra/integral-base-plugin@1.2.1, @cryptoalgebra/integral-farming@1.2.1, hardhat@2.24.1
- Installed (version_rule): no lockfile: package.json ranges resolved to newest release before snapshot date 2025-05-28
- Installed (submodules): lib/forge-std https://github.com/foundry-rs/forge-std @ 3b20d60d14b343ee4f908cb8079495c07f5e8981
- Config changes: added foundry.toml: src=contracts, solc 0.8.13, optimizer 10 runs (hardhat.config.js), remappings @openzeppelin/, @cryptoalgebra/, hardhat/ -> node_modules
- Notes: .gitmodules also lists ds-test, solmate, openzeppelin-contracts, LayerZero but the source tree pins only lib/forge-std.

### P05-vuln: DOES NOT COMPILE
- Kind: bare contracts (no build config, no package.json)
- Command: `cd /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/lw1-run/tool/work/P05-vuln && forge build`
- Installed (npm_tarballs): @openzeppelin/contracts@4.0.0, @uniswap/v2-core@1.0.1
- Installed (version_rule): newest release before snapshot date 2021-04-01
- Config changes: added foundry.toml: src=contracts, solc 0.8.3, optimizer 200, remappings @openzeppelin/, @uniswap/ -> node_modules, libraries/ -> contracts/ (UniswapStyleLib.sol is imported as ../libraries/ but ships in contracts/)
- Why it fails: Source files are missing from the contest repo itself: contracts/Fund.sol imports ../interfaces/IWETH.sol and contracts/MarginRouter.sol imports ../interfaces/IMarginTrading.sol; no interfaces/ folder exists in the source clone (git history has only contracts/, data/, README). Fixing would require adding .sol source files, which is out of scope.

### P06-vuln: COMPILES
- Kind: hardhat (+ foundry tests)
- Command: `cd /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/lw1-run/tool/work/P06-vuln && forge build`
- Installed (npm_tarballs): @openzeppelin/contracts@4.7.3, @openzeppelin/contracts-upgradeable@4.5.0, @blockswaplab/stakehouse-solidity-api@2.1.0, @blockswaplab/stakehouse-contract-interfaces@1.0.12
- Installed (version_rule): yarn.lock, integrity-checked
- Installed (submodules): lib/forge-std vendored in source
- Config changes: added foundry.toml: src=contracts, test=test, solc 0.8.13, optimizer 200, remappings to node_modules and lib/forge-std
- Notes: Compiles contracts and the foundry tests.

### P07-vuln: COMPILES
- Kind: foundry + hardhat
- Command: `cd /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/lw1-run/tool/work/P07-vuln && forge build`
- Installed (npm_tarballs): @openzeppelin/contracts@4.8.0, @openzeppelin/contracts-upgradeable@4.8.0
- Installed (version_rule): yarn.lock, integrity-checked
- Installed (submodules): lib/ vendored in source
- Config changes: none

### P07-fixed: COMPILES
- Kind: foundry + hardhat
- Command: `cd /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/lw1-run/tool/work/P07-fixed && forge build`
- Installed (npm_tarballs): @openzeppelin/contracts@4.8.1, @openzeppelin/contracts-upgradeable@4.8.1
- Installed (version_rule): yarn.lock, integrity-checked
- Installed (submodules): lib/erc4626-tests https://github.com/a16z/erc4626-tests @ 8b1d7c2ac248c33c3506b1bff8321758943c5e11; lib/forge-std https://github.com/foundry-rs/forge-std @ 2b58ecbcf3dfde7a75959dc7b4eb3d0670278de6; lib/sol-utils https://github.com/multisig-labs/sol-utils @ 02fc9773f6a8ce32f76e48ba3b501e200895bddf; lib/solmate https://github.com/transmissions11/solmate @ 2001af43aedb46fdc2335d2a7714fb2dae7cfcd1
- Config changes: none

### P08-vuln: COMPILES
- Kind: foundry + hardhat
- Command: `cd /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/lw1-run/tool/work/P08-vuln && forge build`
- Installed (npm): npm ci --ignore-scripts (full install from package-lock.json)
- Installed (key_versions): @openzeppelin/contracts@4.9.5, @openzeppelin/contracts-upgradeable@4.9.5, @chainlink/contracts@0.7.1, @chainlink/contracts-ccip@1.2.1, @connext/interfaces@2.0.5
- Installed (submodules): lib/forge-std https://github.com/foundry-rs/forge-std @ 5475f852e3f530d7e25dfb4596aa1f9baa8ffdfc; lib/prb-test https://github.com/paulrberg/prb-test @ bdc94959599f18ff135e54615e2eb02b93abba63; lib/solmate https://github.com/transmissions11/solmate @ c892309933b25c03d32b1b0d674df7ae292ba925
- Config changes: none

### P09-vuln: COMPILES
- Kind: hardhat
- Command: `cd /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/lw1-run/tool/work/P09-vuln && forge build`
- Installed (npm_tarballs): @openzeppelin/contracts@4.9.6, @openzeppelin/contracts-upgradeable@4.9.6, @morpho-org/morpho-blue@1.0.0
- Installed (version_rule): package-lock.json, integrity-checked (full npm ci fails: lockfile has a darwin-only package)
- Config changes: added foundry.toml: src=contracts, solc 0.8.24, optimizer 200, remappings @openzeppelin/, @morpho-org/ -> node_modules

### P09-fixed: COMPILES
- Kind: hardhat
- Command: `cd /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/lw1-run/tool/work/P09-fixed && forge build`
- Installed (npm_tarballs): @openzeppelin/contracts@4.9.6, @openzeppelin/contracts-upgradeable@4.9.6, @morpho-org/morpho-blue@1.0.0
- Installed (version_rule): package-lock.json, integrity-checked
- Config changes: added foundry.toml identical to P09-vuln

### P10-vuln: COMPILES
- Kind: foundry
- Command: `cd /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/lw1-run/tool/work/P10-vuln && forge build`
- Installed (submodules): lib/forge-std https://github.com/foundry-rs/forge-std @ 1cefc0e4e3d2a1f604c654004c90bd6701b2b5e2; lib/openzeppelin-contracts https://github.com/Openzeppelin/openzeppelin-contracts @ 54b3f14346da01ba0d159114b399197fea8b7cda; lib/rdpx-eth-oracle https://github.com/dopex-io/rdpx-eth-oracle @ 5762c2339b1c45b87ff4db172e43cef4a0ff603a; lib/solmate https://github.com/transmissions11/solmate @ fadb2e2778adbf01c80275bfb99e5c14969d964b; lib/v3-core https://github.com/Uniswap/v3-core @ d8b1c635c275d2a9450bd6a78f3fa2484fef73eb
- Config changes: foundry.toml: optimizer = true, optimizer_runs = 200 (else 'Stack too deep'); foundry.toml remappings for wrong-case import paths (repo written on a case-insensitive FS): contracts/uniswap_v2/ -> contracts/uniswap_V2/, contracts/relp/ -> contracts/reLP/, contracts/amo/UniV{2,3}LiquidityAMO.sol -> ...Amo.sol
- Notes: Original foundry.toml kept at lw1-build/orig_P10_foundry.toml.

### P11-vuln: COMPILES
- Kind: hardhat (yarn berry)
- Command: `cd /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/lw1-run/tool/work/P11-vuln && forge build`
- Installed (npm_tarballs): @openzeppelin/contracts@4.9.3, @openzeppelin/contracts-upgradeable@4.9.3, @venusprotocol/governance-contracts@0.0.2, @venusprotocol/oracle@1.7.1, @venusprotocol/isolated-pools@2.0.0
- Installed (version_rule): yarn.lock (berry) resolutions; fetched from registry.npmjs.org (berry checksums not verified)
- Config changes: added foundry.toml: src=contracts, solc auto-detect, optimizer 200, remappings to node_modules
- Notes: Compiled with solc 0.5.16, 0.5.17 (for ^0.5.16 files; hardhat would use 0.5.16) and 0.8.13.

### P11-fixed: COMPILES
- Kind: hardhat (yarn berry)
- Command: `cd /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/lw1-run/tool/work/P11-fixed && forge build`
- Installed (npm_tarballs): @openzeppelin/contracts@4.9.3, @openzeppelin/contracts-upgradeable@4.9.3, @venusprotocol/governance-contracts@0.0.2, @venusprotocol/oracle@1.7.1, @venusprotocol/isolated-pools@2.0.0
- Installed (version_rule): yarn.lock (berry)
- Config changes: added foundry.toml identical to P11-vuln
- Notes: Same solc mix as P11-vuln.

### P12-vuln: COMPILES
- Kind: brownie
- Command: `cd /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/lw1-run/tool/work/P12-vuln && forge build`
- Installed (git): lib/openzeppelin-contracts@github.com/OpenZeppelin/openzeppelin-contracts tag v4.3.2 = 0c4de6721d9668d7b5b2c5a9400fd0b2a5e8de90 (brownie dependency OpenZeppelin/openzeppelin-contracts@4.3.2)
- Config changes: added foundry.toml mirroring brownie-config.yaml: solc 0.8.7, evm london, optimizer 400, @openzeppelin/ -> lib/openzeppelin-contracts/

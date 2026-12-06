/**
 * RULES-1: the first invariant / property rules library (study material: MODERN-LIB, incidents dated 2023-01-01..2025-12-31 only,
 * TSK decision 29). Each rule names its technique class and the MODERN-LIB entries that motivate it (by id; no exploit code is
 * copied), states the property in plain English, says which code shapes it applies to, and carries a Solidity template that the
 * harness generator (harness.ts) turns into ONE harness contract usable by both Medusa (`property_*`) and Echidna (`echidna_*`).
 *
 * A broken rule is a LEAD, not a finding: it says "this sequence of calls breaks a property that real 2023-2025 exploits broke".
 * The harness uses mocks (RulesMocks.sol): fair price 1 tokenA = 1 tokenB, a zero-fee constant-product pair anyone can move, a
 * fixed feed, an attacker-made counterparty that answers any call, and three actors (attacker, victim, stranger).
 */
export const CATALOGUE_SCHEMA = "agentsmith-fuzz-rules/1";
export const CATALOGUE_VERSION = "rules-1.2"; // 1.1: R10 allows 1 wei of rounding (e2e-1 false break on a 2-wei harvest); 1.2: R09 gains a swap-back action (Medusa missed R09 in e2e-1 and e2e-2)

export type TechniqueClass =
  | "vault-share-inflation" | "precision-rounding" | "token-mechanics" | "oracle-manipulation" | "slippage-mev" | "reentrancy"
  | "read-only-reentrancy" | "callback-trust" | "arbitrary-call" | "access-control-initializer" | "solvency-liquidation"
  | "reward-accounting" | "amm-math";

/** how a bound role's arguments are filled: the template passes a Solidity expression for each kind it uses */
export type ArgKind = "AMT" | "ACTOR" | "SHARES" | "TOKEN" | "IDS" | "ID" | "OUT0" | "OUT1" | "TO" | "EMPTY";
export type RoleAlt = { names: string[]; params: string[]; args: ArgKind[] };
export type RoleSpec = { role: string; kind: "view" | "state" | "payable" | "any"; alts: RoleAlt[]; optional?: boolean };
export type Mock = "tokenA" | "tokenB" | "pair" | "feed";
export type Caller = "attacker" | "victim" | "stranger" | "owner";
/** generic actions over the target's state-changing functions, with fuzzed arguments (address arguments drawn from the actor/mock pool) */
export type SurfaceSpec = { callers: Caller[]; include?: RegExp; exclude?: RegExp; max?: number; pre?: string; post?: string; /** the deployer calls each surface function once in setup, with owner arguments */ ownerFirst?: boolean };
/** functions picked by a parameter NAME (e.g. a caller-supplied pool), called by the attacker with that parameter overridden */
export type EntrySpec = { paramName: RegExp; addressExpr: string; needsBytes?: boolean; bytesExpr?: string; max?: number; post?: string; pre?: string };

export type BuildCtx = {
  /** abi.encodeWithSignature(...) for a bound role, filling its arguments by kind */
  enc(role: string, vals: Partial<Record<ArgKind, string>>): string;
  has(role: string): boolean;
  /** Solidity expression hashing every privileged zero-arg / one-address getter of the target (R18) */
  privHash: string;
};
export type RuleBuild = { state?: string; setup?: string; actions?: string; property: string };

export type Rule = {
  id: string; slug: string; title: string; class: TechniqueClass;
  /** MODERN-LIB entry ids (eval/brief/MODERN-LIB/manifest.json on claude/modern-lib) */
  entries: string[];
  statement: string; appliesWhen: string;
  roles: RoleSpec[]; ctorNeeds?: Mock[]; needsEth?: boolean;
  /** at least one must match the source text of the target or its bases */
  triggers?: RegExp[];
  /** bind any known third-party callback signature the target implements (R14) */
  callbacks?: boolean;
  entry?: EntrySpec; surface?: SurfaceSpec;
  build(ctx: BuildCtx): RuleBuild;
};

export const KNOWN_CALLBACKS = [
  "uniswapV3SwapCallback(int256,int256,bytes)", "pancakeV3SwapCallback(int256,int256,bytes)", "algebraSwapCallback(int256,int256,bytes)",
  "uniswapV3FlashCallback(uint256,uint256,bytes)", "uniswapV3MintCallback(uint256,uint256,bytes)", "uniswapV2Call(address,uint256,uint256,bytes)",
  "pancakeCall(address,uint256,uint256,bytes)", "onFlashLoan(address,address,uint256,uint256,bytes)", "receiveFlashLoan(address[],uint256[],uint256[],bytes)",
  "executeOperation(address,uint256,uint256,address,bytes)", "executeOperation(address[],uint256[],uint256[],address,bytes)", "unlockCallback(bytes)", "lockAcquired(bytes)",
];

/** zero-arg getters whose value is privileged configuration (R18) */
export const PRIVILEGED_VIEW = /owner|admin|gov|guardian|operator|minter|oracle|feed|treasury|fee|pause|implementation|root|forwarder|signer|threshold|quorum|keeper|manager|controller|cap|limit|whitelist|blacklist|allowlist|denylist|authority/i;
/** one-address getters that grant a role (checked at the stranger's and attacker's addresses) */
export const PRIVILEGED_ROLE_VIEW = /admin|owner|minter|operator|whitelist|allowlist|authori[sz]ed|auth|keeper|manager|guardian|isRole|trusted|signer/i;

// ------------------------------------------------------------------------------------------------ shared role specs
const R = {
  deposit4626: { role: "deposit", kind: "state", alts: [{ names: ["deposit"], params: ["uint256", "address"], args: ["AMT", "ACTOR"] }, { names: ["deposit", "mint"], params: ["uint256"], args: ["AMT"] }] } as RoleSpec,
  redeem: { role: "redeem", kind: "state", alts: [{ names: ["redeem"], params: ["uint256", "address", "address"], args: ["SHARES", "ACTOR", "ACTOR"] }, { names: ["redeem", "burn", "withdrawShares"], params: ["uint256"], args: ["SHARES"] }] } as RoleSpec,
  withdrawAssets: { role: "withdraw", kind: "state", alts: [{ names: ["withdraw"], params: ["uint256", "address", "address"], args: ["AMT", "ACTOR", "ACTOR"] }, { names: ["redeemUnderlying", "withdrawUnderlying"], params: ["uint256"], args: ["AMT"] }] } as RoleSpec,
  mint4626: { role: "mint", kind: "state", alts: [{ names: ["mint"], params: ["uint256", "address"], args: ["SHARES", "ACTOR"] }] } as RoleSpec,
  shares: { role: "shares", kind: "view", alts: [{ names: ["balanceOf", "sharesOf", "shareBalance"], params: ["address"], args: ["ACTOR"] }] } as RoleSpec,
  totalAssets: { role: "totalAssets", kind: "view", alts: [{ names: ["totalAssets", "totalUnderlying", "totalPooled", "getTotalAssets", "balance"], params: [], args: [] }] } as RoleSpec,
  totalSupply: { role: "totalSupply", kind: "view", alts: [{ names: ["totalSupply", "totalShares"], params: [], args: [] }] } as RoleSpec,
};
const vaultEntries = ["ml-20230415-hundredfinance", "ml-20231101-onyxprotocol", "ml-20240514-sonne-finance", "ml-20230617-midascapitalxyz", "ml-20250227-venus-zksync", "ml-20231013-wiselending"];

/** the vault actions shared by R01-R05: attacker deposit / donate / redeem, victim deposit / redeem; `wrap` adds pre/post code */
function vaultActions(c: BuildCtx, o: { wrapPre?: string; wrapPost?: string; checkMint?: boolean } = {}): string {
  const pre = o.wrapPre ?? ""; const post = o.wrapPost ?? "";
  const dep = (who: string) => `function act_${who}_deposit(uint256 x) public {${pre}
        uint256 a = _amt(x);
        (, uint256 s0) = _viewU(target, ${c.enc("shares", { ACTOR: `address(${who})` })});
        (bool ok, ) = ${who}.exec(target, ${c.enc("deposit", { AMT: "a", ACTOR: `address(${who})` })}, 0);
        (, uint256 s1) = _viewU(target, ${c.enc("shares", { ACTOR: `address(${who})` })});
        ${o.checkMint ? "if (ok && s1 <= s0) violated = true;" : "ok; s0; s1;"}${post}
    }`;
  const red = (who: string) => c.has("redeem") ? `function act_${who}_redeem(uint256 pct) public {${pre}
        (, uint256 s) = _viewU(target, ${c.enc("shares", { ACTOR: `address(${who})` })});
        uint256 r = pct % 2 == 0 ? s : (s * (pct % 100 + 1)) / 100;
        if (r == 0) return;
        ${who}.exec(target, ${c.enc("redeem", { SHARES: "r", ACTOR: `address(${who})` })}, 0);${post}
    }` : "";
  return [dep("attacker"), dep("victim"), red("attacker"), red("victim"), `function act_attacker_donate(uint256 x) public {${pre}
        attacker.exec(address(tokenA), abi.encodeWithSignature("transfer(address,uint256)", target, _amt(x)), 0);${post}
    }`].filter(Boolean).join("\n    ");
}

// ------------------------------------------------------------------------------------------------ the rules
export const RULES: Rule[] = [
  {
    id: "R01", slug: "vault_no_free_value", title: "Vault round trip gives no free value", class: "vault-share-inflation", entries: vaultEntries,
    statement: "Whatever an attacker deposits, donates and redeems, and whatever a victim deposits in between, the attacker never ends with more of the asset than it started with.",
    appliesWhen: "A share vault: deposit(assets[,receiver]) + redeem(shares[,receiver,owner]) + balanceOf(address), with the asset token passed to the constructor.",
    roles: [R.deposit4626, R.redeem, R.shares], ctorNeeds: ["tokenA"],
    build: (c) => ({ actions: vaultActions(c), property: "return _balA(address(attacker)) <= FUND;" }),
  },
  {
    id: "R02", slug: "vault_nonzero_mint", title: "A successful deposit always mints shares", class: "vault-share-inflation",
    entries: ["ml-20231013-wiselending", "ml-20240514-sonne-finance", "ml-20250227-venus-zksync", "ml-20230415-hundredfinance"],
    statement: "A deposit that succeeds with a non-zero amount mints a non-zero number of shares, including after donations and when the supply is tiny (first-depositor theft).",
    appliesWhen: "A share vault with deposit(...) and a share balance getter; the asset token is a constructor argument.",
    roles: [R.deposit4626, R.shares, { ...R.redeem, optional: true }], ctorNeeds: ["tokenA"],
    build: (c) => ({ actions: vaultActions(c, { checkMint: true }), property: "return !violated;" }),
  },
  {
    id: "R03", slug: "vault_withdraw_burns", title: "Withdrawing assets always burns shares", class: "precision-rounding",
    entries: ["ml-20230415-hundredfinance", "ml-20231101-onyxprotocol", "ml-20230617-midascapitalxyz", "ml-20231110-raft-fi"],
    statement: "withdraw(assets) that pays out a non-zero amount burns a non-zero number of shares: the share amount rounds up, against the caller.",
    appliesWhen: "A vault or market with withdraw(assets,receiver,owner) or redeemUnderlying(assets), a deposit and a share balance getter.",
    roles: [R.deposit4626, R.withdrawAssets, R.shares, { ...R.redeem, optional: true }], ctorNeeds: ["tokenA"],
    build: (c) => ({
      actions: vaultActions(c) + `
    function act_attacker_withdraw(uint256 x) public {
        uint256 a = _amt(x);
        (, uint256 s0) = _viewU(target, ${c.enc("shares", { ACTOR: "address(attacker)" })});
        uint256 b0 = _balA(address(attacker));
        (bool ok, ) = attacker.exec(target, ${c.enc("withdraw", { AMT: "a", ACTOR: "address(attacker)" })}, 0);
        (, uint256 s1) = _viewU(target, ${c.enc("shares", { ACTOR: "address(attacker)" })});
        if (ok && _balA(address(attacker)) > b0 && s1 >= s0) violated = true;
    }`,
      property: "return !violated;",
    }),
  },
  {
    id: "R04", slug: "vault_price_step", title: "Share price cannot jump within one call", class: "vault-share-inflation",
    entries: ["ml-20240102-radiantcapital", "ml-20231018-hopelend", "ml-20240514-sonne-finance", "ml-20230413-yearnfinance"],
    statement: "With at least 1e6 shares outstanding, no single call (deposit, redeem, or a plain token transfer to the vault) more than doubles totalAssets/totalSupply.",
    appliesWhen: "A vault exposing totalAssets() and totalSupply() and a deposit function; the asset token is a constructor argument.",
    roles: [R.deposit4626, R.shares, R.totalAssets, R.totalSupply, { ...R.redeem, optional: true }], ctorNeeds: ["tokenA"],
    build: (c) => ({
      state: `function _pps() internal view returns (bool ok, uint256 ts, uint256 p) {
        (bool a, uint256 ta) = _viewU(target, ${c.enc("totalAssets", {})});
        (bool b, uint256 s) = _viewU(target, ${c.enc("totalSupply", {})});
        if (!a || !b || s == 0) return (false, s, 0);
        return (true, s, (ta * 1e18) / s);
    }
    function _step(bool okb, uint256 tsb, uint256 pb) internal {
        (bool oka, , uint256 pa) = _pps();
        if (okb && oka && tsb >= 1e6 && pa > 2 * pb) violated = true;
    }`,
      actions: vaultActions(c, { wrapPre: "\n        (bool okb, uint256 tsb, uint256 pb) = _pps();", wrapPost: "\n        _step(okb, tsb, pb);" }),
      property: "return !violated;",
    }),
  },
  {
    id: "R05", slug: "vault_mint_pays", title: "Every entry point pays for its shares", class: "vault-share-inflation",
    entries: ["ml-20250617-metapool"],
    statement: "mint(shares) takes at least half the pro-rata asset value of the shares it mints (a loose bound that tolerates virtual shares and rounding, and fails when mint takes nothing).",
    appliesWhen: "An ERC4626-style vault with mint(shares,receiver), totalAssets(), totalSupply(), a deposit and a share balance getter.",
    roles: [R.deposit4626, R.mint4626, R.shares, R.totalAssets, R.totalSupply, { ...R.redeem, optional: true }], ctorNeeds: ["tokenA"],
    build: (c) => ({
      actions: vaultActions(c) + `
    function act_attacker_mint(uint256 x) public {
        uint256 s = _amt(x);
        (bool a, uint256 ta) = _viewU(target, ${c.enc("totalAssets", {})});
        (bool b, uint256 ts) = _viewU(target, ${c.enc("totalSupply", {})});
        uint256 b0 = _balA(address(attacker));
        (bool ok, ) = attacker.exec(target, ${c.enc("mint", { SHARES: "s", ACTOR: "address(attacker)" })}, 0);
        if (!ok || !a || !b) return;
        uint256 b1 = _balA(address(attacker));
        uint256 spent = b1 < b0 ? b0 - b1 : 0;
        if (ts == 0) { if (spent == 0) violated = true; }
        else if (spent * ts * 2 < s * ta) violated = true;
    }`,
      property: "return !violated;",
    }),
  },
  {
    id: "R06", slug: "ledger_solvent", title: "Credited balances are backed by real tokens", class: "precision-rounding",
    entries: ["ml-20250328-alkimiya-io", "ml-20230315-poolz", "ml-20240130-mimspell"],
    statement: "For any deposits and withdrawals, the balances the contract credits to users sum to no more than the tokens it actually holds (catches unsafe casts, unchecked maths and credit/pull mismatches).",
    appliesWhen: "A ledger with deposit(uint256), withdraw(uint256) and a per-user balance getter; the token is a constructor argument.",
    roles: [
      { role: "deposit", kind: "state", alts: [{ names: ["deposit", "stake", "supply", "lock", "fund"], params: ["uint256"], args: ["AMT"] }] },
      { role: "withdraw", kind: "state", alts: [{ names: ["withdraw", "unstake", "unlock", "redeem"], params: ["uint256"], args: ["AMT"] }] },
      { role: "credit", kind: "view", alts: [{ names: ["balances", "balanceOf", "deposits", "deposited", "userBalance", "stakedOf", "staked", "balanceOfUser", "credit"], params: ["address"], args: ["ACTOR"] }] },
    ],
    ctorNeeds: ["tokenA"],
    build: (c) => ({
      actions: `function act_deposit(uint256 w, uint256 x) public { _actor(w).exec(target, ${c.enc("deposit", { AMT: "_amt(x)" })}, 0); }
    function act_withdraw(uint256 w, uint256 x) public { _actor(w).exec(target, ${c.enc("withdraw", { AMT: "_amt(x)" })}, 0); }
    function act_withdraw_all(uint256 w) public {
        RulesActor a = _actor(w);
        (, uint256 b) = _viewU(target, ${c.enc("credit", { ACTOR: "address(a)" })});
        a.exec(target, ${c.enc("withdraw", { AMT: "b" })}, 0);
    }`,
      property: `(, uint256 u1) = _viewU(target, ${c.enc("credit", { ACTOR: "address(attacker)" })});
        (, uint256 u2) = _viewU(target, ${c.enc("credit", { ACTOR: "address(victim)" })});
        return u1 / 2 + u2 / 2 <= _balA(target) / 2 + 1;`,
    }),
  },
  {
    id: "R07", slug: "token_conservation", title: "Token transfers conserve supply (incl. self-transfer)", class: "token-mechanics",
    entries: ["ml-20240321-sss", "ml-20230130-bevo", "ml-20230203-spherax-usds"],
    statement: "After any transfers between known holders, including transfers to oneself and zero-amount transfers, the sum of their balances never exceeds totalSupply.",
    appliesWhen: "The target is a token: transfer(address,uint256), balanceOf(address), totalSupply(); the deployer receives the initial supply (or a mint(address,uint256) exists).",
    roles: [
      { role: "transfer", kind: "state", alts: [{ names: ["transfer"], params: ["address", "uint256"], args: ["TO", "AMT"] }] },
      { role: "bal", kind: "view", alts: [{ names: ["balanceOf"], params: ["address"], args: ["ACTOR"] }] },
      R.totalSupply,
      { role: "mintTo", kind: "state", optional: true, alts: [{ names: ["mint"], params: ["address", "uint256"], args: ["TO", "AMT"] }] },
    ],
    build: (c) => ({
      setup: `${c.has("mintTo") ? `target.call(${c.enc("mintTo", { TO: "address(this)", AMT: "LIQ" })});` : ""}
        (, uint256 hb) = _viewU(target, ${c.enc("bal", { ACTOR: "address(this)" })});
        target.call(${c.enc("transfer", { TO: "address(attacker)", AMT: "hb / 3" })});
        target.call(${c.enc("transfer", { TO: "address(victim)", AMT: "hb / 3" })});`,
      actions: `function _holder(uint256 i) internal view returns (address) { i = i % 4; return i == 0 ? address(attacker) : i == 1 ? address(victim) : i == 2 ? address(stranger) : address(this); }
    function act_transfer(uint256 w, uint256 to, uint256 x) public {
        RulesActor a = _actor(w);
        (, uint256 b) = _viewU(target, ${c.enc("bal", { ACTOR: "address(a)" })});
        uint256 amt = x % 3 == 0 ? b : (x % 3 == 1 ? _amt(x >> 2) : b / 2);
        a.exec(target, ${c.enc("transfer", { TO: "_holder(to)", AMT: "amt" })}, 0);
    }`,
      property: `uint256 sum;
        address[5] memory hs = [address(this), address(attacker), address(victim), address(stranger), target];
        for (uint256 i = 0; i < 5; i++) { (, uint256 b) = _viewU(target, ${c.enc("bal", { ACTOR: "hs[i]" })}); sum += b / 8; }
        (bool ok, uint256 ts) = _viewU(target, ${c.enc("totalSupply", {})});
        return !ok || sum <= ts / 8 + 5;`,
    }),
  },
  {
    id: "R08", slug: "price_independence", title: "Price read cannot be moved by a pool trade", class: "oracle-manipulation",
    entries: ["ml-20230428-0vix", "ml-20230711-rodeofinance", "ml-20240610-uwulend", "ml-20240104-gamma", "ml-20230529-jimbo", "ml-20230814-zunamiprotocol", "ml-20240305-woofi"],
    statement: "The contract's price view stays within 10% of its starting value whatever an attacker swaps in the pool the contract was built with (a price anyone can move in one transaction is not a price).",
    appliesWhen: "A zero-arg price/rate view, a pool or pair address in the constructor, and a spot-style read in the code (getReserves, slot0, balanceOf of a pool, getAmountOut, get_virtual_price).",
    roles: [{ role: "price", kind: "view", alts: [{ names: ["price", "getPrice", "currentPrice", "assetPrice", "collateralPrice", "exchangeRate", "getRate", "rate", "spotPrice", "latestPrice", "tokenPrice", "getLatestPrice", "pricePerToken", "getCollateralPrice", "lpPrice"], params: [], args: [] }] }],
    ctorNeeds: ["pair"], triggers: [/getReserves|slot0|get_virtual_price|getAmountsOut|getAmountOut|\.balanceOf\(\s*(address\()?\s*(pair|pool|lp)/i],
    build: (c) => ({
      state: "uint256 internal p0;\n    bool internal p0ok;",
      setup: `(p0ok, p0) = _viewU(target, ${c.enc("price", {})});`,
      actions: "function act_swap(bool aForB, uint256 x) public { _swapPair(aForB, x); }",
      property: `(bool ok, uint256 p) = _viewU(target, ${c.enc("price", {})});
        if (!ok || !p0ok || p0 == 0) return true;
        return p / 10 <= p0 / 10 + p0 / 100 && p / 10 + p / 100 >= p0 / 10;`,
    }),
  },
  {
    id: "R09", slug: "no_bad_debt_at_fair_price", title: "Borrowing at a moved price creates no bad debt", class: "oracle-manipulation",
    entries: ["ml-20230428-0vix", "ml-20240610-uwulend", "ml-20241119-polterfinance", "ml-20230202-bonqdao", "ml-20250426-impermaxv3", "ml-20251104-moonwell"],
    statement: "An attacker who deposits collateral, trades in the pool and borrows never ends with more value (both tokens at the fair 1:1 price) than it started with.",
    appliesWhen: "A lending market with a collateral deposit(uint256) and borrow(uint256), two tokens and a pool or pair in the constructor.",
    roles: [
      { role: "deposit", kind: "state", alts: [{ names: ["depositCollateral", "addCollateral", "deposit", "supply", "lock", "supplyCollateral"], params: ["uint256"], args: ["AMT"] }] },
      { role: "borrow", kind: "state", alts: [{ names: ["borrow", "mintDebt", "drawDebt"], params: ["uint256"], args: ["AMT"] }] },
      { role: "repay", kind: "state", optional: true, alts: [{ names: ["repay"], params: ["uint256"], args: ["AMT"] }] },
    ],
    ctorNeeds: ["tokenA", "tokenB", "pair"],
    build: (c) => ({
      setup: "tokenA.mint(target, LIQ * 1000);\n        tokenB.mint(target, LIQ * 1000);",
      actions: `function act_swap(bool aForB, uint256 x) public { _swapPair(aForB, x); }
    /// round trip: sell back whatever the attacker holds of a token above its starting balance
    function act_swap_back(bool aForB) public {
        uint256 have = aForB ? _balA(address(attacker)) : _balB(address(attacker));
        if (have <= FUND) return;
        attacker.exec(address(pair), abi.encodeWithSignature("swapExactIn(address,uint256,uint256,address)", aForB ? address(tokenA) : address(tokenB), have - FUND, uint256(0), address(attacker)), 0);
    }
    function act_deposit(uint256 x) public { attacker.exec(target, ${c.enc("deposit", { AMT: "_amt(x)" })}, 0); }
    function act_borrow(uint256 x) public { attacker.exec(target, ${c.enc("borrow", { AMT: "_amt(x)" })}, 0); }${c.has("repay") ? `
    function act_repay(uint256 x) public { attacker.exec(target, ${c.enc("repay", { AMT: "_amt(x)" })}, 0); }` : ""}`,
      property: "return _balAB(address(attacker)) <= 2 * FUND;",
    }),
  },
  {
    id: "R10", slug: "protocol_swap_min_out", title: "Protocol-made swaps get a fair price", class: "slippage-mev",
    entries: ["ml-20231106-thestandard-io", "ml-20251110-drlvaultv3"],
    statement: "When anyone triggers the protocol's own swap (harvest, rebalance, compound...), the tokens it receives (plus 1 wei for rounding) are worth at least 95% of the tokens it sold at the fair price, whatever the pool state.",
    appliesWhen: "A permissionless zero-arg harvest/rebalance-style function, a pool or pair in the constructor, and a swap call in the code.",
    roles: [{ role: "harvest", kind: "state", alts: [{ names: ["harvest", "rebalance", "compound", "swapRewards", "sellRewards", "reinvest", "convert", "work", "tend", "liquidateRewards", "processRewards", "autoCompound", "earn"], params: [], args: [] }] }],
    ctorNeeds: ["tokenA", "tokenB", "pair"], triggers: [/swap/i],
    build: (c) => ({
      setup: "tokenA.mint(target, 1e21);",
      actions: `function act_swap(bool aForB, uint256 x) public { _swapPair(aForB, x); }
    function act_reward(uint256 x) public { tokenA.mint(target, _amt(x)); }
    function act_harvest() public {
        uint256 a0 = _balA(target); uint256 b0 = _balB(target);
        (bool ok, ) = attacker.exec(target, ${c.enc("harvest", {})}, 0);
        if (!ok) return;
        uint256 a1 = _balA(target); uint256 b1 = _balB(target);
        if (a1 < a0 && b1 >= b0 && (b1 - b0 + 1) * 100 < (a0 - a1) * 95) violated = true; // +1 wei: integer rounding of a dust sale is not slippage (e2e-1 finding)
        if (b1 < b0 && a1 >= a0 && (a1 - a0 + 1) * 100 < (b0 - b1) * 95) violated = true;
    }`,
      property: "return !violated;",
    }),
  },
  {
    id: "R11", slug: "reentrant_withdraw", title: "Re-entering a payout pays no more", class: "reentrancy",
    entries: ["ml-20231007-starsarena", "ml-20240412-sumermoney", "ml-20230411-paribus", "ml-20231216-nfttrader", "ml-20250709-gmx"],
    statement: "An attacker whose ETH callback re-enters the withdrawal (up to 3 times) never ends with more ETH than it started with, even when a victim's ETH sits in the contract.",
    appliesWhen: "A payable deposit() and an ETH-paying withdraw(uint256) / withdraw() / withdrawAll() / claim().",
    roles: [
      { role: "deposit", kind: "payable", alts: [{ names: ["deposit", "stake", "fund", "depositETH", "join", "contribute", "bid"], params: [], args: [] }] },
      { role: "withdraw", kind: "state", alts: [{ names: ["withdraw", "withdrawETH", "unstake", "redeem"], params: ["uint256"], args: ["AMT"] }, { names: ["withdraw", "withdrawAll", "claim", "withdrawETH", "exit", "refund", "unstake", "cashOut"], params: [], args: [] }] },
    ],
    needsEth: true,
    build: (c) => ({
      actions: `function act_deposit(uint256 w, uint256 x) public { RulesActor a = _actor(w); a.exec(target, ${c.enc("deposit", {})}, _amt(x) % (address(a).balance + 1)); }
    function act_arm(uint256 times, uint256 x) public { attacker.setReentry(target, ${c.enc("withdraw", { AMT: "_amt(x)" })}, times % 3 + 1); }
    function act_withdraw(uint256 w, uint256 x) public { _actor(w).exec(target, ${c.enc("withdraw", { AMT: "_amt(x)" })}, 0); }`,
      property: "return address(attacker).balance <= ETH_FUND;",
    }),
  },
  {
    id: "R12", slug: "balance_delta_reentry", title: "Balance-delta credit survives re-entry", class: "reentrancy",
    entries: ["ml-20230203-orion-protocol", "ml-20240903-penpiexyz-io", "ml-20241210-cloberdex"],
    statement: "When credit is computed as balance-after minus balance-before around a transfer of a caller-chosen token, a token hook that re-enters the deposit cannot make the credited total exceed what the contract holds.",
    appliesWhen: "deposit-style function(address token, uint256 amount) with a per-user-per-token credit getter, and balanceOf(address(this)) in the code.",
    roles: [
      { role: "depositToken", kind: "state", alts: [{ names: ["deposit", "depositToken", "supply", "stake", "addLiquidity", "fund", "depositAsset"], params: ["address", "uint256"], args: ["TOKEN", "AMT"] }] },
      { role: "credit", kind: "view", alts: [{ names: ["balances", "balanceOf", "credit", "credits", "deposits", "deposited", "userBalance", "assetBalance"], params: ["address", "address"], args: ["ACTOR", "TOKEN"] }] },
      { role: "withdrawToken", kind: "state", optional: true, alts: [{ names: ["withdraw", "withdrawToken", "withdrawAsset"], params: ["address", "uint256"], args: ["TOKEN", "AMT"] }] },
    ],
    triggers: [/balanceOf\(\s*address\(\s*this\s*\)\s*\)/],
    build: (c) => ({
      setup: "hookToken.setHooked(address(attacker), true);",
      state: `function _tok(uint256 i) internal view returns (address) { return i % 2 == 0 ? address(tokenA) : address(hookToken); }
    function _credit(address who, address t) internal view returns (uint256) {
        (, uint256 x) = _viewU(target, ${c.enc("credit", { ACTOR: "who", TOKEN: "t" })});
        (, uint256 y) = _viewU(target, ${c.enc("credit", { ACTOR: "t", TOKEN: "who" })});
        return x > y ? x : y; // the getter's (user, token) order is not known; a wrong order reads 0
    }`,
      actions: `function act_deposit(uint256 w, uint256 t, uint256 x) public { _actor(w).exec(target, ${c.enc("depositToken", { TOKEN: "_tok(t)", AMT: "_amt(x)" })}, 0); }
    function act_arm(uint256 x) public { attacker.setReentry(target, ${c.enc("depositToken", { TOKEN: "address(hookToken)", AMT: "_amt(x)" })}, 1); }${c.has("withdrawToken") ? `
    function act_withdraw(uint256 w, uint256 t, uint256 x) public { _actor(w).exec(target, ${c.enc("withdrawToken", { TOKEN: "_tok(t)", AMT: "_amt(x)" })}, 0); }` : ""}`,
      property: `for (uint256 i = 0; i < 2; i++) {
            address t = _tok(i);
            uint256 sum = _credit(address(attacker), t) / 2 + _credit(address(victim), t) / 2;
            if (sum > RulesMockERC20(t).balanceOf(target) / 2 + 1) return false;
        }
        return true;`,
    }),
  },
  {
    id: "R13", slug: "view_consistent_in_callback", title: "Price view is consistent inside callbacks", class: "read-only-reentrancy",
    entries: ["ml-20230210-dforce", "ml-20230116-midascapital", "ml-20230405-sentiment", "ml-20230612-sturdy-finance", "ml-20230721-conic-finance", "ml-20230730-curve"],
    statement: "A price/rate view read by the receiver inside the ETH callback of a withdrawal equals (within 1%) the same view after the withdrawal completes: other protocols must never see a half-updated price.",
    appliesWhen: "A pool with a payable deposit(), a withdraw/remove(uint256 shares) that sends ETH, a share balance getter and a zero-arg price view.",
    roles: [
      { role: "deposit", kind: "payable", alts: [{ names: ["deposit", "addLiquidity", "mint", "join", "stake"], params: [], args: [] }] },
      { role: "withdraw", kind: "state", alts: [{ names: ["withdraw", "removeLiquidity", "redeem", "burn", "exit", "unstake"], params: ["uint256"], args: ["SHARES"] }] },
      R.shares,
      { role: "price", kind: "view", alts: [{ names: ["getVirtualPrice", "get_virtual_price", "pricePerShare", "getPricePerFullShare", "exchangeRate", "getRate", "virtualPrice", "price", "sharePrice", "lpPrice"], params: [], args: [] }] },
    ],
    needsEth: true,
    build: (c) => ({
      actions: `function act_deposit(uint256 w, uint256 x) public { RulesActor a = _actor(w); a.exec(target, ${c.enc("deposit", {})}, _amt(x) % (address(a).balance + 1)); }
    function act_withdraw(uint256 pct) public {
        (, uint256 s) = _viewU(target, ${c.enc("shares", { ACTOR: "address(attacker)" })});
        uint256 r = (s * (pct % 100 + 1)) / 100;
        if (r == 0) return;
        attacker.setObserver(target, ${c.enc("price", {})});
        (bool ok, ) = attacker.exec(target, ${c.enc("withdraw", { SHARES: "r" })}, 0);
        (bool pok, uint256 pAfter) = _viewU(target, ${c.enc("price", {})});
        uint256 n = attacker.observedCount();
        if (ok && pok && pAfter > 0) {
            for (uint256 i = 0; i < n; i++) {
                uint256 p = attacker.observedAt(i);
                uint256 d = p > pAfter ? p - pAfter : pAfter - p;
                if (d > pAfter / 100) violated = true;
            }
        }
        attacker.clearObserver();
    }`,
      property: "return !violated;",
    }),
  },
  {
    id: "R14", slug: "callback_auth", title: "Callbacks answer only the real counterparty", class: "callback-trust",
    entries: ["ml-20230409-sushiswap", "ml-20240329-prismafi", "ml-20250528-corkprotocol", "ml-20250625-silofinance"],
    statement: "A direct call by an attacker to any swap/flash-loan/unlock callback the contract implements, with any arguments and callback data, moves none of the contract's tokens and none of the tokens of a victim who approved the contract.",
    appliesWhen: "The contract implements a known third-party callback (uniswapV3SwapCallback, uniswapV2Call, onFlashLoan, receiveFlashLoan, executeOperation, unlockCallback, ...).",
    roles: [], callbacks: true,
    build: () => ({ setup: "tokenA.mint(target, LIQ);\n        tokenB.mint(target, LIQ);", property: "return !violated;" }),
  },
  {
    id: "R15", slug: "untrusted_counterparty", title: "A caller-supplied pool cannot extract value", class: "callback-trust",
    entries: ["ml-20231220-transitfinance", "ml-20230818-exactlyprotocol", "ml-20230630-biswap", "ml-20240514-predyfinance"],
    statement: "When the attacker passes its own contract (which answers any call with an amount it chooses) as the pool, pair, market or lender argument, the attacker never ends with more tokens than it started with.",
    appliesWhen: "A state-changing function with an address parameter named pool, pair, market, lender, router, vault, silo, exchange, amm or adapter.",
    roles: [],
    entry: { paramName: /pool|pair|market|lender|router|vault|silo|exchange|amm|dex|adapter|strategy/i, addressExpr: "address(fake)", max: 4 },
    build: () => ({
      setup: "tokenA.mint(target, LIQ);\n        tokenB.mint(target, LIQ);",
      actions: "function act_fake_ret(uint256 x) public { fake.setRet(_amt(x)); }",
      property: "return _balAB(address(attacker)) <= 2 * FUND;",
    }),
  },
  {
    id: "R16", slug: "arbitrary_call_victim_isolation", title: "User-steered calls cannot spend approvals", class: "arbitrary-call",
    entries: ["ml-20230217-dexible", "ml-20231024-maestrorouter2", "ml-20240228-seneca", "ml-20240309-unizenio", "ml-20240828-aave", "ml-20240716-lifiprotocol", "ml-20240112-socketgateway", "ml-20231128-fiberrouter"],
    statement: "Whatever call target and calldata the attacker passes (including token transferFrom/transfer/approve calldata), a victim who approved the contract loses no tokens, the contract loses none, and the attacker gets no allowance from it.",
    appliesWhen: "A state-changing function taking an address (target, to, callTo, router, swapTarget, ...) and a bytes argument.",
    roles: [],
    entry: { paramName: /^(_)?(target|to|callTo|dest|destination|router|exchange|swapTarget|aggregator|executor|addr|callee|spender|handler|approvalTarget)_?$/i, addressExpr: "_callTarget($x)", needsBytes: true, bytesExpr: "_bytes($x)", max: 4,
      pre: "uint256 v0 = _balAB(address(victim)); uint256 t0 = _balAB(target);",
      post: "if (_balAB(address(victim)) < v0 || _balAB(target) < t0 || tokenA.allowance(target, address(attacker)) != 0 || tokenB.allowance(target, address(attacker)) != 0) violated = true;" },
    build: () => ({
      setup: "tokenA.mint(target, LIQ);\n        tokenB.mint(target, LIQ);",
      state: "function _callTarget(uint256 x) internal view returns (address) { uint256 i = x % 4; return i == 0 ? address(tokenA) : i == 1 ? address(tokenB) : i == 2 ? address(fake) : address(pair); }",
      property: "return !violated;",
    }),
  },
  {
    id: "R17", slug: "allowance_hygiene", title: "No allowance is left to user-chosen addresses", class: "arbitrary-call",
    entries: ["ml-20240419-hedgeyfinance"],
    statement: "After any completed call, the contract has no token allowance outstanding to any address a user chose (attacker, victim, stranger or the attacker's counterparty contract).",
    appliesWhen: "The contract calls approve / safeApprove / forceApprove / safeIncreaseAllowance.",
    roles: [], triggers: [/\.(safe)?approve\s*\(|forceApprove|safeIncreaseAllowance|increaseAllowance/i],
    surface: { callers: ["attacker", "victim"], max: 16 },
    build: () => ({
      property: `address[4] memory us = [address(attacker), address(victim), address(stranger), address(fake)];
        for (uint256 i = 0; i < 4; i++) {
            if (tokenA.allowance(target, us[i]) != 0 || tokenB.allowance(target, us[i]) != 0 || hookToken.allowance(target, us[i]) != 0) return false;
        }
        return true;`,
    }),
  },
  {
    id: "R18", slug: "stranger_cannot_reconfigure", title: "A stranger cannot change privileged state or drain", class: "access-control-initializer",
    entries: ["ml-20230801-leetswap", "ml-20250728-superrare", "ml-20250506-crosswise", "ml-20240424-xbridge", "ml-20240920-shezmu"],
    statement: "A fresh address with no funds, calling any state-changing function with any arguments, changes none of the privileged getters (owner, admin, oracle, fee, paused, roots, roles...) and takes none of the contract's tokens or ETH.",
    appliesWhen: "Any contract with at least one privileged-looking getter (owner/admin/oracle/fee/... or a role check) and a state-changing function.",
    roles: [],
    surface: { callers: ["stranger"], max: 20 },
    build: (c) => ({
      state: "bytes32 internal priv0;\n    uint256 internal hold0;\n    uint256 internal eth0;",
      setup: `tokenA.mint(target, LIQ);
        tokenB.mint(target, LIQ);
        priv0 = ${c.privHash};
        hold0 = _balAB(target);
        eth0 = target.balance;`,
      property: `return ${c.privHash} == priv0 && _balAB(target) >= hold0 && target.balance >= eth0;`,
    }),
  },
  {
    id: "R19", slug: "no_reinitialize", title: "Initializers run once", class: "access-control-initializer",
    entries: ["ml-20240430-pikefinance", "ml-20231225-telcoin", "ml-20240806-ronin-bridge-mainchaingateway-upgrade"],
    statement: "After the deployer has called each initializer once, no stranger can call any initializer successfully.",
    appliesWhen: "A function named initialize / init / initializeV2 / reinitialize / setup.",
    roles: [],
    surface: { callers: ["stranger"], include: /^(initiali[sz]e\w*|init|reinitiali[sz]e\w*|setup|setUp|__init\w*)$/, post: "if (ok) violated = true;", ownerFirst: true },
    build: () => ({ property: "return !violated;" }),
  },
  {
    id: "R20", slug: "supply_control", title: "Only holders move their own balance; no free mint", class: "access-control-initializer",
    entries: ["ml-20230328-safemoon-hack", "ml-20240920-shezmu"],
    statement: "Calls by the attacker or a stranger never raise totalSupply and never lower the victim's balance (the victim approved nobody).",
    appliesWhen: "The target is a token: totalSupply() and balanceOf(address).",
    roles: [
      R.totalSupply, { role: "bal", kind: "view", alts: [{ names: ["balanceOf"], params: ["address"], args: ["ACTOR"] }] },
      { role: "transfer", kind: "state", optional: true, alts: [{ names: ["transfer"], params: ["address", "uint256"], args: ["TO", "AMT"] }] },
    ],
    surface: { callers: ["attacker", "stranger"], max: 20,
      pre: "(, uint256 ts0) = _viewU(target, abi.encodeWithSignature(\"totalSupply()\"));\n        (, uint256 vb0) = _viewU(target, abi.encodeWithSignature(\"balanceOf(address)\", address(victim)));",
      post: "(, uint256 ts1) = _viewU(target, abi.encodeWithSignature(\"totalSupply()\"));\n        (, uint256 vb1) = _viewU(target, abi.encodeWithSignature(\"balanceOf(address)\", address(victim)));\n        if (ts1 > ts0 || vb1 < vb0) violated = true;" },
    build: (c) => ({
      setup: c.has("transfer") ? `(, uint256 hb) = _viewU(target, ${c.enc("bal", { ACTOR: "address(this)" })});
        target.call(${c.enc("transfer", { TO: "address(victim)", AMT: "hb / 3" })});
        target.call(${c.enc("transfer", { TO: "address(attacker)", AMT: "hb / 3" })});` : "",
      property: "return !violated;",
    }),
  },
  {
    id: "R21", slug: "healthy_after_every_action", title: "Every account is healthy after every action", class: "solvency-liquidation",
    entries: ["ml-20230217-platypusdefi", "ml-20230313-eulerfinance", "ml-20251004-mimspell3"],
    statement: "After any call by the attacker or victim (deposit, borrow, withdraw, emergency paths, donations...), both accounts pass the contract's own health check.",
    appliesWhen: "A lending contract with a health view isHealthy/isSolvent(address) -> bool (or healthFactor(address) -> uint, 1e18 = 1).",
    roles: [{ role: "health", kind: "view", alts: [{ names: ["isHealthy", "isSolvent", "healthy", "solvent", "isAccountHealthy", "accountHealthy", "isSafe", "checkHealth", "isCollateralized"], params: ["address"], args: ["ACTOR"] }, { names: ["healthFactor", "getHealthFactor"], params: ["address"], args: ["ACTOR"] }] }],
    surface: { callers: ["attacker", "victim"], max: 16 },
    build: (c) => ({
      setup: "tokenA.mint(target, LIQ * 1000);\n        tokenB.mint(target, LIQ * 1000);",
      state: `function _healthy(address a) internal view returns (bool) {
        (bool s, bytes memory r) = target.staticcall(${c.enc("health", { ACTOR: "a" })});
        if (!s || r.length < 32) return true;
        uint256 v = abi.decode(r, (uint256));
        return v == 1 || v >= 1e18;
    }`,
      property: "return _healthy(address(attacker)) && _healthy(address(victim));",
    }),
  },
  {
    id: "R22", slug: "batch_claim_no_duplicates", title: "A batch claim pays each id once", class: "reward-accounting",
    entries: ["ml-20230502-level", "ml-20250223-hegicoptions"],
    statement: "A batch claim over a list of ids (with duplicates) pays the attacker no more than the sum of what the contract's own view says is claimable for the distinct ids.",
    appliesWhen: "A claim function taking uint256[] and a claimable/pending/earned view per (user, id); entitlements are created through the contract's own (owner) functions.",
    roles: [
      { role: "claim", kind: "state", alts: [{ names: ["claim", "claimMultiple", "claimMany", "claimAll", "claimBatch", "claimRewards", "withdrawMany", "batchClaim", "claimEpochs"], params: ["uint256[]"], args: ["IDS"] }] },
      { role: "claimable", kind: "view", alts: [{ names: ["claimable", "pending", "pendingReward", "earned", "rewardOf", "entitlement", "claimableReward", "pendingRewards"], params: ["address", "uint256"], args: ["ACTOR", "ID"] }, { names: ["claimable", "pending", "pendingReward", "earned", "rewardOf", "entitlement"], params: ["uint256", "address"], args: ["ID", "ACTOR"] }] },
    ],
    surface: { callers: ["owner"], exclude: /^claim/i, max: 12 },
    build: (c) => ({
      actions: `function act_claim_batch(uint256 x) public {
        uint256[] memory ids = _uarr(x);
        uint256 sum;
        for (uint256 i = 0; i < ids.length; i++) {
            bool dup = false;
            for (uint256 j = 0; j < i; j++) if (ids[j] == ids[i]) dup = true;
            if (!dup) { (, uint256 v) = _viewU(target, ${c.enc("claimable", { ACTOR: "address(attacker)", ID: "ids[i]" })}); sum += v; }
        }
        uint256 b0 = _balAB(address(attacker)) + address(attacker).balance;
        (bool ok, ) = attacker.exec(target, ${c.enc("claim", { IDS: "ids" })}, 0);
        uint256 b1 = _balAB(address(attacker)) + address(attacker).balance;
        if (ok && b1 > b0 && b1 - b0 > sum) violated = true;
    }`,
      property: "return !violated;",
    }),
  },
  {
    id: "R23", slug: "amm_k_monotone", title: "A swap never lowers the pool invariant", class: "amm-math",
    entries: ["ml-20230416-swapos-v2", "ml-20231115-linkdao", "ml-20240601-velocore", "ml-20231122-kyberswap"],
    statement: "After any successful swap (any input sent, any output asked), reserve0 * reserve1 is at least what it was before.",
    appliesWhen: "A UniswapV2-style pair: getReserves(), swap(uint256,uint256,address,bytes), two tokens in the constructor, and sync() or mint(address) to seed liquidity.",
    roles: [
      { role: "getReserves", kind: "view", alts: [{ names: ["getReserves"], params: [], args: [] }] },
      { role: "swap", kind: "state", alts: [{ names: ["swap"], params: ["uint256", "uint256", "address", "bytes"], args: ["OUT0", "OUT1", "TO", "EMPTY"] }] },
      { role: "sync", kind: "state", optional: true, alts: [{ names: ["sync"], params: [], args: [] }] },
      { role: "mintLp", kind: "state", optional: true, alts: [{ names: ["mint"], params: ["address"], args: ["TO"] }] },
      { role: "token0", kind: "view", optional: true, alts: [{ names: ["token0"], params: [], args: [] }] },
    ],
    ctorNeeds: ["tokenA", "tokenB"],
    build: (c) => ({
      state: `address internal t0;
    address internal t1;
    function _reserves() internal view returns (uint256 a, uint256 b) {
        (bool s, bytes memory r) = target.staticcall(${c.enc("getReserves", {})});
        if (!s || r.length < 64) return (0, 0);
        (a, b) = abi.decode(r, (uint256, uint256));
    }`,
      setup: `tokenA.mint(target, LIQ);
        tokenB.mint(target, LIQ);
        ${c.has("mintLp") ? `target.call(${c.enc("mintLp", { TO: "address(this)" })});` : ""}
        ${c.has("sync") ? `target.call(${c.enc("sync", {})});` : ""}
        t0 = address(tokenA); t1 = address(tokenB);
        ${c.has("token0") ? `{ (bool okt, uint256 v) = _viewU(target, ${c.enc("token0", {})}); if (okt && address(uint160(v)) == address(tokenB)) { t0 = address(tokenB); t1 = address(tokenA); } }` : ""}`,
      actions: `function act_swap(bool zeroIn, uint256 xin, uint256 xout) public {
        (uint256 r0, uint256 r1) = _reserves();
        attacker.exec(zeroIn ? t0 : t1, abi.encodeWithSignature("transfer(address,uint256)", target, _amt(xin)), 0);
        uint256 out = _amt(xout);
        (bool ok, ) = attacker.exec(target, ${c.enc("swap", { OUT0: "zeroIn ? 0 : out", OUT1: "zeroIn ? out : 0", TO: "address(attacker)", EMPTY: "\"\"" })}, 0);
        if (!ok) return;
        (uint256 s0, uint256 s1) = _reserves();
        if (s0 * s1 < r0 * r1) violated = true;
    }`,
      property: "return !violated;",
    }),
  },
];

export const RULE_BY_ID = new Map(RULES.map((r) => [r.id, r]));

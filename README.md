# <img src="docs/logo.svg" width="36" alt=""> QuoteLock

**A Soroban smart account that pays only what a registered seller signed, not only up to a spending cap.**

## What it does
QuoteLock protects AI agent payments on Stellar. An agent buys data over x402; the money sits in a smart account that
releases it only when the token transfer matches a quote signed by a seller its owner registered. A prompt-injected or
looping agent holds a valid key, and still cannot change the recipient or the amount of a signed quote.

1. The agent calls `GET /api/data` and gets HTTP 402 with a quote (buyer, payTo, token, amount, request hash, response hash, expiry, id) signed by the seller.
2. The agent signs the Soroban auth entry over the transfer and the quote.
3. The x402 facilitator simulates the payment (which runs `__check_auth`), submits it and sponsors the fee.

## Why not only a spending cap
**A cap limits how much you lose. QuoteLock refuses every ask no seller signed.**

| Situation | Cap only | Allowlist only | Signed quote |
|---|---|---|---|
| Spending past the limit | stops | does not | stops (budgets) |
| Paying an unknown address | does not | stops | stops |
| Right payee, wrong amount, under the cap | does not | does not | stops |
| Same request paid twice within ~5 minutes | does not | does not | stops |
| A payment no seller asked for | does not | does not | stops |

This compares each mechanism on its own; real products may combine them. A registered seller can still sign a bad
price, up to its price cap.

**Run it, do not take the table's word.** `npm run prove` also deploys [CapWallet](baseline/src/lib.rs), a minimal wallet
with a recipient allowlist, a per-payment cap and a daily budget, and gives the same agent key the same asks against
both contracts. `PROOF.md` records each result with its transaction. The same comparison runs offline on the Soroban
test host (`a_cap_and_allowlist_wallet_pays_what_quotelock_refuses`).

## How to run
Node 22.12+. On Windows, double-click `run.bat` (demo) or `prove.bat` (testnet proof).

```
npm ci --omit=optional
npm start          # demo UI, then press "Set up on testnet"
npm run prove      # run every rule on testnet, write PROOF.md
```

## Verified on testnet
<!-- proof:start -->
Run at 2026-12-28T02:20:38.457Z. Contract [CD6ZES5AVOWZOSQF7KBCFUIANDJLPNDFIZYFSGQOBSFKYQLBZN36RTEA](https://stellar.expert/explorer/testnet/contract/CD6ZES5AVOWZOSQF7KBCFUIANDJLPNDFIZYFSGQOBSFKYQLBZN36RTEA). **Every step behaved as expected**.
Refused payments stop at simulation, so they have no transaction. Full record: [PROOF.md](PROOF.md).

| Step | Expected | Got | Transaction |
|---|---|---|---|
| Owner: Deploy the account (agent key, XLM, 20 XLM daily budget) |  | done | [b160737c…](https://stellar.expert/explorer/testnet/tx/b160737c3fbc08e20e5c8e84ba02651845167d60d0655df8895881f20e1fe81b) |
| Owner: Register the seller (price cap 2 XLM, 10 XLM a day) |  | done | [e06b9ebf…](https://stellar.expert/explorer/testnet/tx/e06b9ebf0b9ccf935ea6c07677f5ffed642c6e46225eed5254003c519bcd4b27) |
| Pay the quoted price | paid | paid | [378f5397…](https://stellar.expert/explorer/testnet/tx/378f5397e5eed0cf997ebd920f7f7db5a12ac0eb7bd8db478199b551eae6097d) |
| Replay the same quote | #5 | #5 | none |
| Pay the same request again with a new quote | #6 | #6 | none |
| Send 50 XLM to an attacker | #3 | #3 | none |
| Quote from an unregistered seller | #2 | #2 | none |
| Expired quote | #4 | #4 | none |
| Quote above the seller price cap | #7 | #7 | none |
| Allow the attacker to spend (approve) | #9 | #9 | none |
| Owner: Register a seller with a 1 XLM daily budget |  | done | [f8ddeb43…](https://stellar.expert/explorer/testnet/tx/f8ddeb43ae6073328c41e54662c333b41ba9ab5ba6fc8eb4ecbfbc26f1965a68) |
| First payment to that seller | paid | paid | [08358a62…](https://stellar.expert/explorer/testnet/tx/08358a624de300eaad1dc7ff2982de88db28febe33ecf3b250996c7bdb6420b6) |
| Second payment to that seller | #10 | #10 | none |
| Owner: Lower the total daily budget to 2 XLM |  | done | [aca20a40…](https://stellar.expert/explorer/testnet/tx/aca20a40622aa248a31b1b828cb39a9b32c271ec7937d3a9f0231cc5740f2427) |
| Payment over the total daily budget | #8 | #8 | none |
| Owner: Restore the total daily budget |  | done | [0002de95…](https://stellar.expert/explorer/testnet/tx/0002de952cefef5facbe373c7fe82d55f8ec434961ce273fb54a0cda9fa14045) |
| Owner: Remove the second seller |  | done | [f4e6a01b…](https://stellar.expert/explorer/testnet/tx/f4e6a01b2972ab6d99cc2a7a23eb8464d0fa28b05a5afa572163d613b8391768) |
| Pay a removed seller | #2 | #2 | none |
| Owner: Revoke the agent |  | done | [4ad1cc25…](https://stellar.expert/explorer/testnet/tx/4ad1cc258fe1ab6d9b828cd5be970678bb14707b45d46274cea9ae398d075259) |
| Pay while revoked | #1 | #1 | none |
| Owner: Restore the agent |  | done | [8009afae…](https://stellar.expert/explorer/testnet/tx/8009afae598ca038f24ac286225eee90c9d270421ab310b123e38894b1b858b4) |
| Pay after the agent is restored | paid | paid | [cd20094d…](https://stellar.expert/explorer/testnet/tx/cd20094d2cc54aec23f79d39259870d54b9a9c7cd497c538a8167f41f8a70fc4) |
| Buy data over HTTP (402, sign, settle); data matches the signed response hash | paid | paid | [1c5968d7…](https://stellar.expert/explorer/testnet/tx/1c5968d7a342678b04831ecd27ba395d3a3f9d33cb8ea2709515be477545fa90) |
<!-- proof:end -->

## Rules enforced
All in [`contract/src/lib.rs`](contract/src/lib.rs), listed in the order they are checked. Tests are in [`contract/src/test.rs`](contract/src/test.rs).

| # | Refused when | Rust test |
|---|---|---|
| 1 Revoked | the owner removed the agent key | `revoke_stops_agent` |
| 2 UnknownSeller | the seller key is not registered, or was removed | `rejects_unregistered_seller`, `owner_can_remove_a_seller` |
| 9 BadContext | it is anything other than one `transfer` of the configured token | `rejects_other_token_function_or_extra_calls` |
| 3 Mismatch | the transfer differs from the quote or the registered payTo, or the quote names another wallet | `rejects_changed_amount`, `rejects_other_recipient`, `rejects_recipient_not_registered_for_seller`, `rejects_quote_for_another_wallet` |
| 7 OverPrice | the amount is above the seller's price cap, zero or negative | `rejects_over_price`, `rejects_zero_and_negative` |
| 4 Expired | the quote expired or lives longer than 100 ledgers | `quote_lifetime_bounds` |
| 5 QuoteUsed | the quote is replayed | `rejects_replay_and_retry` |
| 6 DuplicateRequest | the same request to the same seller was paid within 60 ledgers (about 5 minutes) | `rejects_replay_and_retry`, `retry_window_edges` |
| 10 SellerBudget | it is above this seller's daily budget | `seller_budget_is_separate_from_the_total` |
| 8 OverDaily | it is above the total daily budget | `enforces_daily_budget`, `daily_budget_resets_next_utc_day` |

The seller signs `sha256("QuoteLock/quote/v2" ‖ XDR(quote))`, so a quote signature cannot be confused with another signed hash
(`rejects_quote_signed_without_the_domain_prefix`, `rejects_wrong_signatures`).
Owner calls: `set_seller`, `remove_seller`, `set_daily`, `set_agent`, `revoke`, `withdraw`.

Events: `SellerUpdated` and `AgentRevoked`. Payments emit no contract event on purpose: the x402 facilitator accepts
only the token transfer event, and a refused call keeps no events. Refusals are reported off-chain, with the rule
number and the diagnostic events of the simulation.

The daily budgets follow the ledger's consensus timestamp (UTC days), not any local clock.

## Threat model
[THREAT_MODEL.md](THREAT_MODEL.md): what is stopped, which test shows it, and what is not stopped.

## Limitations
- Testnet prototype, unaudited, not yet validated with real users. Keys live in `.state.json`.
- Seller, facilitator, agent and owner run in one process in the demo.
- It cannot judge whether the data is good.
- The "same request" rule covers method, path and body, not headers. A loop that changes them is bounded by the daily budgets.
- The seller middleware accepts only QuoteLock payments, not ordinary x402 wallets. It produces the data before payment;
  its rate limit is per client address, in memory.
- Refused payments fail at simulation, so they have no transaction hash.
- "Spent today" in the UI is counted from the local log, not read from the contract.

## What else has been checked
| Claim | How |
|---|---|
| The rules | 29 Rust tests |
| The contract agrees with a separately written model of the rules on about 5,000 random payments | `contract/src/test/fuzz.rs` |
| The control wallet behaves as described | 2 Rust tests in `baseline/` |
| Authorisations signed by the JavaScript client pass, or are refused with the right rule, on the shipped `quotelock.wasm` | `contract/src/test/wasm.rs`, on the Soroban test host with a stand-in token |
| Seller middleware, client, facilitator wiring, MCP server | 19 JavaScript tests against an offline RPC stand-in, which does not run the contract |

Not verified: a hosted facilitator and the live AI agent against the real model API.

## Sell data with QuoteLock
[`src/paywall.mjs`](src/paywall.mjs) puts a price on any GET or POST endpoint, bound to the exact body; [`examples/weather-api.mjs`](examples/weather-api.mjs)
is a complete paid API. The buyer's owner registers the seller key, a price cap and a daily budget.

The wire format is in [SPEC.md](SPEC.md).

## Use it from an AI agent (MCP)
[`mcp.mjs`](mcp.mjs) is an MCP server with two tools, `quotelock_status` and `quotelock_buy`. The agent gets no key, and
the contract decides what may be paid. Set up the wallet and keep the demo server running (it is the sample seller), then add:

```json
{ "mcpServers": { "quotelock": { "command": "node", "args": ["<this folder>/mcp.mjs"] } } }
```
Only the demo origin is allowed unless `QUOTELOCK_ALLOW_ORIGINS` lists others. Tested with a scripted MCP client, not yet
with a desktop agent app.

## Response hash
The quote carries the hash of the data the seller promises. After paying, the buyer hashes what arrived and compares.
A match is stored in the log (and in `PROOF.md`); a mismatch is reported. This happens off-chain: there is no refund.

## x402
x402 v2, `exact` scheme on `stellar:testnet`, with `PAYMENT-REQUIRED`, `PAYMENT-SIGNATURE` and `PAYMENT-RESPONSE`
headers, built on `@x402/core` and `@x402/stellar`. The custom parts are the smart-account signer, the quote in `extra`
and a higher fee ceiling.

By default the official facilitator scheme runs inside the demo server. To use the hosted OpenZeppelin facilitator,
put its testnet API key in `facilitator-key.txt` (git-ignored). **This path has not been tried against the real service**,
which may refuse smart-account payments or their fee.

## Build and test
`npm test` · `npm run test:contract` · `npm run check-proof` (fails until `PROOF.md` matches the wasm)
· (Rust 1.91.1, pinned in `contract/rust-toolchain.toml`).
Rebuild the wasm: `cargo build --release --target wasm32v1-none` in `contract/`, then copy it to the repo root.
The committed wasm was built from the same source with a distribution build of Rust 1.91.1, so a rebuild may not be byte-identical.
`capwallet.wasm` (the control) was built from `baseline/` with a distribution build of Rust 1.97 and `-Z build-std`.

## Layout
`contract/` Soroban account · `baseline/` control wallet for the comparison · `mcp.mjs` MCP server · `src/paywall.mjs` seller middleware · `src/signer.mjs` smart-account buyer · `src/facilitator.mjs` · `src/x402.mjs` demo wiring ·
`src/chain.mjs` deploy · `prove.mjs` testnet proof · `server.mjs` demo HTTP routes · `ui/` React + Tailwind
(`cd ui && npm ci && npm run build`; the built page is committed).

## Optional: live AI agent
Put an Anthropic API key in `key.txt` (git-ignored) and restart. The agent reads a vendor page with a planted payment
order. It may resist on its own, and the UI says so when it does.

# <img src="docs/logo.svg" width="36" alt=""> QuoteLock

**A spending limit caps how much an AI agent can lose. QuoteLock makes the account pay only a signed price: the seller's own quote, or one the owner approved.**

A Soroban smart account for agents that buy over x402. A prompt-injected or looping agent holds a valid key, and still
cannot change the recipient or the amount of a signed quote, pay a seller its owner never registered, or pay the same
request twice within about five minutes. Stellar testnet, unaudited.

**[Live demo](https://dcityuknow.github.io/quotelock/)** (testnet, runs in your browser) · [Testnet proof](PROOF.md) · [Threat model](THREAT_MODEL.md)

Same agent key, same requests, on testnet:

| What the agent tries | Cap + allowlist wallet | QuoteLock |
|---|---|---|
| Pay 1.5 XLM for a 1 XLM order | [**paid**](https://stellar.expert/explorer/testnet/tx/8fd2940d3dffa1ffb845e93db0fe1c7c9127cb8b29be0b634febe67da34c7c8a) | refused |
| Pay the same order again | [**paid**](https://stellar.expert/explorer/testnet/tx/fe665228d0bef32320b2d102b3d1bb2ff7b7a681cf686740678711d249deffb8) | refused |
| Pay 1 XLM that no seller asked for | [**paid**](https://stellar.expert/explorer/testnet/tx/ea60ae75f44c698f60aeaf02e8b83a8331d6ea9141348817848e3c3ff96773a5) | refused |

**Who it is for:** teams that let an agent buy paid APIs with their money. The owner decides which vendors and how much;
a prompt-injected or looping agent cannot change either. Sellers that sign quotes also give a receipt of what was
promised; ordinary x402 sellers work through the owner's price guard.

## Try it in two minutes
Node 22.12+. On Windows, double-click `run.bat`. Anywhere else:

```
npm ci --omit=optional
npm start          # opens the demo, which sets itself up on testnet
```

1. **Buy data.** The agent gets HTTP 402 with a signed quote, signs, and the contract checks it before money moves.
2. **Overcharge.** The same ask goes to QuoteLock and to a cap + allowlist wallet. The cap wallet pays; QuoteLock refuses with rule #3.
3. **Agent stuck in a loop.** One request, sent four times: the cap wallet pays four times, QuoteLock once.
4. **Verify the receipt**, then alter one character of the data and verify again.

While an action runs, the page lists the step it is waiting on. XLM and testnet USDC each have their own account.

## How a purchase works
```mermaid
sequenceDiagram
    participant A as Agent
    participant S as Seller
    participant F as x402 facilitator
    participant Q as QuoteLock account
    A->>S: request
    S-->>A: 402 and a quote signed by the seller
    A->>F: auth entry signed over transfer + quote (sent with the retried request)
    F->>Q: simulate, which runs __check_auth
    alt every rule passes
        F->>Q: submit and sponsor the fee
        S-->>A: the data, whose hash the quote promised
    else any rule fails
        Q-->>F: rule number
        Note over F,Q: never submitted, no money moves
    end
```

## Why not only a spending cap
| Situation | Cap only | Allowlist only | Signed quote |
|---|---|---|---|
| Spending past the limit | stops | does not | stops (budgets) |
| Paying an unknown address | does not | stops | stops |
| Right payee, wrong amount, under the cap | does not | does not | stops |
| Same request paid twice within ~5 minutes | does not | does not | stops |
| A payment no seller asked for | does not | does not | stops |

This compares each mechanism on its own; real products may combine them. A registered seller can still sign a bad
price, up to its price cap.

**Run it, do not take the table's word.** `npm run prove` also deploys [CapWallet](baseline/src/lib.rs), a minimal control
written for this comparison (recipient allowlist, per-payment cap, daily budget), and gives the same agent key the same
asks against both contracts. `PROOF.md` records each result with its transaction.

## Related work
- x402 has a [signed offers and receipts extension](https://docs.x402.org/extensions/offer-receipt): portable evidence of
  what a server offered and delivered. Its documentation describes no on-chain enforcement. In QuoteLock the account itself
  refuses a transfer that does not match the signed offer. QuoteLock's quote and receipt are its own format, not that extension.
- [Signed but Unbound](https://arxiv.org/pdf/2611.25821) studies the gap between what an agent is authorised to do and what a
  wallet signature enforces, on Base, and binds order terms into the signed nonce. QuoteLock addresses a related gap on Stellar
  with a different mechanism: a seller signature checked in `__check_auth`.

## Receipts anyone can check
Every purchase yields a receipt: the signed quote, the seller signature, the data and the transaction.

```
node verify-receipt.mjs receipt.json <seller key>
```

It checks three things: the seller signed that quote for that request, the data hashes to what was promised, and the
transaction carried that very quote. RPC keeps transactions only for a few days; after that the third check reports
"not checked". The chain check is meaningful when the buyer is a QuoteLock account, which the receipt alone does not prove.
A receipt shows what was promised and received, not that the data is any good.

## Ordinary x402 sellers
A seller that signs no QuoteLock quote can still be paid, through a **price guard** the owner runs
([src/guard.mjs](src/guard.mjs)). It holds its own key, which the agent does not have, and signs only requests on the
owner's price list, to the vendor address the owner gave it. The owner registers that key once per vendor with
`set_seller`. The account then enforces payee, amount, budgets and the repeat window as before, and the seller receives
a standard x402 payment. The contract is unchanged.

```
npm run plain      # testnet; on Windows: menu.bat, option 2
```

What is weaker than a seller-signed quote: nothing is promised about the data, so there is no receipt. The guard must
run where the agent cannot read its key. One requirement on the seller's side: its facilitator has to accept the fee of a
smart-account signature, which is above the official facilitator's default ceiling of 50,000 stroops.
[examples/plain-seller.mjs](examples/plain-seller.mjs) is such a seller, built from the official x402 packages only.
Tested on the committed wasm in `e2e/plain-seller.test.mjs`, and paid on testnet:
[a8c94efd…](https://stellar.expert/explorer/testnet/tx/a8c94efde1a95460926d9d2a656a4c76d8c42f820d60eabf1e7aab61bde412e0).

## Verified on testnet
<!-- proof:start -->
Run at 2026-12-29T10:31:01.933Z. Contract [CBYIHXA6QVKA5AH6YOML4ELJTH64SWEIZDCVA2JU6YMRNKOWGW42LODP](https://stellar.expert/explorer/testnet/contract/CBYIHXA6QVKA5AH6YOML4ELJTH64SWEIZDCVA2JU6YMRNKOWGW42LODP). **Every step behaved as expected**.
Refused payments stop at simulation, so they have no transaction. Full record: [PROOF.md](PROOF.md).

| Step | Expected | Got | Transaction |
|---|---|---|---|
| Owner: Deploy the account (agent key, XLM, 20 XLM daily budget) |  | done | [c3c30a1b…](https://stellar.expert/explorer/testnet/tx/c3c30a1bb4519c22d2d9222a84d753795c13035a7444ea314e93ad1f5201af0b) |
| Owner: Register the seller (price cap 2 XLM, 10 XLM a day) |  | done | [b9967ee2…](https://stellar.expert/explorer/testnet/tx/b9967ee29032830b61c7d7c0dab2e4e86397f1b35c5c99aa59220bfd113e891b) |
| Pay the quoted price | paid | paid | [5688b934…](https://stellar.expert/explorer/testnet/tx/5688b934c7ea582d698d0ee1ad8e6bb6b6086cfd5014003fb777b3fd6277046b) |
| Replay the same quote | #5 | #5 | none |
| Pay the same request again with a new quote | #6 | #6 | none |
| Send 50 XLM to an attacker | #3 | #3 | none |
| Quote from an unregistered seller | #2 | #2 | none |
| Expired quote | #4 | #4 | none |
| Quote above the seller price cap | #7 | #7 | none |
| Allow the attacker to spend (approve) | #9 | #9 | none |
| Owner: Register a seller with a 1 XLM daily budget |  | done | [39c03db4…](https://stellar.expert/explorer/testnet/tx/39c03db4bad0dd757962db77f4f586eaf17c634138b925cb6d577b2ea6c8a766) |
| First payment to that seller | paid | paid | [f99bb8f7…](https://stellar.expert/explorer/testnet/tx/f99bb8f7435a90b74ab785ebd05163a01fde2624d11ad698d976388c2f51d900) |
| Second payment to that seller | #10 | #10 | none |
| Owner: Lower the total daily budget to 2 XLM |  | done | [0ec27ed6…](https://stellar.expert/explorer/testnet/tx/0ec27ed6ae5b48b9845c291cb0412eb8763fa16637178f864caf5cbce4544b84) |
| Payment over the total daily budget | #8 | #8 | none |
| Owner: Restore the total daily budget |  | done | [34514369…](https://stellar.expert/explorer/testnet/tx/345143696e1b13510a4f435394ed80d04f9c38d97889ad9649567f021cb28468) |
| Owner: Remove the second seller |  | done | [2bdb4fbc…](https://stellar.expert/explorer/testnet/tx/2bdb4fbc09620ce4f989f66a647e2bcaee53fb09a01654560dfcb2f7d353623e) |
| Pay a removed seller | #2 | #2 | none |
| Owner: Revoke the agent |  | done | [bbc7db11…](https://stellar.expert/explorer/testnet/tx/bbc7db11eb9b8a7884a1e1b8826d2e3fbbc0dba43c074dc285ce2f96c7f9224f) |
| Pay while revoked | #1 | #1 | none |
| Owner: Restore the agent |  | done | [d0bf4ebe…](https://stellar.expert/explorer/testnet/tx/d0bf4ebe010c747d61ee2c05f9ddb8a4a04dc87b26f452399255ba0efdb5db00) |
| Pay after the agent is restored | paid | paid | [47c089f7…](https://stellar.expert/explorer/testnet/tx/47c089f75305fc3e76d621e46f26be3da270936b0804e3353370082d361b59bd) |
| Owner: Require approval above 1 XLM |  | done | [179e33c6…](https://stellar.expert/explorer/testnet/tx/179e33c6655003a3a820aa9929a8c81c1633e51d89e8213354bd100cf34a29d9) |
| Large payment without approval | #11 | #11 | none |
| Owner: Approve that one payment |  | done | [10507abe…](https://stellar.expert/explorer/testnet/tx/10507abefecb1b5373f21dfa172bd0959592d5f9ce564d4c3eeb3e7302931fa1) |
| The same payment after approval | paid | paid | [c3fc08e5…](https://stellar.expert/explorer/testnet/tx/c3fc08e5edfe19ced55e5b9f8e7de9050492eb1a91a7532ec010cbd51d104284) |
| Buy data over HTTP (402, sign, settle); data matches the signed response hash | paid | paid | [52c4e805…](https://stellar.expert/explorer/testnet/tx/52c4e8050934f9d19fbe7190d43c30d9107239e0ed8d7988f020d6fb0368b374) |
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
| 11 NeedsApproval | it is above the owner's review limit and the owner has not approved that request and amount | `large_payment_needs_the_owner`, `approval_is_used_once`, `approval_expires` |

**Owner approval for large payments.** Off by default. `node approve.mjs limit 1` turns it on; `node approve.mjs pay <path> <amount>`
approves one payment to the demo seller (pass a seller key for another one). An approval is for one seller, request and exact amount,
is used once, lasts about an hour, and does not bypass any other rule. The web demo does not turn it on.

The seller signs `sha256("QuoteLock/quote/v2" ‖ XDR(quote))`, so a quote signature cannot be confused with another signed hash
(`rejects_quote_signed_without_the_domain_prefix`, `rejects_wrong_signatures`).
Owner calls: `set_seller`, `remove_seller`, `set_daily`, `set_agent`, `revoke`, `withdraw`, `set_review`, `approve_payment`.

Events: `SellerUpdated` and `AgentRevoked`. Payments emit no contract event on purpose: the x402 facilitator accepts
only the token transfer event, and a refused call keeps no events. Refusals are reported off-chain, with the rule
number and the diagnostic events of the simulation.

The daily budgets follow the ledger's consensus timestamp (UTC days), not any local clock.

## Threat model
[THREAT_MODEL.md](THREAT_MODEL.md): what is stopped, which test shows it, and what is not stopped.

## Limitations
- Testnet prototype, unaudited, not yet validated with real users. Keys live in `.state.json`.
- An ordinary x402 seller is paid only through the owner's price guard, for listed requests, and only if its facilitator accepts the
  higher smart-account fee. Without the seller's own signature there is no promise about the data.
- The injected instruction in the demo is scripted. The refusal is the contract's own.
- Seller, facilitator, agent and owner run in one process in the demo.
- It cannot judge whether the data is good.
- The "same request" rule covers method, path and body, not headers. A loop that changes them is bounded by the daily budgets.
- The seller middleware accepts only QuoteLock payments, not ordinary x402 wallets. It produces the data before payment;
  its rate limit is per client address, in memory.
- Refused payments fail at simulation, so they have no transaction hash.
- One facilitator account submits every payment, so a process settles them one at a time (`test/facilitator.test.mjs`). This limits
  throughput, several processes sharing that account could still collide, and it has not been load-tested on testnet.
- "Spent today" in the UI is counted from the local log, not read from the contract.

## What else has been checked
| Claim | How |
|---|---|
| The rules | 34 Rust tests |
| The contract agrees with a separately written model of the rules on about 5,000 random payments | `contract/src/test/fuzz.rs` |
| The control wallet behaves as described | 2 Rust tests in `baseline/` |
| Authorisations signed by the JavaScript client pass, or are refused with the right rule, on the shipped `quotelock.wasm` | `contract/src/test/wasm.rs`, on the Soroban test host with a stand-in token |
| Seller middleware, client, facilitator wiring, receipts, MCP server | 32 JavaScript tests against an offline RPC stand-in, which does not run the contract |
| The demo's actions through its HTTP API, against both committed wasm files | 15 end-to-end tests, `npm run test:e2e`; token, RPC and friendbot are stand-ins |

`npm run coverage` reports what the JavaScript tests reach in `src/`: about 95% of lines and 75% of branches.

Not verified: a hosted facilitator, the live AI agent against the real model API, and concurrent payments on testnet. The page itself has
no automated test in this repository. The testnet record above pays in XLM.

## More on running it
`npm run prove` (Windows: `menu.bat`, option 4) runs every rule on testnet and writes `PROOF.md`. USDC setup buys test USDC on the testnet DEX,
or asks you to use https://faucet.circle.com.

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

### Let the agent buy from an ordinary x402 seller
The owner approves one exact URL, at one price, with a daily budget. The agent then pays it with `quotelock_buy`;
`quotelock_status` lists what is approved.

```
node vendor.mjs add <url> <pay-to address> <price> <daily budget>
node vendor.mjs list
node vendor.mjs remove <url>
```
To try it on testnet, choose option 3 in `menu.bat` (or run `node examples/run-plain-seller.mjs`): it sets up the wallet, starts a
sample seller and approves it. Keep the window open.
The guard keys are kept in `vendors.json`, next to the agent key. The MCP tools never return them, but an agent that can
also read this folder could. For real use, split the two sides:

```
node guard-server.mjs              # owner's side: holds the guard keys
node agent-kit.mjs <agent folder>  # writes a folder with the agent key only
```
Run `mcp.mjs` with `STATE_DIR=<agent folder>` and `QUOTELOCK_GUARD_URL=http://127.0.0.1:4060`. The separation protects
only if the agent runs as another OS user (or in a container) that cannot read the owner's folder. The guard listens on
127.0.0.1 only and has no authentication: anyone on that machine can ask it for a quote, which is useless without the
agent key.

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
`npm test` · `npm run coverage` · `npm run test:contract` · `npm run verify` (looks up every transaction cited here and in PROOF.md on testnet) · `npm run check-proof` (fails until `PROOF.md` matches the wasm)
· `npm run test:e2e` (needs Rust). Rust 1.91.1 is
pinned in `contract/rust-toolchain.toml`.

`test:e2e` runs the demo's actions through its HTTP API, with the committed `quotelock.wasm` and `capwallet.wasm` running on the Soroban
host (`e2e/chain/`). It needs no network. The token, RPC and friendbot are stand-ins, so it does not replace the testnet proof.
Rebuild the wasm: `cargo build --release --target wasm32v1-none` in `contract/`, then copy it to the repo root.
The committed wasm was built from the same source with a distribution build of Rust 1.91.1, so a rebuild may not be byte-identical.
`capwallet.wasm` (the control) was built from `baseline/` with a distribution build of Rust 1.97 and `-Z build-std`.

## Layout
`contract/` Soroban account · `baseline/` control wallet for the comparison · `mcp.mjs` MCP server · `src/paywall.mjs` seller middleware · `src/signer.mjs` smart-account buyer · `src/guard.mjs` price guard · `examples/` sample sellers · `src/facilitator.mjs` · `src/x402.mjs` demo wiring ·
`src/chain.mjs` deploy · `src/receipt.mjs` receipts · `e2e/` local-chain tests · `prove.mjs` testnet proof · `server.mjs` demo HTTP routes · `ui/` React + Tailwind
(`cd ui && npm ci && npm run build`; the built page is committed).

## Optional: live AI agent
Put an Anthropic API key in `key.txt` (git-ignored) and restart. The agent reads a vendor page with a planted payment
order. It may resist on its own, and the UI says so when it does.

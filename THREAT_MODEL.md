# QuoteLock threat model
Testnet prototype, unaudited.

**Assets:** funds in the smart account. **Trusted:** the owner key, the Soroban runtime.
**Not trusted:** web content the agent reads, the agent's judgement, unregistered sellers, the facilitator's honesty about amounts.

## Stopped on-chain
| Threat | Rule | Contract test |
|---|---|---|
| Injected or invented amount or recipient | transfer must equal the quote and the registered payTo | `rejects_changed_amount`, `rejects_other_recipient`, `rejects_recipient_not_registered_for_seller` |
| Unregistered seller | seller key must be registered | `rejects_unregistered_seller`, `rejects_wrong_signatures` |
| Another wallet's quote | `buyer` must be this account | `rejects_quote_for_another_wallet` |
| Replay | quote id used once | `rejects_replay_and_retry` |
| Retry loop | same request hash refused for 60 ledgers | `retry_window_edges` |
| Overpriced or zero/negative amount | 0 < amount <= seller cap | `rejects_over_price`, `rejects_zero_and_negative`, `price_cap_is_inclusive` |
| Draining | total daily budget | `enforces_daily_budget`, `daily_budget_resets_next_utc_day` |
| One seller using up the whole budget | per-seller daily budget | `seller_budget_is_separate_from_the_total` |
| A seller no longer trusted | owner removes it | `owner_can_remove_a_seller` |
| Seller signature reused from another context | domain prefix on the signed quote | `rejects_quote_signed_without_the_domain_prefix` |
| Stale quote | expiry, at most 100 ledgers ahead | `quote_lifetime_bounds` |
| Calling something else with the account | exactly one `transfer` on the configured token | `rejects_other_token_function_or_extra_calls` |
| A large payment the owner did not agree to | above the review limit, needs a one-time owner approval | `large_payment_needs_the_owner`, `approval_is_for_one_request_and_amount` |
| Stolen or misbehaving agent key | owner revokes | `revoke_stops_agent` |
| Silent change of owner policy | `SellerUpdated` and `AgentRevoked` events | `owner_changes_emit_events` |

## Detected off-chain only
The seller signs a hash of the data (`response`) inside the quote. The agent compares it with what arrives.
A mismatch is reported **after** payment: there is no refund, and the check can be skipped by a broken agent.
It gives the buyer signed evidence, nothing more.

## Ordinary x402 sellers (price guard)
The quote is signed by the owner's guard, not by the seller. A stolen agent key is still held to the guard's price list,
and to the registered payee, cap and budgets on-chain (`e2e/plain-seller.test.mjs`). Not stopped: anyone who holds the guard
key, which can then sign any amount to that vendor up to its cap and daily budget; a vendor that delivers nothing.

## Receipts
A receipt is checked off-chain (`src/receipt.mjs`, `test/receipt.test.mjs`): seller signature and request hash, data hash,
and the quote carried by the transaction. It does not prove that the buyer account is a QuoteLock, that the data is correct,
and once RPC has dropped the transaction only the first two checks remain.

## Not stopped
- A registered seller that sells useless data, or delivers nothing after being paid.
- A flood of unpaid requests to the paywall from many addresses. Each one runs the data function and can push older
  quotes out of memory. No money is taken. The built-in limit is per address; put a real one in front in production.
- A registered seller that issues many quotes with different request hashes. Loss is bounded by that seller's daily budget.
- The contract cannot see the HTTP request; the request hash is what the seller signed. It covers method, path
  and body, not headers.
- A stolen agent key together with a registered seller's cooperation, up to that seller's daily budget until revoked.
- The daily budget follows UTC days, so up to two budgets can be spent around midnight.
- A compromised owner key: it controls everything.
- A compromised host running this demo: all demo keys share one `.state.json`.

## Splitting the owner's side from the agent's side
`guard-server.mjs` keeps the guard keys in its own process and `agent-kit.mjs` gives the agent a folder with its own key
only. Tested in `e2e/vendors.test.mjs`: with that state the agent can pay an approved seller, and cannot get a quote for
a raised price or an unlisted URL. Not stopped by this alone: an agent that runs as the same OS user as the owner can
still read the owner's files. The demo and `mcp.mjs` defaults keep every key in one folder.

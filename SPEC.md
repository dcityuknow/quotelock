# Signed quotes for x402 on Stellar (QuoteLock quote v2)

What a seller, a buyer and the account contract must agree on, so that any of the three can be written again in another language.

## Where the quote travels
An x402 v2 `exact` payment requirement. The quote and the seller signature go in `extra`, which other clients ignore.

1. The buyer sends the request with `x-buyer: <its contract address>`.
2. The seller answers 402 with `accepts[0].extra = { areFeesSponsored: true, quote, sellerSig }`.
3. The buyer checks the quote, signs, and repeats **the same request** with `PAYMENT-SIGNATURE`.

## Fields
| Field | Type on-chain | Meaning |
|---|---|---|
| `buyer` | Address | the only account that may pay this quote |
| `seller` | BytesN<32> | ed25519 public key the owner registered |
| `pay_to` (`payTo` in JSON) | Address | must equal the registered payTo and the transfer recipient |
| `token` | Address | the only token the account moves |
| `amount` | i128 | the exact transfer amount |
| `request` | BytesN<32> | request hash, below |
| `response` | BytesN<32> | sha256 of the data promised. Checked by the buyer off-chain |
| `expires` | u32 | ledger sequence, at most 100 ahead |
| `id` | BytesN<32> | random, paid at most once |

## Request hash
```
no body:    sha256(METHOD ‖ " " ‖ path-with-query)
with body:  sha256(METHOD ‖ " " ‖ path-with-query ‖ "\n" ‖ hex(sha256(body bytes)))
```
Headers and host are not covered. The seller key identifies who is asking to be paid.

## Signatures
```
qh         = sha256("QuoteLock/quote/v2" ‖ XDR(ScVal map of the quote, keys sorted))
seller_sig = ed25519(seller key, qh)
agent_sig  = ed25519(agent key, sha256(soroban_auth_payload ‖ qh))
signature  = { agent_sig, quote, seller_sig }
```
A byte-exact encoding vector is in `contract/src/test.rs` (`javascript_encoding_matches`).

## What the account accepts
Exactly one context: `token.transfer(account, pay_to, amount)`. The checks and their error numbers are listed in the README.

## Receipt (version 1)
```
{ version: 1, network, method, path, body?, data, quote, sellerSig, txHash }
```
`data` is the response body as received, `quote` and `sellerSig` are as in the 402 answer. A verifier recomputes the request hash
from `method`, `path` and `body`, checks `seller_sig` over `qh`, compares `sha256(data)` with `quote.response`, and compares `qh` with
the quote inside the account signature of transaction `txHash`.

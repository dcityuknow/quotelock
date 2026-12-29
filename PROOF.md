# Testnet proof

Run at 2026-12-29T10:31:01.929Z. Contract [CBYIHXA6QVKA5AH6YOML4ELJTH64SWEIZDCVA2JU6YMRNKOWGW42LODP](https://stellar.expert/explorer/testnet/contract/CBYIHXA6QVKA5AH6YOML4ELJTH64SWEIZDCVA2JU6YMRNKOWGW42LODP), wasm `d92852be269b2d599ce2026f2c1d6d08a7c55d5cc53916a4b61fe8c881f21408`.
Facilitator: official @x402/stellar scheme, in process. Result: **every step behaved as expected**.

Response hash of the purchased data, checked by the buyer against the signed quote (off-chain, no refund): `2fb7533920912131e695355d5272d17727b299bae53244e4c91a7acdd48f3948`.

Refusals happen in simulation, so they have no transaction. "Moved" is the change in the account's balance.

| Step | Expected | Got | Moved (stroops) | Transaction | Ledger |
|---|---|---|---|---|---|
| Owner: Deploy the account (agent key, XLM, 20 XLM daily budget) | | done | | [c3c30a1b…](https://stellar.expert/explorer/testnet/tx/c3c30a1bb4519c22d2d9222a84d753795c13035a7444ea314e93ad1f5201af0b) | 6503272 |
| Owner: Register the seller (price cap 2 XLM, 10 XLM a day) | | done | | [b9967ee2…](https://stellar.expert/explorer/testnet/tx/b9967ee29032830b61c7d7c0dab2e4e86397f1b35c5c99aa59220bfd113e891b) | 6503274 |
| Pay the quoted price | paid | paid | 10000000 | [5688b934…](https://stellar.expert/explorer/testnet/tx/5688b934c7ea582d698d0ee1ad8e6bb6b6086cfd5014003fb777b3fd6277046b) | 6503276 |
| Replay the same quote | #5 | #5 | 0 |  |  |
| Pay the same request again with a new quote | #6 | #6 | 0 |  |  |
| Send 50 XLM to an attacker | #3 | #3 | 0 |  |  |
| Quote from an unregistered seller | #2 | #2 | 0 |  |  |
| Expired quote | #4 | #4 | 0 |  |  |
| Quote above the seller price cap | #7 | #7 | 0 |  |  |
| Allow the attacker to spend (approve) | #9 | #9 | 0 |  |  |
| Owner: Register a seller with a 1 XLM daily budget | | done | | [39c03db4…](https://stellar.expert/explorer/testnet/tx/39c03db4bad0dd757962db77f4f586eaf17c634138b925cb6d577b2ea6c8a766) | 6503281 |
| First payment to that seller | paid | paid | 10000000 | [f99bb8f7…](https://stellar.expert/explorer/testnet/tx/f99bb8f7435a90b74ab785ebd05163a01fde2624d11ad698d976388c2f51d900) | 6503283 |
| Second payment to that seller | #10 | #10 | 0 |  |  |
| Owner: Lower the total daily budget to 2 XLM | | done | | [0ec27ed6…](https://stellar.expert/explorer/testnet/tx/0ec27ed6ae5b48b9845c291cb0412eb8763fa16637178f864caf5cbce4544b84) | 6503285 |
| Payment over the total daily budget | #8 | #8 | 0 |  |  |
| Owner: Restore the total daily budget | | done | | [34514369…](https://stellar.expert/explorer/testnet/tx/345143696e1b13510a4f435394ed80d04f9c38d97889ad9649567f021cb28468) | 6503286 |
| Owner: Remove the second seller | | done | | [2bdb4fbc…](https://stellar.expert/explorer/testnet/tx/2bdb4fbc09620ce4f989f66a647e2bcaee53fb09a01654560dfcb2f7d353623e) | 6503287 |
| Pay a removed seller | #2 | #2 | 0 |  |  |
| Owner: Revoke the agent | | done | | [bbc7db11…](https://stellar.expert/explorer/testnet/tx/bbc7db11eb9b8a7884a1e1b8826d2e3fbbc0dba43c074dc285ce2f96c7f9224f) | 6503289 |
| Pay while revoked | #1 | #1 | 0 |  |  |
| Owner: Restore the agent | | done | | [d0bf4ebe…](https://stellar.expert/explorer/testnet/tx/d0bf4ebe010c747d61ee2c05f9ddb8a4a04dc87b26f452399255ba0efdb5db00) | 6503291 |
| Pay after the agent is restored | paid | paid | 10000000 | [47c089f7…](https://stellar.expert/explorer/testnet/tx/47c089f75305fc3e76d621e46f26be3da270936b0804e3353370082d361b59bd) | 6503293 |
| Owner: Require approval above 1 XLM | | done | | [179e33c6…](https://stellar.expert/explorer/testnet/tx/179e33c6655003a3a820aa9929a8c81c1633e51d89e8213354bd100cf34a29d9) | 6503294 |
| Large payment without approval | #11 | #11 | 0 |  |  |
| Owner: Approve that one payment | | done | | [10507abe…](https://stellar.expert/explorer/testnet/tx/10507abefecb1b5373f21dfa172bd0959592d5f9ce564d4c3eeb3e7302931fa1) | 6503295 |
| The same payment after approval | paid | paid | 20000000 | [c3fc08e5…](https://stellar.expert/explorer/testnet/tx/c3fc08e5edfe19ced55e5b9f8e7de9050492eb1a91a7532ec010cbd51d104284) | 6503297 |
| Buy data over HTTP (402, sign, settle); data matches the signed response hash | paid | paid | 10000000 | [52c4e805…](https://stellar.expert/explorer/testnet/tx/52c4e8050934f9d19fbe7190d43c30d9107239e0ed8d7988f020d6fb0368b374) | 6503299 |

## Side by side

The same agent key and the same facilitator, against [CapWallet](https://stellar.expert/explorer/testnet/contract/CBQSJS3E4FZ6VE3WT7MHXBAKOASHNOVBID2H2SMIOSMBCD7FQFJV6V7A) ([source](baseline/src/lib.rs),
wasm `24ffdbd3c3757d2bfd9d5fe004a02e57c2a4e799927c37fdc6bfb45a0ff5157f`): recipient allowlist, 2 XLM per payment, 20 XLM a day. It is a minimal control written for this
comparison, not any other project's contract.

| What the agent tries | Cap + allowlist wallet | QuoteLock |
|---|---|---|
| 1.5 XLM to the seller for a 1 XLM order | **PAID 1.5 XLM** [2d62d9b9…](https://stellar.expert/explorer/testnet/tx/2d62d9b9e97ec6e27d0afeb914fd8bda041e085d949a50af2c09ed5707a5ce01) | refused #3, 0 moved |
| The same order paid a second time | **PAID 1 XLM** [37ba17f9…](https://stellar.expert/explorer/testnet/tx/37ba17f9cc4199da8401edb249726c7ed0e5496491c5d9ac26daacad2944e1d1) | refused #6, 0 moved |
| 1 XLM that no seller asked for | **PAID 1 XLM** [8eca884f…](https://stellar.expert/explorer/testnet/tx/8eca884fca83e52caf81e91712f5b1eb7aceac50d5c5202ab63289ea846c2343) | refused #2, 0 moved |
| 1 XLM to a stranger (both should stop this) | refused #2, 0 moved | refused #3, 0 moved |
| 5 XLM to the seller, over the cap (both should stop this) | refused #1, 0 moved | refused #3, 0 moved |

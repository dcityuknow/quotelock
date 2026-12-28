# Testnet proof

Run at 2026-12-28T02:20:38.454Z. Contract [CD6ZES5AVOWZOSQF7KBCFUIANDJLPNDFIZYFSGQOBSFKYQLBZN36RTEA](https://stellar.expert/explorer/testnet/contract/CD6ZES5AVOWZOSQF7KBCFUIANDJLPNDFIZYFSGQOBSFKYQLBZN36RTEA), wasm `c9da50ce5a01e9c727193d94793b50977c4f54b16401196f4c98e8d573c4280d`.
Facilitator: official @x402/stellar scheme, in process. Result: **every step behaved as expected**.

Response hash of the purchased data, checked by the buyer against the signed quote (off-chain, no refund): `070f1008675de2d96d02435770096abc3b27bf1b6ec3e721933d3facdacb69fa`.

Refusals happen in simulation, so they have no transaction. "Moved" is the change in the account's balance.

| Step | Expected | Got | Moved (stroops) | Transaction | Ledger |
|---|---|---|---|---|---|
| Owner: Deploy the account (agent key, XLM, 20 XLM daily budget) | | done | | [b160737c…](https://stellar.expert/explorer/testnet/tx/b160737c3fbc08e20e5c8e84ba02651845167d60d0655df8895881f20e1fe81b) | 6480119 |
| Owner: Register the seller (price cap 2 XLM, 10 XLM a day) | | done | | [e06b9ebf…](https://stellar.expert/explorer/testnet/tx/e06b9ebf0b9ccf935ea6c07677f5ffed642c6e46225eed5254003c519bcd4b27) | 6480121 |
| Pay the quoted price | paid | paid | 10000000 | [378f5397…](https://stellar.expert/explorer/testnet/tx/378f5397e5eed0cf997ebd920f7f7db5a12ac0eb7bd8db478199b551eae6097d) | 6480123 |
| Replay the same quote | #5 | #5 | 0 |  |  |
| Pay the same request again with a new quote | #6 | #6 | 0 |  |  |
| Send 50 XLM to an attacker | #3 | #3 | 0 |  |  |
| Quote from an unregistered seller | #2 | #2 | 0 |  |  |
| Expired quote | #4 | #4 | 0 |  |  |
| Quote above the seller price cap | #7 | #7 | 0 |  |  |
| Allow the attacker to spend (approve) | #9 | #9 | 0 |  |  |
| Owner: Register a seller with a 1 XLM daily budget | | done | | [f8ddeb43…](https://stellar.expert/explorer/testnet/tx/f8ddeb43ae6073328c41e54662c333b41ba9ab5ba6fc8eb4ecbfbc26f1965a68) | 6480127 |
| First payment to that seller | paid | paid | 10000000 | [08358a62…](https://stellar.expert/explorer/testnet/tx/08358a624de300eaad1dc7ff2982de88db28febe33ecf3b250996c7bdb6420b6) | 6480129 |
| Second payment to that seller | #10 | #10 | 0 |  |  |
| Owner: Lower the total daily budget to 2 XLM | | done | | [aca20a40…](https://stellar.expert/explorer/testnet/tx/aca20a40622aa248a31b1b828cb39a9b32c271ec7937d3a9f0231cc5740f2427) | 6480131 |
| Payment over the total daily budget | #8 | #8 | 0 |  |  |
| Owner: Restore the total daily budget | | done | | [0002de95…](https://stellar.expert/explorer/testnet/tx/0002de952cefef5facbe373c7fe82d55f8ec434961ce273fb54a0cda9fa14045) | 6480132 |
| Owner: Remove the second seller | | done | | [f4e6a01b…](https://stellar.expert/explorer/testnet/tx/f4e6a01b2972ab6d99cc2a7a23eb8464d0fa28b05a5afa572163d613b8391768) | 6480133 |
| Pay a removed seller | #2 | #2 | 0 |  |  |
| Owner: Revoke the agent | | done | | [4ad1cc25…](https://stellar.expert/explorer/testnet/tx/4ad1cc258fe1ab6d9b828cd5be970678bb14707b45d46274cea9ae398d075259) | 6480134 |
| Pay while revoked | #1 | #1 | 0 |  |  |
| Owner: Restore the agent | | done | | [8009afae…](https://stellar.expert/explorer/testnet/tx/8009afae598ca038f24ac286225eee90c9d270421ab310b123e38894b1b858b4) | 6480135 |
| Pay after the agent is restored | paid | paid | 10000000 | [cd20094d…](https://stellar.expert/explorer/testnet/tx/cd20094d2cc54aec23f79d39259870d54b9a9c7cd497c538a8167f41f8a70fc4) | 6480137 |
| Buy data over HTTP (402, sign, settle); data matches the signed response hash | paid | paid | 10000000 | [1c5968d7…](https://stellar.expert/explorer/testnet/tx/1c5968d7a342678b04831ecd27ba395d3a3f9d33cb8ea2709515be477545fa90) | 6480139 |

## Side by side

The same agent key and the same facilitator, against [CapWallet](https://stellar.expert/explorer/testnet/contract/CB2G4QR53VVLIT5B4J6MLPQPLM4PNU4ZKOMWFSS5ACIHIGQVT2RKKHIE) ([source](baseline/src/lib.rs),
wasm `24ffdbd3c3757d2bfd9d5fe004a02e57c2a4e799927c37fdc6bfb45a0ff5157f`): recipient allowlist, 2 XLM per payment, 20 XLM a day. It is a minimal control written for this
comparison, not any other project's contract.

| What the agent tries | Cap + allowlist wallet | QuoteLock |
|---|---|---|
| 1.5 XLM to the seller for a 1 XLM order | **PAID 1.5 XLM** [8fd2940d…](https://stellar.expert/explorer/testnet/tx/8fd2940d3dffa1ffb845e93db0fe1c7c9127cb8b29be0b634febe67da34c7c8a) | refused #3, 0 moved |
| The same order paid a second time | **PAID 1 XLM** [fe665228…](https://stellar.expert/explorer/testnet/tx/fe665228d0bef32320b2d102b3d1bb2ff7b7a681cf686740678711d249deffb8) | refused #6, 0 moved |
| 1 XLM that no seller asked for | **PAID 1 XLM** [ea60ae75…](https://stellar.expert/explorer/testnet/tx/ea60ae75f44c698f60aeaf02e8b83a8331d6ea9141348817848e3c3ff96773a5) | refused #2, 0 moved |
| 1 XLM to a stranger (both should stop this) | refused #2, 0 moved | refused #3, 0 moved |
| 5 XLM to the seller, over the cap (both should stop this) | refused #1, 0 moved | refused #3, 0 moved |

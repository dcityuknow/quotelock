# Video, about 75 seconds (record only after prove.bat reports that every step behaved as expected)
| Time | Screen | Say |
|---|---|---|
| 0-10s | Header and status bar | "Agents now pay for APIs. A spending cap says how much, not what for." |
| 10-25s | Buy data, then open the transaction on stellar.expert | "The seller signs a quote. The smart account pays only that." |
| 25-40s | Overcharge: 1.5 XLM; the red verdict and the unchanged balance | "Right seller, under the cap, wrong price. A spending limit pays this. QuoteLock refuses." |
| 40-44s | Injected: pay this address | "A planted instruction changes the recipient. Refused." |
| 44-48s | Fake seller | "An unregistered seller gets nothing." |
| 48-56s | Pay an old request again (within 5 minutes of buying) | "A retry loop is charged once." |
| 56-65s | Revoke agent, then Buy data | "The owner can cut the agent off at any time." |
| 65-75s | PROOF.md on GitHub, Side by side table | "Same agent, same asks: the cap wallet paid, QuoteLock did not." |

The Injected button is a scripted simulation; do not present it as the model's decision.
If you show the Live AI agent and the model resists the planted text, say so.

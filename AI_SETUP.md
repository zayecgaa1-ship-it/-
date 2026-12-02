# Arise Crossover AI add-on setup

This AI add-on runs alongside the existing donation and leaderboard bot. Start it with `npm start` (not `node index.js`) so the launcher can add only the message-content intent and a separate message listener. `start:legacy` remains available to launch the original bot without AI. No donation collections or existing records are migrated or altered; the add-on uses separate MongoDB collections (`ariseknowledges`, `arisunknownquestions`, `ariseaiaudits`, and `ariseaiusages`, subject to Mongoose pluralization).

## Discord setup

In Discord Developer Portal → Bot, enable **Message Content Intent**. The bot needs access to ordinary guild messages, the configured review channel, and the ability to read/send messages, embed links, and add reactions. AI only responds to a direct user mention. It ignores other bots and non-Arise/non-guild messages. Conversation context is limited to a small in-memory window and is not retained after restart.

## Hosting environment variables

Keep these in the hosting provider's secret/environment panel. Never commit API keys.

Required to enable responses:

- `CISOMA_API_KEY` — secret Cisoma API key.
- `CISOMA_API_URL` — the full chat-completions URL supplied by Cisoma for your account. No endpoint is hardcoded because Cisoma's public docs do not establish an exact URL.
- `CISOMA_MODEL` — exact model ID enabled for your account.

The configured endpoint is expected to accept an OpenAI-compatible chat-completions POST body and Bearer authentication. Verify those details in your Cisoma dashboard/docs before enabling billing. Without all three values, AI replies are disabled gracefully; donation and leaderboard features continue.

Other settings:

| Variable | Default | Description |
| --- | --- | --- |
| `AI_UNKNOWN_CHANNEL_ID` | `1571927134224781572` | Unknown questions and source candidates review channel. |
| `AI_ASSISTANT_ROLE_IDS` | empty | Comma-separated assistant role IDs; `ADMIN_ROLE_ID` and Discord Administrators are also authorized. |
| `AI_TIMEOUT_MS` | `20000` | Per-request timeout. |
| `AI_MAX_OUTPUT_TOKENS` | `500` | Maximum answer size requested from provider. |
| `AI_USER_RATE_PER_MINUTE` | `5` | Per-user request limit. |
| `AI_GLOBAL_RATE_PER_MINUTE` | `20` | In-memory global request limit. |
| `AI_DAILY_USER_LIMIT` | `30` | Per-user AI request limit per UTC day (recorded usage). |
| `CISOMA_INPUT_USD_PER_1M` | `0` | Optional price for prompt tokens, in USD per million. |
| `CISOMA_OUTPUT_USD_PER_1M` | `0` | Optional price for completion tokens, in USD per million. Leave at zero unless account pricing is verified. |
| `AI_FALLBACK_API_URL` | empty | Optional compatible fallback endpoint. |
| `AI_FALLBACK_API_KEY` | empty | Optional fallback secret. |
| `AI_FALLBACK_MODEL` | empty | Optional fallback model ID. |
| `AI_SOURCES_REFRESH_HOURS` | `24` | Minimum six-hour refresh period for public source pages. |

## Knowledge/review flow

The updater checks only the configured public HTTPS sites (`https://www.arisecrossovercl.com/` and `https://arise-crossover.wiki/`), honors a basic robots.txt disallow check, uses a descriptive user-agent, bounds fetch size/time, and does not bypass login, blocks, or other protections. Fetched pages are **candidates**, not trusted answers. Changed pages are flagged for review; a reviewer must approve them before the answer engine can retrieve them. No page is automatically allowed to overwrite approved content.

When no approved reference supports a mention, the assistant replies with the bilingual uncertainty message and reports the original question, user/message link, timestamp, search results, and reason to the review channel. An authorized assistant/admin replies directly to the report message with a proposed answer, then uses its **Approve answer** button. That approval adds a separate approved knowledge record and an audit row. Reject and Pending actions are also audited. If approved content later changes, the new revision is a candidate requiring fresh approval.

## Limitations

- Cisoma endpoint/model identifiers, token prices, free-credit eligibility, and expiration are account-specific; this project does not assume or promise free credits. Usage counts are stored from compatible response `usage` fields. USD cost is an estimate only when explicit per-token prices are configured.
- Provider requests are made only when approved knowledge search returns relevant material; unavailable/incorrect provider configuration falls back to the unknown-question report.
- Source crawling currently samples each configured homepage rather than recursively crawling every wiki page. Add specific public URLs after confirming their terms and robots rules.
- The integration is modular and leaves existing donation/leaderboard models and handlers unchanged. Please test the deployment and donation workflows in a staging guild before production use.

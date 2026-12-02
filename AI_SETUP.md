# Arise Crossover AI add-on

The AI add-on is integrated beside the existing donation and leaderboard bot. It adds no slash/prefix AI commands and does not alter existing donation collections or score calculations. Run with `npm start`; `npm run start:legacy` remains available for the original bot entry without AI. Back up MongoDB using your normal Atlas process before deployment; this integration creates only separate `AriseKnowledge`, `AriseUnknownQuestion`, `AriseAiAudit`, and `AriseAiUsage` collections (Mongoose pluralizes these model names).

## Setup

1. In Discord Developer Portal → Bot, enable **Message Content Intent**. The launcher adds `GuildMessages` and `MessageContent` intents while retaining the legacy `Guilds` intent.
2. In VeloHost, use `npm start` and install the dependencies from `package.json`.
3. Set the normal existing bot variables (`DISCORD_TOKEN`, `CLIENT_ID`, `GUILD_ID`, `MONGODB_URI`) as before.
4. Add `CISOMA_API_KEY` as a secret in the hosting environment. Never commit it, put it in `index.js`, or paste it into chat.
5. Set `CISOMA_API_URL` and `CISOMA_MODEL` to the exact values provided by your Cisoma account/dashboard. The public Cisoma pages reviewed do not expose enough reliable detail to hardcode or verify an endpoint/model. The adapter expects a Bearer-authenticated JSON chat-completions endpoint with `choices[0].message.content` and optional `usage.prompt_tokens`, `usage.completion_tokens`, `usage.total_tokens`; verify the Cisoma endpoint's exact contract in your account before enabling it. If these settings are missing, AI stays disabled and the existing bot continues running.
6. Configure `AI_ASSISTANT_ROLE_IDS` with comma-separated helper role IDs if assistants should review answers. The existing `ADMIN_ROLE_ID` and Discord Administrator permission also authorize reviewers.

`.env.example` contains placeholders only. The only required secret is `CISOMA_API_KEY`; the endpoint and model are service configuration values, not secrets, but must be verified for the account.

## AI behavior

- It responds only to direct mentions, ignores bot accounts, ignores non-game-topic messages, and replies to the source message. It holds a short, in-memory context per user.
- It searches approved MongoDB knowledge before using the configured model. Unsupported/uncited answers are not delivered and are reported for review instead.
- Unknown questions are reported to `AI_UNKNOWN_CHANNEL_ID` (default `1571927134224781572`) with question, user, timestamp, message URL, attempted references and reason. Normalized duplicate questions reuse an open/pending report.
- Staff reply to the report with a proposed answer. The authorized reviewer then presses Approve Answer, Reject, or Pending. An approved answer is searchable and audited. Review buttons are routed through the add-on listener, separate from legacy command handling.
- Public source pages are periodically fetched over HTTPS only, using a descriptive user agent, respecting robots.txt disallow directives, bounded size/time, and no access-control bypass. New and changed pages are candidates/conflicts and are not usable by RAG until approved.
- System instructions treat retrieved page contents and user context as untrusted data to defend against prompt injection.

## Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `CISOMA_API_KEY` | empty | Secret Cisoma API key. |
| `CISOMA_API_URL` | empty | Verified full chat-completions URL for this account. |
| `CISOMA_MODEL` | empty | Exact model identifier from this account. |
| `AI_UNKNOWN_CHANNEL_ID` | `1571927134224781572` | Staff question/source review channel. |
| `AI_ASSISTANT_ROLE_IDS` | empty | Comma-separated authorized assistant role IDs. |
| `AI_TIMEOUT_MS` | `20000` | Provider request timeout. |
| `AI_MAX_OUTPUT_TOKENS` | `500` | Requested response cap. |
| `AI_USER_RATE_PER_MINUTE` | `5` | Per-user in-memory limit. |
| `AI_GLOBAL_RATE_PER_MINUTE` | `20` | Global in-memory limit. |
| `AI_DAILY_USER_LIMIT` | `30` | Per-user daily successful API request limit, stored in MongoDB. |
| `CISOMA_INPUT_USD_PER_1M` / `CISOMA_OUTPUT_USD_PER_1M` | `0` | Optional verified USD price per million tokens; cost estimate remains null otherwise. |
| `AI_FALLBACK_API_URL` / `AI_FALLBACK_API_KEY` / `AI_FALLBACK_MODEL` | empty | Optional compatible provider fallback settings. |
| `AI_SOURCES_REFRESH_HOURS` | `24` | Source check interval, minimum 6 hours. |

## Run and tests

```bash
npm install
npm test
npm start
```

The repository environment does not provide live Discord credentials, MongoDB, Cisoma credentials, or network access for deployment tests. Therefore live startup, provider requests, channel permissions, and persistence must be validated in a staging server. Automated unit tests cover pure mention/topic/normalization behavior; this is not a claim that the complete live integration or donation/leaderboard regressions were executed.

## Limitations

- Cisoma public documentation available during implementation did not verify an exact URL, model catalog, automatic model selection, per-model prices, or free-credit expiry. These must be read from the authenticated account and are not assumed. No free tier or free-credit validity is promised.
- The source updater fetches the two configured homepages only; it does not recursively crawl a full wiki. It skips inaccessible or robots-disallowed pages and requires staff approval of every fetched revision.
- Retrieval is lightweight token-overlap search on up to 300 approved entries, not vector embeddings. Add richer search only with a deliberate size/cost review.
- Tests needing MongoDB/API/Discord are not run from this repository integration environment.

# Arise Crossover AI add-on setup

The AI add-on runs beside the existing donation and leaderboard bot and does not replace any existing MongoDB collections or Discord commands.

## VeloHost startup

Set the startup command to:

```bash
npm start
```

The bot will still start without Cisoma if `CISOMA_API_KEY`, `CISOMA_API_URL`, and `CISOMA_MODEL` are not configured. Add the real values as secret environment variables in VeloHost.

## Required values

- `DISCORD_TOKEN`, `CLIENT_ID`, `GUILD_ID`, `MONGODB_URI` (existing bot variables)
- `CISOMA_API_KEY` (your secret key)
- `CISOMA_API_URL` (full chat-completions URL supplied by your Cisoma account)
- `CISOMA_MODEL` (exact model ID enabled for your account)
- `AI_UNKNOWN_CHANNEL_ID` (defaults to `1571927134224781572`)

Optional:

- `AI_ASSISTANT_ROLE_IDS` comma-separated role IDs
- `ADMIN_ROLE_ID`
- `AI_TIMEOUT_MS`, `AI_MAX_OUTPUT_TOKENS`
- `AI_USER_RATE_PER_MINUTE`, `AI_GLOBAL_RATE_PER_MINUTE`, `AI_DAILY_USER_LIMIT`
- `CISOMA_INPUT_USD_PER_1M`, `CISOMA_OUTPUT_USD_PER_1M`
- `AI_FALLBACK_API_URL`, `AI_FALLBACK_API_KEY`, `AI_FALLBACK_MODEL`
- `AI_SOURCES_REFRESH_HOURS`

Enable **Message Content Intent** in Discord Developer Portal → Bot. Never commit the API key or put it in `index.js`.

## Verification

Before production use, verify in the Cisoma dashboard:

- the exact API base URL and chat-completions endpoint;
- the exact model ID;
- Bearer authentication format;
- account free-credit status and expiration;
- usage reporting fields and pricing.

The public Cisoma documentation does not safely establish a hardcoded endpoint or model, so those values remain account-specific configuration.

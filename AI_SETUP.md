# Arise Crossover AI add-on setup

The AI add-on is loaded by the normal `npm start` entry point and uses the existing MongoDB connection. It does not replace or reset any existing collections, donation records, leaderboard messages, roles, or Discord commands.

## Pelican startup

Use Node.js 20 or newer and set the startup command to `npm start`. Install dependencies with `npm install` (or `npm ci` if a lockfile is present). Do not use `node index.js`, because that bypasses the AI listener bootstrap.

## Required environment variables

Existing:

- `DISCORD_TOKEN`
- `CLIENT_ID`
- `GUILD_ID`
- `MONGODB_URI`

Inception:

- `INCEPTION_API_KEY`
- `INCEPTION_API_URL=https://api.inceptionlabs.ai/v1/chat/completions`
- `INCEPTION_MODEL=mercury-3`

Optional:

- `AI_UNKNOWN_CHANNEL_ID=1571927134224781572`
- `AI_ASSISTANT_ROLE_IDS`
- `ADMIN_ROLE_ID`
- `AI_TIMEOUT_MS=20000`
- `AI_MAX_OUTPUT_TOKENS=500`
- `AI_USER_RATE_PER_MINUTE=5`
- `AI_GLOBAL_RATE_PER_MINUTE=20`
- `AI_DAILY_USER_LIMIT=30`
- `INCEPTION_INPUT_USD_PER_1M=0`
- `INCEPTION_OUTPUT_USD_PER_1M=0`

## Discord configuration

Enable **Message Content Intent** in Discord Developer Portal → Bot. Grant View Channel, Read Message History, Send Messages, Embed Links, and permission to use application commands/review components in the relevant channels. Channel and role overwrites may block the bot even when gateway permissions exist.

The bot responds only to explicit bot mentions and ignores bot-authored messages. It searches approved knowledge before calling Inception and sends unsupported or failed questions to channel `1571927134224781572` for review. Approve, Reject, and Pending remain available only to configured administrators and assistants.

## Verification

Run `npm test`. Run `npm run ai:diagnostic` from Pelican after setting `INCEPTION_API_KEY`; the diagnostic never prints the key. It makes one real test completion and reports HTTP/text status only. Restart the bot and verify startup logs, mention detection, unanswered reports, and donation/leaderboard behavior.

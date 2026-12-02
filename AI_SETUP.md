# Arise Crossover AI add-on setup

The AI add-on is loaded by the normal `npm start` entry point and uses the existing MongoDB connection. It does not replace or reset any existing collections, donation records, leaderboard messages, roles, or Discord commands. It adds only its own `AriseKnowledge`, `AriseUnknownQuestion`, `AriseAiAudit`, and `AriseAiUsage` collections if they do not already exist.

## Pelican startup

Use Node.js 20 or newer and set the startup command to `npm start`. Install dependencies with `npm install` (or `npm ci` if a lockfile is present). Do not use a custom `node index.js` startup command because it bypasses the AI listener bootstrap.

## Required Pelican environment variables

Existing bot settings (continue to use the current values):

- `DISCORD_TOKEN`
- `CLIENT_ID`
- `GUILD_ID`
- `MONGODB_URI`

Inception Labs:

- `INCEPTION_API_KEY` — secret; never put the value in source control or share logs.
- `INCEPTION_API_URL` — `https://api.inceptionlabs.ai/v1/chat/completions`.
- `INCEPTION_MODEL` — `mercury-3`.

The API uses `Authorization: Bearer <key>`, JSON chat-completion messages, `max_completion_tokens`, and the assistant response at `choices[0].message.content`. The settings above match the official Inception quick-start/model documentation. Model access still depends on the Inception account; run the diagnostic to verify your key/account can reach it.

Optional settings include `AI_UNKNOWN_CHANNEL_ID` (defaults to `1571927134224781572`), `AI_ASSISTANT_ROLE_IDS` (comma-separated authorized assistant role IDs), `ADMIN_ROLE_ID`, `AI_TIMEOUT_MS`, `AI_MAX_OUTPUT_TOKENS`, `AI_USER_RATE_PER_MINUTE`, `AI_GLOBAL_RATE_PER_MINUTE`, `AI_DAILY_USER_LIMIT`, `INCEPTION_INPUT_USD_PER_1M`, and `INCEPTION_OUTPUT_USD_PER_1M`.

## Discord settings and permissions

Enable **Message Content Intent** in Discord Developer Portal → Bot. The bot needs View Channel, Read Message History, and Send Messages in channels where it should answer. In the unanswered-question channel it also needs Send Messages and Embed Links. Review buttons require the bot to send interactive components. Ensure the bot's channel/role overwrites allow these actions.

The bot listens for explicit mentions only, ignores bot-authored messages, and accepts Arabic or English. It searches approved knowledge entries before asking Inception. If the answer is not supported by approved sources or the request fails, it reports the question in the review channel. Existing review controls remain: Approve, Reject, Pending. Only admins/assistant roles can review; approved staff answers are stored in the knowledge collection.

## Safe API diagnostic

Set `INCEPTION_API_KEY` in the Pelican environment, then run `npm run ai:diagnostic` from the server console. It checks key presence without printing it, performs one small completion request, checks HTTP success and assistant text, and logs status/errors without response bodies or credentials. This sends a real API request and may incur account usage. Without the key it exits with an explicit missing-variable message and makes no request.

## Startup checks

Expected logs include AI module initialization, provider/model configuration, message listener registration, and approved knowledge count. A missing Inception key is warned about but does not prevent the existing donation bot from starting. Discord's Message Content Intent must also be enabled in the Developer Portal; the code requests the gateway intents but cannot enable privileged intents in the portal.

## Deploy / verify

1. Pull the repair branch or merge it into the deployment branch.
2. In Pelican, select Node.js 20+, set startup to `npm start`, and install dependencies.
3. Set the four existing bot variables and the three Inception variables above. Add assistant roles/channel IDs only when overriding defaults.
4. Confirm MongoDB connectivity and allow the host's network access in Atlas. No database reset or collection deletion is needed.
5. Run `npm test`, then `npm run ai:diagnostic` from the Pelican console.
6. Start the server and verify AI startup logs. In Discord, mention the bot with a test question. For an unsupported question, confirm a report appears in channel `1571927134224781572`; test Approve/Reject/Pending with an authorized reviewer.
7. Verify donation forms, approval, rules, existing commands, and the live leaderboard separately in the guild. These live Discord/MongoDB checks require the deployment credentials and cannot be performed from this source change alone.

# Roblox Guild Donations Bot | بوت تبرعات نقابة Roblox

A bilingual Arabic/English Discord bot for submitting, reviewing, and tracking Roblox guild donations. Discord interactions are handled by `discord.js` v14, while MongoDB Atlas stores rules, donation logs, approved scores, and live message IDs. No local database or runtime data files are needed.

بوت Discord ثنائي اللغة (العربية والإنجليزية) لإرسال تبرعات نقابة Roblox ومراجعتها وتتبعها. يستخدم `discord.js` الإصدار 14، وتُحفظ الشروط وسجلات التبرعات والنقاط ومعرّفات الرسائل في MongoDB Atlas. لا يحتاج إلى قاعدة بيانات أو ملفات بيانات محلية.

## Features | المميزات

- Rank-specific daily and weekly donation thresholds, managed with `/rules-manage` or `/إدارة-الشروط`.
- Donation forms for daily/weekly donations, followed by staff approval or rejection.
- Supports amounts such as `1.5M`, `2B`, `1QA`, `4QI`, `3SX`, `2SP`, `1OC`, `1NO`, `1DC`, `1FP`, and `1FQ` (also K, M, B, T).
- `/rank` and `/ترتيبي` show position, approved totals, current daily/weekly totals, rank, and progress toward the next threshold.
- `/reset-board` and `/تصفير-اللوحة` clear confirmed board scores without deleting donation audit logs. Donations approved after the reset count toward the new board.
- Live rules and leaderboard messages are created once and edited in place. Their IDs are persisted in MongoDB.
- Daily and weekly windows use UTC calendar days and Monday-starting UTC weeks.

## Requirements | المتطلبات

- Node.js 18.17 or newer.
- A Discord application and bot, invited to your server with the `bot` and `applications.commands` scopes. Grant permissions to view/send messages, embed links, and use application commands in the configured channels.
- A MongoDB Atlas cluster and database user with read/write access. Allow the hosting provider's outbound IP in Atlas Network Access (or configure Atlas networking appropriately for your host).

## Configuration | الإعداد

Set these environment variables in your hosting panel. Do not commit a `.env` file or share your bot token/database password.

| Variable | Required | Default / purpose |
| --- | --- | --- |
| `DISCORD_TOKEN` | Yes | Discord bot token; keep it secret. |
| `CLIENT_ID` | Yes | Discord application ID. |
| `GUILD_ID` | Yes | Server ID; slash commands are registered to this guild. |
| `MONGODB_URI` | Yes | MongoDB Atlas connection string. |
| `ADMIN_ROLE_ID` | No | Admin role ID; defaults to `1571633869591945287`. Server Administrators are also allowed. |
| `DONATION_CHANNEL_ID` | No | Rules and donation-button channel; defaults to `1571559056311721984`. |
| `STAFF_CHANNEL_ID` | No | Pending donation review channel; defaults to `1571927265804161054`. |
| `LEADERBOARD_CHANNEL_ID` | No | Live leaderboard channel; defaults to `1572879463702855741`. |

### MongoDB Atlas connection string | رابط MongoDB Atlas

In Atlas, create a database user, allow network access for your hosting provider, then choose **Connect → Drivers** and copy the Node.js connection string. It should look like:

```text
mongodb+srv://<database-user>:<password>@<cluster-host>/<database-name>?retryWrites=true&w=majority
```

Replace the placeholders with your credentials. URL-encode special characters in the username or password (for example, `@` becomes `%40`). Set the completed URI as `MONGODB_URI` in the host's environment/secret settings. The bot creates its collections and indexes automatically.

في Atlas أنشئ مستخدم قاعدة بيانات، واسمح باتصال مزود الاستضافة، ثم اختر **Connect → Drivers** وانسخ رابط Node.js. استبدل `<database-user>` و`<password>` و`<cluster-host>` و`<database-name>` بالقيم الخاصة بك. شفّر الأحرف الخاصة في اسم المستخدم أو كلمة المرور بصيغة URL (مثلًا `@` تصبح `%40`) ثم خزّن الرابط في المتغير `MONGODB_URI` داخل إعدادات الاستضافة. ينشئ البوت المجموعات والفهارس تلقائيًا.

## Run locally | التشغيل محليًا

```bash
npm install
npm start
```

For local development, create a `.env` file with the variables above. `.env` is ignored by Git. On startup, the bot connects to MongoDB, registers the guild slash commands, and creates or updates the live rules and leaderboard messages.

للتطوير المحلي، أنشئ ملف `.env` وأضف إليه المتغيرات أعلاه. يتجاهل Git هذا الملف. عند التشغيل، يتصل البوت بـ MongoDB ويسجل أوامر الخادم وينشئ رسائل الشروط ولوحة المتصدرين أو يحدّثها.

## Deploy on Bot-Hosting.net | النشر على Bot-Hosting.net

1. Upload/connect this repository and select a Node.js runtime (Node 18.17+).
2. Set the start command to `npm start` (or `node index.js`). The repository's `package.json` also defines `npm start`.
3. Add all required environment variables in the service's environment/variables panel. Add the channel and admin role IDs if you want to override the defaults.
4. Use the Atlas URI for `MONGODB_URI`; ensure Atlas permits connections from the host. Do not upload `.env`, `node_modules`, or local database files.
5. Start the service and check logs for “Connected to MongoDB”, “Guild slash commands registered”, and “Live rules and leaderboard messages are ready.” Confirm the bot can access all three configured channels.

1. ارفع المستودع أو اربطه بالخدمة واختر إصدار Node.js 18.17 أو أحدث.
2. اجعل أمر التشغيل `npm start` أو `node index.js`.
3. أضف المتغيرات المطلوبة في صفحة متغيرات البيئة في الخدمة، وأضف معرّفات القنوات ورتبة الإدارة إذا أردت تغيير القيم الافتراضية.
4. استخدم رابط Atlas في `MONGODB_URI` وتأكد من سماح Atlas باتصالات مزود الاستضافة. لا ترفع `.env` أو `node_modules` أو ملفات قواعد بيانات محلية.
5. شغّل الخدمة وتحقق من السجلات ومن قدرة البوت على الوصول إلى القنوات الثلاث.

## Commands and workflow | الأوامر وطريقة العمل

- **`/rules-manage` / `/إدارة-الشروط`** — Admin only. Enter a rank and daily/weekly thresholds. Submitting the form adds a rank or edits the existing rank with that name, then refreshes the rules and leaderboard messages. Enter thresholds as numbers or suffixes such as `500K` and `1M`.
- **Daily/weekly buttons** — Members submit their Roblox username, guild rank, and amount. The rank must already have a rule. The request is recorded as pending and sent to staff with a clear meets/below-threshold indicator.
- **Approve/Reject** — Admins only. Approval adds the donation to the confirmed score; rejection leaves it in the audit log but excludes it from scores. Review actions are idempotent.
- **`/rank [player]` / `/ترتيبي [player]`** — Public. Omit `player` to look up your Discord account, or provide an exact Roblox username, Discord ID, or mention. The displayed leaderboard position includes players outside the top 10.
- **`/reset-board` / `/تصفير-اللوحة`** — Admin only. Resets scores as of the command time while retaining donation history.

The rules are stored without an application-defined rank-count limit. Discord imposes embed size limits, so the live rules embed displays at most 25 ranks; all rules remain available for donation validation. For very large rank catalogs, consider adding a paginated rules display.

تُحفظ الرتب دون حد برمجي لعددها. يفرض Discord قيودًا على حجم الـ Embed، لذلك تعرض رسالة الشروط 25 رتبة كحد أقصى، بينما تبقى جميع الشروط محفوظة وتُستخدم للتحقق من التبرعات. عند وجود عدد كبير جدًا من الرتب، يمكن إضافة عرض متعدد الصفحات.

## Notes | ملاحظات

- Scores are based only on approved donation records. The leaderboard is sorted by approved lifetime total; rank qualification requires meeting both the daily and weekly thresholds for the current UTC periods.
- Daily and weekly values recalculate from approval timestamps. A newly submitted pending donation never affects scores.
- Suffixes are converted to JavaScript numeric values; extremely large values are approximate due to floating-point precision.
- Keep the bot online for interactions and scheduled changes are not required. The live messages are refreshed at startup and after relevant actions.

- تعتمد النقاط على التبرعات الموافق عليها فقط، وتُرتب اللوحة حسب الإجمالي المعتمد. يتطلب التأهل للرتبة تحقيق شرطي اليوم والأسبوع وفق فترات UTC الحالية.
- تُحسب القيم اليومية والأسبوعية من وقت الموافقة، ولا تؤثر الطلبات المعلقة في النقاط.
- تُحوّل اللاحقات إلى أرقام JavaScript؛ وقد تكون القيم الكبيرة جدًا تقريبية بسبب دقة الأعداد العشرية.

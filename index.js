require('dotenv').config();

const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Client,
  EmbedBuilder,
  Events,
  GatewayIntentBits,
  ModalBuilder,
  REST,
  Routes,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const mongoose = require('mongoose');

function envValue(upper, lower, fallback = '') {
  return process.env[upper] ?? process.env[lower] ?? fallback;
}

const ENV = {
  token: envValue('DISCORD_TOKEN', 'token'),
  clientId: envValue('CLIENT_ID', 'clientId'),
  guildId: envValue('GUILD_ID', 'guildId'),
  mongoUri: envValue('MONGODB_URI', 'mongoUri'),
  adminRoleId: envValue('ADMIN_ROLE_ID', 'adminRoleId', '1571633869591945287'),
  donationChannelId: envValue('DONATION_CHANNEL_ID', 'donationChannelId', '1571559056311721984'),
  staffChannelId: envValue('STAFF_CHANNEL_ID', 'staffChannelId', '1571927265804161054'),
  leaderboardChannelId: envValue('LEADERBOARD_CHANNEL_ID', 'leaderboardChannelId', '1572879463702855741'),
};

const requiredEnv = ['token', 'clientId', 'guildId', 'mongoUri'];
const missingEnv = requiredEnv.filter((key) => !ENV[key]);
if (missingEnv.length) {
  console.error(`Missing required environment variables: ${missingEnv.join(', ')}`);
  process.exit(1);
}

mongoose.set('strictQuery', true);

const ruleSchema = new mongoose.Schema({
  rank: { type: String, required: true, trim: true },
  rankKey: { type: String, required: true, unique: true, index: true },
  daily: { type: Number, required: true, min: 0 },
  weekly: { type: Number, required: true, min: 0 },
}, { timestamps: true });

const donationSchema = new mongoose.Schema({
  username: { type: String, required: true, trim: true },
  usernameKey: { type: String, required: true, index: true },
  rank: { type: String, required: true, trim: true },
  rankKey: { type: String, required: true },
  amount: { type: Number, required: true, min: 0 },
  amountInput: { type: String, required: true },
  type: { type: String, enum: ['daily', 'weekly'], required: true },
  userId: { type: String, required: true, index: true },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', index: true },
  meetsRule: { type: Boolean, default: false },
  ruleThreshold: { type: Number, default: 0 },
  staffMessageId: { type: String, default: null },
  staffChannelId: { type: String, default: null },
  reviewedBy: { type: String, default: null },
  approvedAt: { type: Date, default: null },
}, { timestamps: true });

const memberScoreSchema = new mongoose.Schema({
  usernameKey: { type: String, required: true, unique: true, index: true },
  playerName: { type: String, required: true },
  discordUserId: { type: String, required: true },
  total: { type: Number, default: 0 },
  daily: { type: Number, default: 0 },
  weekly: { type: Number, default: 0 },
  rank: { type: String, default: 'Unranked' },
  updatedAt: { type: Date, default: Date.now },
});

const configSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  value: { type: mongoose.Schema.Types.Mixed, default: null },
}, { timestamps: true });

const Rule = mongoose.model('Rule', ruleSchema);
const Donation = mongoose.model('Donation', donationSchema);
const MemberScore = mongoose.model('MemberScore', memberScoreSchema);
const Config = mongoose.model('Config', configSchema);

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
const CONFIG_KEYS = {
  rulesMessage: 'rulesMessageId',
  leaderboardMessage: 'leaderboardMessageId',
  leaderboardResetAt: 'leaderboardResetAt',
};

const commandDefinitions = [
  new SlashCommandBuilder().setName('rules-manage').setDescription('Add or edit a guild rank and its donation thresholds'),
  new SlashCommandBuilder().setName('إدارة-الشروط').setDescription('إضافة أو تعديل رتبة وحدود التبرع'),
  new SlashCommandBuilder().setName('rules-list').setDescription('List all configured donation rules'),
  new SlashCommandBuilder().setName('الشروط').setDescription('عرض جميع شروط التبرع'),
  new SlashCommandBuilder().setName('delete-rule').setDescription('Delete a donation rule (admins only)')
    .addStringOption((option) => option.setName('rank').setDescription('Rank name to delete').setRequired(true)),
  new SlashCommandBuilder().setName('حذف-شرط').setDescription('حذف شروط رتبة (للمسؤولين فقط)')
    .addStringOption((option) => option.setName('rank').setDescription('اسم الرتبة المراد حذفها').setRequired(true)),
  new SlashCommandBuilder().setName('rank').setDescription('View a player’s leaderboard position and rank progress')
    .addStringOption((option) => option.setName('player').setDescription('Roblox username (defaults to you)').setRequired(false)),
  new SlashCommandBuilder().setName('ترتيبي').setDescription('عرض ترتيب لاعب وتقدمه في الرتب')
    .addStringOption((option) => option.setName('player').setDescription('اسم لاعب Roblox (اتركه فارغًا لعرض ترتيبك)').setRequired(false)),
  new SlashCommandBuilder().setName('reset-board').setDescription('Reset confirmed leaderboard scores'),
  new SlashCommandBuilder().setName('تصفير-اللوحة').setDescription('تصفير نقاط لوحة المتصدرين المؤكدة'),
].map((command) => command.toJSON());

function normalize(value) {
  return String(value || '').trim().toLocaleLowerCase('en-US');
}

const SUFFIXES = new Map([
  ['K', 1e3], ['M', 1e6], ['B', 1e9], ['T', 1e12], ['QA', 1e15],
  ['QI', 1e18], ['SX', 1e21], ['SP', 1e24], ['OC', 1e27], ['NO', 1e30],
  ['DC', 1e33], ['FP', 1e36], ['FQ', 1e39],
]);
const SUFFIX_ENTRIES = [...SUFFIXES.entries()].sort((a, b) => b[1] - a[1]);

function parseAmount(input) {
  const value = String(input ?? '').trim().replace(/,/g, '').replace(/\s+/g, '').toUpperCase();
  const match = value.match(/^(\d+(?:\.\d+)?)(K|M|B|T|QA|QI|SX|SP|OC|NO|DC|FP|FQ)?$/);
  if (!match) return null;
  const amount = Number(match[1]) * (SUFFIXES.get(match[2] || '') || 1);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

function formatAmount(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return '0';
  const absolute = Math.abs(amount);
  const suffix = SUFFIX_ENTRIES.find(([, multiplier]) => absolute >= multiplier);
  if (!suffix) return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(amount);
  const [label, multiplier] = suffix;
  const compact = amount / multiplier;
  const formatted = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(compact);
  return `${formatted}${label}`;
}

function startOfUtcDay(date = new Date()) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function startOfUtcWeek(date = new Date()) {
  const start = startOfUtcDay(date);
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  return start;
}

function isAdmin(interaction) {
  const member = interaction.member;
  const hasRole = member?.roles?.cache?.has(ENV.adminRoleId) || member?.roles?.includes?.(ENV.adminRoleId);
  return Boolean(hasRole || member?.permissions?.has?.('Administrator'));
}

async function getChannel(channelId) {
  const channel = await client.channels.fetch(channelId).catch(() => null);
  return channel?.isTextBased() ? channel : null;
}

async function getConfig(key) {
  const record = await Config.findOne({ key }).lean();
  return record?.value ?? null;
}

async function setConfig(key, value) {
  await Config.updateOne({ key }, { $set: { value } }, { upsert: true });
}

// Rank order is explicit and deterministic: highest daily threshold first,
// then highest weekly threshold, then case-insensitive name for ties.
function compareRankPriority(a, b) {
  return (b.daily - a.daily) || (b.weekly - a.weekly) || a.rank.localeCompare(b.rank, 'en');
}

async function getRules() {
  return Rule.find({}).lean().then((rules) => rules.sort(compareRankPriority));
}

function rulesEmbed(rules) {
  const embed = new EmbedBuilder().setColor(0x2ecc71)
    .setTitle('شروط التبرع | Donation Requirements')
    .setDescription('اختر نوع التبرع من الأزرار أدناه. | Choose a donation type using the buttons below.\n\nأدخل اسم Roblox والرتبة والمبلغ. | Enter your Roblox username, guild rank, and amount.');
  const lines = rules.slice(0, 25).map((rule) =>
    `**${rule.rank}** — يومي: ${formatAmount(rule.daily)} | Daily: ${formatAmount(rule.daily)} · أسبوعي: ${formatAmount(rule.weekly)} | Weekly: ${formatAmount(rule.weekly)}`);
  if (lines.length) embed.addFields({ name: 'الرتب والحدود | Ranks & thresholds', value: lines.join('\n').slice(0, 1024) });
  else embed.addFields({ name: 'لا توجد شروط بعد | No rules yet', value: 'يمكن للمسؤول إضافة الرتب باستخدام /rules-manage أو /إدارة-الشروط.' });
  if (rules.length > 25) embed.setFooter({ text: `Showing first 25 of ${rules.length} ranks. Use /rules-list to view all.` });
  return embed;
}

function rulesButtons() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('donation:daily').setLabel('تبرع يومي | Daily Donation').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('donation:weekly').setLabel('تبرع أسبوعي | Weekly Donation').setStyle(ButtonStyle.Success),
  );
}

async function updateLiveMessage(configKey, channelId, payload) {
  const channel = await getChannel(channelId);
  if (!channel) throw new Error(`Could not access text channel ${channelId}`);
  const messageId = await getConfig(configKey);
  if (messageId) {
    const existing = await channel.messages.fetch(messageId).catch(() => null);
    if (existing) {
      await existing.edit(payload);
      return existing;
    }
  }
  const created = await channel.send(payload);
  await setConfig(configKey, created.id);
  return created;
}

async function refreshRulesMessage() {
  const rules = await getRules();
  return updateLiveMessage(CONFIG_KEYS.rulesMessage, ENV.donationChannelId, { embeds: [rulesEmbed(rules)], components: [rulesButtons()] });
}

function resolveRank(rules, daily, weekly) {
  return [...rules].sort(compareRankPriority)
    .find((rule) => daily >= rule.daily && weekly >= rule.weekly)?.rank || 'Unranked';
}

async function refreshScores() {
  const resetAt = await getConfig(CONFIG_KEYS.leaderboardResetAt);
  const approvedAt = { $ne: null };
  if (resetAt) approvedAt.$gt = new Date(resetAt);
  const today = startOfUtcDay();
  const week = startOfUtcWeek();
  const rows = await Donation.aggregate([
    { $match: { status: 'approved', approvedAt } },
    { $sort: { approvedAt: 1, _id: 1 } },
    { $group: {
      _id: '$usernameKey',
      playerName: { $last: '$username' },
      discordUserId: { $last: '$userId' },
      total: { $sum: '$amount' },
      daily: { $sum: { $cond: [{ $gte: ['$approvedAt', today] }, '$amount', 0] } },
      weekly: { $sum: { $cond: [{ $gte: ['$approvedAt', week] }, '$amount', 0] } },
    } },
    { $sort: { total: -1, _id: 1 } },
  ]);
  const rules = await getRules();
  const keys = rows.map((row) => row._id);
  const operations = rows.map((row) => ({
    updateOne: {
      filter: { usernameKey: row._id },
      update: { $set: {
        usernameKey: row._id,
        playerName: row.playerName,
        discordUserId: row.discordUserId,
        total: row.total,
        daily: row.daily,
        weekly: row.weekly,
        rank: resolveRank(rules, row.daily, row.weekly),
        updatedAt: new Date(),
      } },
      upsert: true,
    },
  }));
  if (operations.length) await MemberScore.bulkWrite(operations, { ordered: false });
  await MemberScore.deleteMany(keys.length ? { usernameKey: { $nin: keys } } : {});
  return MemberScore.find({}).sort({ total: -1, playerName: 1 }).lean();
}

function leaderboardEmbed(scores) {
  const description = scores.length
    ? scores.slice(0, 10).map((score, index) =>
      `**${index + 1}. ${score.playerName}** — ${formatAmount(score.total)}\nرتبة: ${score.rank} · يومي: ${formatAmount(score.daily)} · أسبوعي: ${formatAmount(score.weekly)} | Rank · Daily · Weekly`).join('\n\n')
    : 'لا توجد تبرعات مؤكدة حتى الآن. | No approved donations yet.';
  return new EmbedBuilder().setColor(0xf1c40f).setTitle('لوحة المتبرعين | Guild Donations Leaderboard')
    .setDescription(description.slice(0, 4000))
    .setFooter({ text: `Approved players: ${scores.length} · Updated ${new Date().toISOString().replace('T', ' ').slice(0, 16)} UTC` });
}

async function refreshLeaderboard() {
  const scores = await refreshScores();
  await updateLiveMessage(CONFIG_KEYS.leaderboardMessage, ENV.leaderboardChannelId, { embeds: [leaderboardEmbed(scores)] });
  return scores;
}

function nextRankProgress(score, rules) {
  const ordered = [...rules].sort(compareRankPriority);
  const currentIndex = ordered.findIndex((rule) => rule.rank === score.rank);
  const next = currentIndex < 0 ? ordered.find((rule) => rule.daily > score.daily || rule.weekly > score.weekly)
    : ordered.slice(currentIndex + 1).find((rule) => rule.daily > score.daily || rule.weekly > score.weekly);
  if (!next) return 'أنت في أعلى رتبة متاحة حاليًا. | You are at the highest available rank.';
  const dailyGap = Math.max(0, next.daily - score.daily);
  const weeklyGap = Math.max(0, next.weekly - score.weekly);
  return `الرتبة التالية: **${next.rank}** — المتبقي يوميًا: ${formatAmount(dailyGap)}، أسبوعيًا: ${formatAmount(weeklyGap)}.\nNext: **${next.rank}** — daily gap: ${formatAmount(dailyGap)}, weekly gap: ${formatAmount(weeklyGap)}.`;
}

function rankEmbed(score, position, rules, requestedName) {
  if (!score) return new EmbedBuilder().setColor(0x95a5a6).setTitle('الترتيب | Player Rank')
    .setDescription(`لم يتم العثور على **${requestedName}** في لوحة المتصدرين.\n**${requestedName}** has no approved leaderboard score yet.`);
  return new EmbedBuilder().setColor(0x3498db).setTitle(`ترتيب ${score.playerName} | ${score.playerName}'s Rank`)
    .addFields(
      { name: 'المركز | Position', value: `#${position}`, inline: true },
      { name: 'الرتبة | Guild Rank', value: score.rank, inline: true },
      { name: 'الإجمالي | Total', value: formatAmount(score.total), inline: true },
      { name: 'اليومي | Daily', value: formatAmount(score.daily), inline: true },
      { name: 'الأسبوعي | Weekly', value: formatAmount(score.weekly), inline: true },
      { name: 'التقدم | Progress to next rank', value: nextRankProgress(score, rules) },
    );
}

function donationModal(type) {
  const modal = new ModalBuilder().setCustomId(`donation-submit:${type}`)
    .setTitle(type === 'daily' ? 'تبرع يومي | Daily Donation' : 'تبرع أسبوعي | Weekly Donation');
  modal.addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('username').setLabel('In-Game Username | اسم Roblox').setStyle(TextInputStyle.Short).setMaxLength(40).setRequired(true)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('rank').setLabel('Guild Rank | رتبة النقابة').setStyle(TextInputStyle.Short).setMaxLength(50).setRequired(true)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('amount').setLabel('Donation Amount (e.g. 1.5M) | مبلغ التبرع').setStyle(TextInputStyle.Short).setMaxLength(40).setRequired(true)),
  );
  return modal;
}

function staffDonationEmbed(donation) {
  return new EmbedBuilder().setColor(donation.meetsRule ? 0x2ecc71 : 0xe67e22)
    .setTitle('تبرع بانتظار المراجعة | Donation Pending Review')
    .addFields(
      { name: 'اللاعب | Player', value: donation.username, inline: true },
      { name: 'رتبة النقابة | Guild rank', value: donation.rank, inline: true },
      { name: 'المتبرع | Submitted by', value: `<@${donation.userId}>`, inline: true },
      { name: 'النوع | Type', value: donation.type === 'daily' ? 'يومي | Daily' : 'أسبوعي | Weekly', inline: true },
      { name: 'المبلغ | Amount', value: `${formatAmount(donation.amount)} (${donation.amountInput})`, inline: true },
      { name: 'الشرط | Requirement', value: `${donation.meetsRule ? '✅ يحقق الشرط | Meets rule' : '⚠️ أقل من الشرط | Below rule'}\nRequired: ${formatAmount(donation.ruleThreshold)}`, inline: true },
      { name: 'الحالة | Status', value: '⏳ Pending | قيد الانتظار', inline: true },
    ).setFooter({ text: `Donation ID: ${donation._id}` });
}

function staffButtons(donationId, disabled = false) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`staff:approve:${donationId}`).setLabel('تأكيد وإضافة للوحة | Approve').setStyle(ButtonStyle.Success).setDisabled(disabled),
    new ButtonBuilder().setCustomId(`staff:reject:${donationId}`).setLabel('رفض | Reject').setStyle(ButtonStyle.Danger).setDisabled(disabled),
  );
}

async function openRulesModal(interaction) {
  if (!isAdmin(interaction)) return interaction.reply({ content: 'هذا الأمر للمسؤولين فقط. | Admins only.', ephemeral: true });
  const modal = new ModalBuilder().setCustomId('rules:manage').setTitle('إدارة شروط الرتب | Manage Rank Rules');
  modal.addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('rank').setLabel('Rank name | اسم الرتبة').setStyle(TextInputStyle.Short).setMaxLength(50).setRequired(true)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('daily').setLabel('Daily threshold | شرط التبرع اليومي').setPlaceholder('Example: 1M').setStyle(TextInputStyle.Short).setMaxLength(40).setRequired(true)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('weekly').setLabel('Weekly threshold | شرط التبرع الأسبوعي').setPlaceholder('Example: 10M').setStyle(TextInputStyle.Short).setMaxLength(40).setRequired(true)),
  );
  await interaction.showModal(modal);
}

async function listRules(interaction) {
  await interaction.deferReply({ ephemeral: true });
  const rules = await getRules();
  if (!rules.length) return interaction.editReply('لا توجد شروط مسجلة. | No rules are configured.');
  const lines = rules.map((rule, index) => `${index + 1}. **${rule.rank}** — Daily: ${formatAmount(rule.daily)} · Weekly: ${formatAmount(rule.weekly)}`);
  const chunks = [];
  let chunk = '';
  for (const line of lines) {
    if ((chunk + line + '\n').length > 1800) { chunks.push(chunk); chunk = ''; }
    chunk += `${line}\n`;
  }
  if (chunk) chunks.push(chunk);
  await interaction.editReply({ content: `**الشروط المسجلة | Configured rules (${rules.length})**\n${chunks[0]}` });
  for (const part of chunks.slice(1)) await interaction.followUp({ content: part, ephemeral: true });
}

async function deleteRule(interaction) {
  if (!isAdmin(interaction)) return interaction.reply({ content: 'هذا الأمر للمسؤولين فقط. | Admins only.', ephemeral: true });
  await interaction.deferReply({ ephemeral: true });
  const rank = interaction.options.getString('rank').trim();
  const deleted = await Rule.findOneAndDelete({ rankKey: normalize(rank) });
  if (!deleted) return interaction.editReply(`لم يتم العثور على شرط للرتبة **${rank}**. | No rule found for **${rank}**.`);
  await refreshRulesMessage();
  await refreshLeaderboard();
  await interaction.editReply(`تم حذف شروط **${deleted.rank}** وتحديث الرسائل. | Deleted **${deleted.rank}** and refreshed live messages.`);
}

async function handleRankCommand(interaction) {
  await interaction.deferReply();
  const scores = await refreshScores();
  const requested = interaction.options.getString('player')?.trim();
  const cleanId = requested?.match(/^<@!?([0-9]+)>$/)?.[1];
  let score;
  if (!requested) score = scores.find((entry) => entry.discordUserId === interaction.user.id);
  else if (cleanId || /^\d{17,20}$/.test(requested)) score = scores.find((entry) => entry.discordUserId === (cleanId || requested));
  else score = scores.find((entry) => entry.usernameKey === normalize(requested));
  const position = score ? scores.findIndex((entry) => String(entry._id) === String(score._id)) + 1 : 0;
  await interaction.editReply({ embeds: [rankEmbed(score, position, await getRules(), requested || interaction.user.username)] });
}

async function resetLeaderboard(interaction) {
  if (!isAdmin(interaction)) return interaction.reply({ content: 'هذا الأمر للمسؤولين فقط. | Admins only.', ephemeral: true });
  await interaction.deferReply({ ephemeral: true });
  await setConfig(CONFIG_KEYS.leaderboardResetAt, new Date().toISOString());
  await MemberScore.deleteMany({});
  await refreshLeaderboard();
  await interaction.editReply('تم تصفير لوحة المتصدرين. | The confirmed leaderboard scores have been reset.');
}

async function notifyDonor(donation, action, reviewerId) {
  const user = await client.users.fetch(donation.userId).catch(() => null);
  if (!user) return;
  const content = action === 'approve'
    ? `تمت الموافقة على تبرعك وإضافته إلى لوحة المتصدرين. | Your donation of ${formatAmount(donation.amount)} was approved and added to the leaderboard.`
    : `تم رفض تبرعك. | Your donation of ${formatAmount(donation.amount)} was rejected.`;
  await user.send({ content: `${content}\nReviewed by: <@${reviewerId}>` }).catch(() => {});
}

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`Logged in as ${readyClient.user.tag}`);
  try {
    const rest = new REST({ version: '10' }).setToken(ENV.token);
    await rest.put(Routes.applicationGuildCommands(ENV.clientId, ENV.guildId), { body: commandDefinitions });
    console.log('Guild slash commands registered.');
    await refreshRulesMessage();
    await refreshLeaderboard();
    console.log('Live rules and leaderboard messages are ready.');
  } catch (error) {
    console.error('Startup setup failed:', error);
  }

  const refreshTimer = setInterval(() => {
    refreshLeaderboard().catch((error) => console.error('Periodic leaderboard refresh failed:', error));
  }, 45 * 60 * 1000);
  refreshTimer.unref?.();
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isChatInputCommand()) {
      if (['rules-manage', 'إدارة-الشروط'].includes(interaction.commandName)) return openRulesModal(interaction);
      if (['rules-list', 'الشروط'].includes(interaction.commandName)) return listRules(interaction);
      if (['delete-rule', 'حذف-شرط'].includes(interaction.commandName)) return deleteRule(interaction);
      if (['rank', 'ترتيبي'].includes(interaction.commandName)) return handleRankCommand(interaction);
      if (['reset-board', 'تصفير-اللوحة'].includes(interaction.commandName)) return resetLeaderboard(interaction);
    }

    if (interaction.isButton()) {
      if (interaction.customId.startsWith('donation:')) {
        const type = interaction.customId.split(':')[1];
        if (['daily', 'weekly'].includes(type)) return interaction.showModal(donationModal(type));
      }
      if (interaction.customId.startsWith('staff:')) {
        if (!isAdmin(interaction)) return interaction.reply({ content: 'هذا الإجراء للمسؤولين فقط. | Admins only.', ephemeral: true });
        const [, action, donationId] = interaction.customId.split(':');
        if (!mongoose.isValidObjectId(donationId) || !['approve', 'reject'].includes(action)) {
          return interaction.reply({ content: 'تعذر العثور على طلب التبرع. | Invalid donation request.', ephemeral: true });
        }
        await interaction.deferReply({ ephemeral: true });
        const update = { status: action === 'approve' ? 'approved' : 'rejected', reviewedBy: interaction.user.id };
        if (action === 'approve') update.approvedAt = new Date();
        const donation = await Donation.findOneAndUpdate({ _id: donationId, status: 'pending' }, { $set: update }, { new: true });
        if (!donation) return interaction.editReply('تمت مراجعة هذا الطلب مسبقًا. | This request has already been reviewed.');

        const oldEmbed = interaction.message.embeds[0];
        const statusText = action === 'approve'
          ? `✅ تمت الموافقة بواسطة <@${interaction.user.id}> | Approved`
          : `❌ تم الرفض بواسطة <@${interaction.user.id}> | Rejected`;
        const updatedEmbed = oldEmbed ? EmbedBuilder.from(oldEmbed).setColor(action === 'approve' ? 0x2ecc71 : 0xe74c3c)
          .spliceFields(6, 1, { name: 'الحالة | Status', value: statusText, inline: true }) : null;
        await interaction.message.edit({ embeds: updatedEmbed ? [updatedEmbed] : [], components: [staffButtons(donationId, true)] })
          .catch((error) => console.error('Could not update staff message:', error));
        if (action === 'approve') await refreshLeaderboard();
        await notifyDonor(donation, action, interaction.user.id);
        await interaction.editReply(action === 'approve'
          ? 'تمت الموافقة وإضافة التبرع إلى اللوحة. | Approved and added to the leaderboard.'
          : 'تم رفض التبرع. | Donation rejected.');
      }
    }

    if (interaction.isModalSubmit() && interaction.customId === 'rules:manage') {
      if (!isAdmin(interaction)) return interaction.reply({ content: 'هذا الأمر للمسؤولين فقط. | Admins only.', ephemeral: true });
      await interaction.deferReply({ ephemeral: true });
      const rank = interaction.fields.getTextInputValue('rank').trim();
      const daily = parseAmount(interaction.fields.getTextInputValue('daily'));
      const weekly = parseAmount(interaction.fields.getTextInputValue('weekly'));
      if (!rank || daily === null || weekly === null) return interaction.editReply('أدخل اسم رتبة وحدودًا رقمية صحيحة (مثل 1M). | Enter a rank name and valid amounts (e.g. 1M).');
      await Rule.updateOne({ rankKey: normalize(rank) }, { $set: { rank, rankKey: normalize(rank), daily, weekly } }, { upsert: true });
      await refreshRulesMessage();
      await refreshLeaderboard();
      return interaction.editReply(`تم حفظ شروط رتبة **${rank}** وتحديث الرسائل. | Saved **${rank}** and refreshed the live messages.`);
    }

    if (interaction.isModalSubmit() && interaction.customId.startsWith('donation-submit:')) {
      const type = interaction.customId.split(':')[1];
      if (!['daily', 'weekly'].includes(type)) return;
      await interaction.deferReply({ ephemeral: true });
      const username = interaction.fields.getTextInputValue('username').trim();
      const rank = interaction.fields.getTextInputValue('rank').trim();
      const amountInput = interaction.fields.getTextInputValue('amount').trim();
      const amount = parseAmount(amountInput);
      if (!username || !rank || amount === null || amount <= 0) return interaction.editReply('بيانات غير صالحة. استخدم مبلغًا مثل 1.5M. | Invalid details. Use an amount such as 1.5M.');
      const rankRule = await Rule.findOne({ rankKey: normalize(rank) }).lean();
      if (!rankRule) return interaction.editReply(`لا توجد شروط مسجلة لرتبة **${rank}**. | No donation rule exists for rank **${rank}**.`);
      const ruleThreshold = type === 'daily' ? rankRule.daily : rankRule.weekly;
      const donation = await Donation.create({
        username, usernameKey: normalize(username), rank: rankRule.rank, rankKey: rankRule.rankKey,
        amount, amountInput, type, userId: interaction.user.id,
        meetsRule: amount >= ruleThreshold, ruleThreshold,
      });
      const staffChannel = await getChannel(ENV.staffChannelId);
      if (!staffChannel) {
        await Donation.updateOne({ _id: donation._id }, { $set: { status: 'rejected' } });
        return interaction.editReply('تعذر إرسال الطلب إلى قناة الطاقم؛ لم يتم تسجيله للمراجعة. | Could not reach the staff channel; the request was not queued.');
      }
      const staffMessage = await staffChannel.send({ embeds: [staffDonationEmbed(donation)], components: [staffButtons(donation._id)] });
      await Donation.updateOne({ _id: donation._id }, { $set: { staffMessageId: staffMessage.id, staffChannelId: staffChannel.id } });
      return interaction.editReply('تم إرسال تبرعك إلى الطاقم للمراجعة. | Your donation has been sent to staff for review.');
    }
  } catch (error) {
    console.error('Interaction handler failed:', error);
    const message = 'حدث خطأ أثناء تنفيذ الطلب. حاول مرة أخرى لاحقًا. | Something went wrong. Please try again later.';
    if (interaction.deferred || interaction.replied) await interaction.followUp({ content: message, ephemeral: true }).catch(() => {});
    else if (interaction.isRepliable()) await interaction.reply({ content: message, ephemeral: true }).catch(() => {});
  }
});

process.on('unhandledRejection', (reason) => console.error('Unhandled promise rejection:', reason));
process.on('uncaughtException', (error) => {
  console.error('Uncaught exception:', error);
  process.exit(1);
});

async function start() {
  await mongoose.connect(ENV.mongoUri, { serverSelectionTimeoutMS: 15000, maxPoolSize: 5 });
  console.log('Connected to MongoDB.');
  await client.login(ENV.token);
}

start().catch((error) => {
  console.error('Bot startup failed:', error);
  process.exit(1);
});

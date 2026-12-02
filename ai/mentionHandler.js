const config = require('./config');
const { searchKnowledge } = require('./knowledgeSearch');
const { answerQuestion } = require('./answerEngine');
const { reportUnknown, handleReviewReply } = require('./reviewHandler');
const { isMentionedBy, isAriseRelated } = require('./messageUtils');
const { providerConfigured } = require('./cisomaProvider');
const { Usage } = require('./models');

const conversations = new Map();
const requestTimes = new Map();
const seenMessageIds = new Map();
const MINUTE = 60_000;

function trimContext(content, botId) {
  return String(content || '').replace(new RegExp(`<@!?${botId}>`, 'g'), '').trim().slice(0, 1500);
}

function rateAllowed(userId) {
  const now = Date.now();
  const userRecent = (requestTimes.get(userId) || []).filter((time) => now - time < MINUTE);
  let globalCount = 0;
  for (const [id, times] of requestTimes) {
    const recent = times.filter((time) => now - time < MINUTE);
    if (recent.length) requestTimes.set(id, recent); else requestTimes.delete(id);
    globalCount += recent.length;
  }
  if (userRecent.length >= config.perUserPerMinute || globalCount >= config.globalPerMinute) return false;
  userRecent.push(now);
  requestTimes.set(userId, userRecent);
  return true;
}

async function underDailyLimit(userId) {
  const since = new Date();
  since.setUTCHours(0, 0, 0, 0);
  const count = await Usage.countDocuments({ userId, createdAt: { $gte: since } });
  return count < config.dailyUserLimit;
}

async function handleMessage(message, client) {
  if (!message || message.author?.bot) return;

  // The review channel is for staff workflow only; never run the assistant there.
  if (message.channelId === config.unknownChannelId) {
    await handleReviewReply(message);
    return;
  }
  if (!isMentionedBy(message, client.user?.id)) return;

  const now = Date.now();
  for (const [id, timestamp] of seenMessageIds) if (now - timestamp > 60 * 60 * 1000) seenMessageIds.delete(id);
  if (seenMessageIds.has(message.id)) return;
  seenMessageIds.set(message.id, now);
  if (seenMessageIds.size > 10_000) seenMessageIds.delete(seenMessageIds.keys().next().value);

  const question = trimContext(message.content, client.user.id);
  if (!question || !isAriseRelated(question)) return;
  if (!providerConfigured()) return; // startup logs the AI-disabled state; legacy bot keeps running.

  if (!rateAllowed(message.author.id) || !(await underDailyLimit(message.author.id))) {
    await message.reply({ content: 'وصلت حد الاستخدام المؤقت للمساعد. جرّب بعد قليل. | AI usage limit reached; please try again later.', allowedMentions: { repliedUser: false } }).catch(() => {});
    return;
  }

  const history = conversations.get(message.author.id) || [];
  const context = history.slice(-4).map((turn) => `${turn.role}: ${turn.content}`).join('\n').slice(0, 2500);
  try {
    const results = await searchKnowledge(question);
    const outcome = await answerQuestion(question, results, message.author.id, context);
    if (!outcome.known) {
      await reportUnknown(message, question, outcome.results, outcome.reason || 'No reliable approved source supports the answer.', context);
      return;
    }
    const citations = outcome.citations.map((item) => `[${item.number}] ${item.url}`).join('\n');
    const response = `${outcome.answer}\n\nالمصادر | Sources:\n${citations}`;
    await message.reply({ content: response.slice(0, 1950), allowedMentions: { repliedUser: false } });
    history.push({ role: 'user', content: question }, { role: 'assistant', content: outcome.answer.slice(0, 1000) });
    conversations.set(message.author.id, history.slice(-8));
  } catch (error) {
    console.error('[AI] Answer attempt failed:', error.message);
    await reportUnknown(message, question, [], 'The configured AI provider failed or returned an unusable answer.', context);
  }
}

async function handleInteraction(interaction) {
  if (!interaction.isButton?.() || !interaction.customId?.startsWith('ai-review:')) return false;
  const { handleReviewButton } = require('./reviewHandler');
  return handleReviewButton(interaction);
}

module.exports = { handleMessage, handleInteraction, isAriseRelated };

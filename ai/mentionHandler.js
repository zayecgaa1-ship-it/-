const config = require('./config');
const { searchKnowledge, normalizeQuestion } = require('./knowledgeSearch');
const { answerQuestion } = require('./answerEngine');
const { reportUnknown, handleReviewReply, handleReviewButton } = require('./reviewHandler');
const { UnknownQuestion } = require('./models');

const conversations = new Map();
const requestTimes = new Map();
const seenMessageIds = new Set();

function trimContext(content, botId) {
  return String(content || '').replace(new RegExp(`<@!?${botId}>`, 'g'), '').trim().slice(0, 1500);
}

function isAriseRelated(text) {
  return /arise\s*crossover|arise|shadow|dungeon|hunter|guild|roblox|sung|jin.?woo|raid|boss|weapon|rank|build|code|نقابة|ارايز|أرايز|ظل|ظلال|زنزانة|دنجن|دنجون|بوس|زعيم|سلاح|رتبة|كود|روبلوكس|جولد|صياد/i.test(text);
}

function rateAllowed(userId) {
  const now = Date.now();
  const minute = 60_000;
  const userRecent = requestTimes.get(userId) || [];
  const freshUser = userRecent.filter((time) => now - time < minute);
  const allRecent = [...requestTimes.values()].flat().filter((time) => now - time < minute);
  if (freshUser.length >= config.perUserPerMinute || allRecent.length >= config.globalPerMinute) return false;
  freshUser.push(now);
  requestTimes.set(userId, freshUser);
  for (const [key, values] of requestTimes) {
    const filtered = values.filter((time) => now - time < minute);
    if (filtered.length) requestTimes.set(key, filtered); else requestTimes.delete(key);
  }
  return true;
}

async function underDailyLimit(userId) {
  const since = new Date();
  since.setUTCHours(0, 0, 0, 0);
  const count = await require('./models').Usage.countDocuments({ userId, createdAt: { $gte: since } });
  return count < config.dailyUserLimit;
}

async function handleMessage(message, client) {
  if (!message || message.author?.bot) return;
  if (await handleReviewReply(message)) return;
  if (message.channelId === config.unknownChannelId && message.reference?.messageId) return;

  const mention = client.user && message.mentions?.users?.has(client.user.id);
  if (!mention) return;
  if (seenMessageIds.has(message.id)) return;
  seenMessageIds.add(message.id);
  if (seenMessageIds.size > 5000) seenMessageIds.clear();

  const question = trimContext(message.content, client.user.id);
  if (!question || !isAriseRelated(question)) return;
  if (!rateAllowed(message.author.id) || !(await underDailyLimit(message.author.id))) {
    await message.reply({ content: 'وصلت حد الاستخدام المؤقت للمساعد. جرّب بعد قليل. | AI usage limit reached; please try again later.', allowedMentions: { repliedUser: false } }).catch(() => {});
    return;
  }

  const history = conversations.get(message.author.id) || [];
  const context = history.slice(-4).map((turn) => `${turn.role}: ${turn.content}`).join('\n');
  try {
    const results = await searchKnowledge(question);
    const outcome = await answerQuestion(question, results, message.author.id);
    if (!outcome.known) {
      await reportUnknown(message, question, outcome.results, outcome.reason || 'No reliable approved source supports the answer.', context);
      return;
    }
    const citations = outcome.results.map((item, index) => `[${index + 1}] ${item.url}`).join('\n');
    await message.reply({ content: `${outcome.answer}\n\nالمصادر | Sources:\n${citations}`.slice(0, 1950), allowedMentions: { repliedUser: false } });
    history.push({ role: 'user', content: question }, { role: 'assistant', content: outcome.answer.slice(0, 1000) });
    conversations.set(message.author.id, history.slice(-8));
  } catch (error) {
    console.error('[AI] Answer attempt failed:', error.message);
    await reportUnknown(message, question, [], `AI provider/configuration failure: ${error.message}`, context);
  }
}

async function handleInteraction(interaction) {
  if (interaction.isButton()) return handleReviewButton(interaction);
  return false;
}

module.exports = { handleMessage, handleInteraction, isAriseRelated, normalizeQuestion };

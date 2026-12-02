const { searchKnowledge } = require('./knowledgeSearch');
const { answerQuestion } = require('./answerEngine');
const { reportUnknown, handleReviewReply, handleReviewButton } = require('./reviewHandler');
const config = require('./config');

const WINDOW_MS = 60_000;
const userRequests = new Map();
const globalRequests = [];

function isBotMention(message, botId) {
  if (!message || !botId || message.author?.bot) return false;
  return Boolean(message.mentions?.users?.has?.(botId) || new RegExp(`<@!?${String(botId).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}>`).test(message.content || ''));
}

function extractQuestion(content, botId) {
  const escapedId = String(botId || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return String(content || '').replace(new RegExp(`<@!?${escapedId}>`, 'g'), '').trim();
}

function limited(userId, now = Date.now()) {
  while (globalRequests.length && globalRequests[0] <= now - WINDOW_MS) globalRequests.shift();
  const userTimes = (userRequests.get(userId) || []).filter((time) => time > now - WINDOW_MS);
  userRequests.set(userId, userTimes);
  if (userTimes.length >= config.perUserPerMinute || globalRequests.length >= config.globalPerMinute) return true;
  userTimes.push(now);
  globalRequests.push(now);
  return false;
}

async function handleMessage(message, client) {
  if (!message || message.author?.bot || !client?.user || !isBotMention(message, client.user.id)) return;

  // Review submissions are replies to a staff report, not assistant prompts.
  if (await handleReviewReply(message)) return;

  const question = extractQuestion(message.content, client.user.id);
  if (!question) {
    await message.reply('اكتب سؤالك بعد منشن المساعد. | Please include your question after mentioning me.');
    return;
  }
  if (limited(message.author.id)) {
    await reportUnknown(message, question, [], 'AI rate limit exceeded; retry after one minute.');
    return;
  }

  try {
    const results = await searchKnowledge(question);
    const answer = await answerQuestion(question, results, message.author.id);
    if (!answer.known) {
      await reportUnknown(message, question, results, answer.reason || 'The approved knowledge base could not verify an answer.');
      return;
    }
    await message.reply(answer.answer.slice(0, 1900));
  } catch (error) {
    console.error('[AI] Mention request failed:', error.message);
    await reportUnknown(message, question, [], `AI request failed: ${error.message}`).catch(async (reportError) => {
      console.error('[AI] Could not record unanswered question:', reportError.message);
      await message.reply('عذراً، ما قدرت أتحقق من إجابة سؤالك حالياً. تم إرسال سؤالك للإدارة والمساعدين لمراجعته.').catch(() => {});
    });
  }
}

async function handleInteraction(interaction) {
  if (!interaction?.isButton?.() || !interaction.customId?.startsWith('ai-review:')) return false;
  return handleReviewButton(interaction);
}

module.exports = { handleMessage, handleInteraction, isBotMention, extractQuestion };

const test = require('node:test');
const assert = require('node:assert/strict');
const { isBotMention, extractQuestion } = require('../ai/mentionHandler');
const { questionButtons } = require('../ai/reviewHandler');

test('AI handler matches an explicit mention of the bot', () => {
  assert.equal(isBotMention({ author: { bot: false }, content: '<@123456789012345678> hello', mentions: { users: { has: () => false } } }, '123456789012345678'), true);
  assert.equal(isBotMention({ author: { bot: false }, content: 'hello', mentions: { users: { has: () => false } } }, '123456789012345678'), false);
});

test('AI handler ignores bot-authored messages even when they mention the bot', () => {
  assert.equal(isBotMention({ author: { bot: true }, content: '<@123456789012345678>', mentions: { users: { has: () => true } } }, '123456789012345678'), false);
});

test('AI handler removes the bot mention and preserves Arabic or English question text', () => {
  assert.equal(extractQuestion('<@123456789012345678> كيف أطور الشخصية؟', '123456789012345678'), 'كيف أطور الشخصية؟');
  assert.equal(extractQuestion('<@!123456789012345678> How do I join the guild?', '123456789012345678'), 'How do I join the guild?');
});

test('unanswered response is the exact required Arabic fallback', () => {
  const { FALLBACK_REPLY } = require('../ai/reviewHandler');
  assert.equal(FALLBACK_REPLY, 'عذراً، ما قدرت أتحقق من إجابة سؤالك حالياً. تم إرسال سؤالك للإدارة والمساعدين لمراجعته.');
});

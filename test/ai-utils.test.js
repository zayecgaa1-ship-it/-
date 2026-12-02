const test = require('node:test');
const assert = require('node:assert/strict');
const { isMentionedBy, isAriseRelated, normalizeQuestion, hash } = require('../ai/messageUtils');

test('AI triggers only for direct mentions and ignores bots', () => {
  const makeMessage = (bot, mentioned) => ({
    author: { bot },
    mentions: { users: { has: (id) => id === 'bot-id' && mentioned } },
  });
  assert.equal(isMentionedBy(makeMessage(false, true), 'bot-id'), true);
  assert.equal(isMentionedBy(makeMessage(false, false), 'bot-id'), false);
  assert.equal(isMentionedBy(makeMessage(true, true), 'bot-id'), false);
});

test('Arise topic matching recognizes English and Arabic gaming terms', () => {
  assert.equal(isAriseRelated('How can I upgrade my shadow?'), true);
  assert.equal(isAriseRelated('كيف أطور الظل في ارايز؟'), true);
  assert.equal(isAriseRelated('What is the weather today?'), false);
});

test('Question normalization is stable for duplicate detection', () => {
  assert.equal(normalizeQuestion('<@123> Shadow!  Build?'), 'shadow build');
  assert.equal(hash(normalizeQuestion('Shadow build')), hash(normalizeQuestion('shadow build!')));
});

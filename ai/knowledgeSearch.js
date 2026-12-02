const crypto = require('node:crypto');
const { Knowledge, UnknownQuestion, Audit, Usage } = require('./models');

function normalizeQuestion(value) {
  return String(value || '').toLocaleLowerCase('en-US').replace(/<@!?\d+>/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}
function terms(value) { return new Set(normalizeQuestion(value).split(' ').filter((word) => word.length > 2)); }
function hash(value) { return crypto.createHash('sha256').update(value).digest('hex'); }

async function searchKnowledge(question, limit = 5) {
  const docs = await Knowledge.find({ status: 'approved' }).sort({ verifiedAt: -1 }).limit(300).lean();
  const queryTerms = terms(question);
  return docs.map((doc) => {
    const haystack = terms(`${doc.question} ${doc.answer} ${doc.content}`);
    let score = 0;
    for (const word of queryTerms) if (haystack.has(word)) score += 1;
    return { doc, score };
  }).filter((item) => item.score > 0).sort((a, b) => b.score - a.score || new Date(b.doc.verifiedAt) - new Date(a.doc.verifiedAt))
    .slice(0, limit).map(({ doc, score }) => ({
      title: doc.question || doc.content.slice(0, 100), text: (doc.answer || doc.content).slice(0, 2500),
      url: doc.sourceUrl, sourceType: doc.sourceType, verifiedAt: doc.verifiedAt, score,
    }));
}
module.exports = { normalizeQuestion, hash, searchKnowledge };

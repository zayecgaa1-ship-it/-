const { complete, recordUsage } = require('./inceptionProvider');

const SYSTEM_PROMPT = `You are a concise bilingual assistant specializing only in Roblox Arise Crossover and guild assistance. Answer in the language used by the user (Arabic or English). You must rely exclusively on the approved knowledge references supplied in the user message. Never invent game facts, mechanics, codes, prices, drop rates, or guild rules. If the references do not verify an answer, reply with exactly UNKNOWN. For a verifiable answer, cite one or more provided references using their bracket numbers, for example [1].`;

async function answerQuestion(question, results, userId, context = '') {
  if (!results.length) return { known: false, reason: 'No approved knowledge entry matched the question.', results: [], citations: [] };
  const refs = results.map((item, index) => {
    const verified = item.verifiedAt ? new Date(item.verifiedAt).toISOString() : 'unknown';
    return `[${index + 1}] (${item.sourceType || 'approved knowledge'}; verified ${verified}) ${item.url || ''}\n${String(item.text || '').slice(0, 1800)}`;
  }).join('\n\n');
  const result = await complete([
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: `Question: ${question}\nConversation context: ${context || '(none)'}\nApproved data:\n${refs}\nAnswer concisely. Cite each factual claim using only the supplied reference numbers. If the references cannot verify the answer, reply exactly UNKNOWN.` },
  ]);
  await recordUsage(userId, result.provider, result.model, result.usage).catch((error) => console.error('[AI] Could not record usage:', error.message));
  const answer = result.answer.trim();
  const citedNumbers = [...answer.matchAll(/\[(\d+)\]/g)].map((match) => Number(match[1]));
  const valid = citedNumbers.length > 0 && citedNumbers.every((number) => number >= 1 && number <= results.length);
  const known = answer.toUpperCase() !== 'UNKNOWN' && valid;
  const citations = [...new Set(citedNumbers)].filter((number) => number >= 1 && number <= results.length)
    .map((number) => ({ number, url: results[number - 1].url }));
  return { known, answer, results, citations, reason: known ? '' : 'Model returned UNKNOWN, unsupported text, or invalid citations.' };
}

module.exports = { answerQuestion };

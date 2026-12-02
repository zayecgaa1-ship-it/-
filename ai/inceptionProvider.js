const config = require('./config');

const REQUIRED_ENV = ['INCEPTION_API_KEY'];
const API_URL = 'https://api.inceptionlabs.ai/v1/chat/completions';

function providerConfigured() {
  return Boolean(config.apiKey && config.apiUrl === API_URL && config.model === 'mercury-3');
}

async function requestWithProvider(messages, { timeoutMs = config.timeoutMs } = {}) {
  if (!config.apiKey) throw new Error('Missing required environment variable: INCEPTION_API_KEY.');
  if (config.apiUrl !== API_URL) throw new Error('INCEPTION_API_URL must be https://api.inceptionlabs.ai/v1/chat/completions.');
  if (config.model !== 'mercury-3') throw new Error('INCEPTION_MODEL must be mercury-3.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(config.apiUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ model: config.model, messages, temperature: 0.2, max_completion_tokens: config.maxOutputTokens }),
      signal: controller.signal,
    });
    if (!response.ok) {
      const retryAfter = response.status === 429 ? response.headers.get('retry-after') : null;
      const suffix = retryAfter ? ` Retry after ${retryAfter} seconds.` : '';
      throw Object.assign(new Error(`Inception Labs returned HTTP ${response.status}.${suffix}`), { status: response.status });
    }
    let data;
    try { data = await response.json(); } catch { throw new Error('Inception Labs returned invalid JSON.'); }
    const answer = data?.choices?.[0]?.message?.content;
    if (typeof answer !== 'string' || !answer.trim()) throw new Error('Inception Labs response did not contain assistant text.');
    return {
      answer: answer.trim(),
      model: data.model || config.model,
      usage: {
        promptTokens: Number(data.usage?.prompt_tokens) || 0,
        completionTokens: Number(data.usage?.completion_tokens) || 0,
        totalTokens: Number(data.usage?.total_tokens) || 0,
      },
    };
  } catch (error) {
    if (error.name === 'AbortError') throw new Error(`Inception Labs request timed out after ${timeoutMs}ms.`);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function complete(messages) {
  const result = await requestWithProvider(messages);
  return { ...result, provider: 'inception' };
}

async function testConnection() {
  const result = await requestWithProvider([{ role: 'user', content: 'Reply with the single word OK.' }]);
  return { status: 'ok', model: result.model, hasAssistantText: Boolean(result.answer.trim()) };
}

async function recordUsage(userId, provider, model, usage) {
  const { Usage } = require('./models');
  const estimatedUsd = config.inputUsdPerMillion || config.outputUsdPerMillion
    ? (usage.promptTokens * config.inputUsdPerMillion + usage.completionTokens * config.outputUsdPerMillion) / 1_000_000
    : null;
  await Usage.create({ userId, provider, model, promptTokens: usage.promptTokens, completionTokens: usage.completionTokens, totalTokens: usage.totalTokens, estimatedUsd });
}

module.exports = { REQUIRED_ENV, API_URL, complete, providerConfigured, recordUsage, requestWithProvider, testConnection };

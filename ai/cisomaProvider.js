const config = require('./config');

function providerConfigured() { return Boolean(config.apiKey && config.apiUrl && config.model); }

async function requestWithProvider({ apiKey, apiUrl, model }, messages) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model, messages, temperature: 0.2, max_tokens: config.maxOutputTokens }),
      signal: controller.signal,
    });
    if (response.status === 429 || (response.status >= 500 && response.status <= 599)) {
      if (response.status === 429) {
        const retryAfter = response.headers.get('retry-after');
        const error = new Error(`Provider rate limited the request${retryAfter ? ` (retry after ${retryAfter}s)` : ''}.`);
        error.status = 429; throw error;
      }
    }
    if (!response.ok) throw Object.assign(new Error(`AI provider returned HTTP ${response.status}.`), { status: response.status });
    let data;
    try { data = await response.json(); } catch { throw new Error('AI provider returned invalid JSON.'); }
    const answer = data?.choices?.[0]?.message?.content;
    if (typeof answer !== 'string' || !answer.trim()) throw new Error('AI provider returned no text answer.');
    return { answer: answer.trim(), model: data.model || model, usage: {
      promptTokens: Number(data.usage?.prompt_tokens) || 0,
      completionTokens: Number(data.usage?.completion_tokens) || 0,
      totalTokens: Number(data.usage?.total_tokens) || 0,
    } };
  } finally { clearTimeout(timer); }
}

async function complete(messages) {
  if (!providerConfigured()) throw new Error('Cisoma is not configured.');
  try {
    return { ...(await requestWithProvider({ apiKey: config.apiKey, apiUrl: config.apiUrl, model: config.model }, messages)), provider: 'cisoma' };
  } catch (primaryError) {
    if (!config.fallbackApiUrl || !config.fallbackApiKey || !config.fallbackModel) throw primaryError;
    try {
      return { ...(await requestWithProvider({ apiKey: config.fallbackApiKey, apiUrl: config.fallbackApiUrl, model: config.fallbackModel }, messages)), provider: 'fallback' };
    } catch (fallbackError) {
      throw new Error(`Primary and fallback AI providers failed (${primaryError.status || 'error'} / ${fallbackError.status || 'error'}).`);
    }
  }
}

async function recordUsage(userId, provider, model, usage) {
  const { Usage } = require('./models');
  let estimatedUsd = null;
  if (config.inputUsdPerMillion || config.outputUsdPerMillion) {
    estimatedUsd = (usage.promptTokens * config.inputUsdPerMillion + usage.completionTokens * config.outputUsdPerMillion) / 1_000_000;
  }
  await Usage.create({ userId, provider, model, promptTokens: usage.promptTokens, completionTokens: usage.completionTokens, totalTokens: usage.totalTokens, estimatedUsd });
}

module.exports = { complete, providerConfigured, recordUsage };

const config = require('./config');
const { Usage } = require('./models');

function providerConfigured() {
  return Boolean(config.apiKey && config.apiUrl && config.model);
}

function retryDelayMs(response, attempt) {
  const header = Number(response.headers.get('retry-after'));
  const delay = Number.isFinite(header) && header > 0 ? header * 1000 : 500 * (2 ** attempt);
  return Math.min(delay, 3000);
}

async function requestWithProvider({ apiKey, apiUrl, model }, messages) {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.timeoutMs);
    let response;
    try {
      response = await fetch(apiUrl, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ model, messages, temperature: 0.2, max_tokens: config.maxOutputTokens }),
        signal: controller.signal,
      });
    } catch (error) {
      clearTimeout(timer);
      if (attempt === 0 && error.name !== 'AbortError') { await new Promise((resolve) => setTimeout(resolve, 300)); continue; }
      throw new Error(error.name === 'AbortError' ? 'AI provider request timed out.' : 'AI provider network request failed.');
    }
    clearTimeout(timer);
    if ((response.status === 429 || response.status >= 500) && attempt === 0) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs(response, attempt)));
      continue;
    }
    if (!response.ok) {
      const error = new Error(`AI provider returned HTTP ${response.status}.`);
      error.status = response.status;
      throw error;
    }
    let data;
    try { data = await response.json(); } catch { throw new Error('AI provider returned invalid JSON.'); }
    const answer = data?.choices?.[0]?.message?.content;
    if (typeof answer !== 'string' || !answer.trim()) throw new Error('AI provider returned no text answer.');
    return {
      answer: answer.trim(),
      model: data.model || model,
      usage: {
        promptTokens: Number(data.usage?.prompt_tokens) || 0,
        completionTokens: Number(data.usage?.completion_tokens) || 0,
        totalTokens: Number(data.usage?.total_tokens) || 0,
      },
    };
  }
  throw lastError || new Error('AI provider retry limit reached.');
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

function estimateCost(usage) {
  if (!config.inputUsdPerMillion && !config.outputUsdPerMillion) return null;
  return (usage.promptTokens * config.inputUsdPerMillion + usage.completionTokens * config.outputUsdPerMillion) / 1_000_000;
}

async function recordUsage(userId, provider, model, usage) {
  await Usage.create({
    userId, provider, model,
    promptTokens: usage.promptTokens,
    completionTokens: usage.completionTokens,
    totalTokens: usage.totalTokens,
    estimatedUsd: estimateCost(usage),
  });
}

module.exports = { complete, providerConfigured, estimateCost, recordUsage };

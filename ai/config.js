const parseIds = (value) => String(value || '').split(',').map((part) => part.trim()).filter(Boolean);

module.exports = Object.freeze({
  apiKey: process.env.INCEPTION_API_KEY || '',
  apiUrl: process.env.INCEPTION_API_URL || 'https://api.inceptionlabs.ai/v1/chat/completions',
  model: process.env.INCEPTION_MODEL || 'mercury-3',
  unknownChannelId: process.env.AI_UNKNOWN_CHANNEL_ID || '1571927134224781572',
  assistantRoleIds: parseIds(process.env.AI_ASSISTANT_ROLE_IDS),
  adminRoleId: process.env.ADMIN_ROLE_ID || '1571633869591945287',
  timeoutMs: Math.max(5000, Number(process.env.AI_TIMEOUT_MS) || 20000),
  maxOutputTokens: Math.min(8192, Math.max(100, Number(process.env.AI_MAX_OUTPUT_TOKENS) || 500)),
  perUserPerMinute: Math.max(1, Number(process.env.AI_USER_RATE_PER_MINUTE) || 5),
  globalPerMinute: Math.max(1, Number(process.env.AI_GLOBAL_RATE_PER_MINUTE) || 20),
  dailyUserLimit: Math.max(1, Number(process.env.AI_DAILY_USER_LIMIT) || 30),
  inputUsdPerMillion: Number(process.env.INCEPTION_INPUT_USD_PER_1M) || 0,
  outputUsdPerMillion: Number(process.env.INCEPTION_OUTPUT_USD_PER_1M) || 0,
});

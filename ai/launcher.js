require('dotenv').config();

const discord = require('discord.js');
const { GatewayIntentBits, Events } = discord;
const OriginalClient = discord.Client;
const aiConfig = require('./config');
const { providerConfigured } = require('./inceptionProvider');
const { Knowledge } = require('./models');
const { handleMessage, handleInteraction } = require('./mentionHandler');

console.log('[AI] AI module initialized.');
console.log(`[AI] AI provider configured: ${providerConfigured() ? 'yes' : 'no'}`);
console.log(`[AI] AI model configured: ${aiConfig.model}`);
if (!aiConfig.apiKey) console.warn('[AI] Missing environment variable: INCEPTION_API_KEY. The bot will stay online; AI answers will be routed to review.');

class AiEnabledClient extends OriginalClient {
  constructor(options = {}) {
    const intents = [...new Set([...(options.intents || []), GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent])];
    super({ ...options, intents });
    this.on(Events.MessageCreate, (message) => handleMessage(message, this).catch((error) => console.error('[AI] Message listener failed:', error.message)));
    this.on(Events.InteractionCreate, (interaction) => handleInteraction(interaction).catch((error) => console.error('[AI] Review listener failed:', error.message)));
    console.log('[AI] AI message listener registered.');
    this.once(Events.ClientReady, async () => {
      try {
        const approvedCount = await Knowledge.countDocuments({ status: 'approved' });
        console.log(`[AI] AI knowledge base loaded (${approvedCount} approved entries).`);
      } catch (error) {
        console.error('[AI] Could not load knowledge base:', error.message);
      }
      if (!providerConfigured()) console.warn('[AI] AI assistant cannot call Inception Labs until INCEPTION_API_KEY is configured.');
    });
  }
}

Object.defineProperty(discord, 'Client', { configurable: true, enumerable: true, writable: true, value: AiEnabledClient });
require('../index.js');

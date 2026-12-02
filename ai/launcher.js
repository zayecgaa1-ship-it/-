// Isolated AI bootstrap: the legacy entry point and its donation/leaderboard
// handlers remain intact. This launcher adds only the intents and listeners the
// optional AI feature needs.
require('dotenv').config();

const discord = require('discord.js');
const { GatewayIntentBits, Events } = discord;
const OriginalClient = discord.Client;
const { handleMessage, handleInteraction } = require('./mentionHandler');
const { scheduleSourceUpdates } = require('../knowledge/updater');
const aiConfig = require('./config');

let warnedDisabled = false;

class AiEnabledClient extends OriginalClient {
  constructor(options = {}) {
    const intents = [...new Set([
      ...(options.intents || []),
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
    ])];
    super({ ...options, intents });

    this.on(Events.MessageCreate, (message) => {
      handleMessage(message, this).catch((error) => console.error('[AI] Message handler failed:', error.message));
    });
    this.on(Events.InteractionCreate, (interaction) => {
      handleInteraction(interaction).catch((error) => console.error('[AI] Review interaction failed:', error.message));
    });
    this.once(Events.ClientReady, () => {
      if (!aiConfig.apiKey || !aiConfig.apiUrl || !aiConfig.model) {
        if (!warnedDisabled) console.warn('[AI] Assistant disabled: configure CISOMA_API_KEY, CISOMA_API_URL, and CISOMA_MODEL. Donation/leaderboard bot remains active.');
        warnedDisabled = true;
      } else {
        console.log('[AI] Mention assistant enabled.');
      }
      scheduleSourceUpdates(this);
    });
  }
}

// index.js can continue importing Client from discord.js unchanged. Do not patch
// any other exports or existing event behavior.
Object.defineProperty(discord, 'Client', { configurable: true, enumerable: true, writable: true, value: AiEnabledClient });
require('../index.js');

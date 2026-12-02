// The AI integration is deliberately injected into the existing Discord client.
// This keeps the donation bot's original entry point and event handlers intact.
require('dotenv').config();

const discord = require('discord.js');
const { GatewayIntentBits, Events } = discord;
const originalClient = discord.Client;
const { handleMessage } = require('./mentionHandler');

class AiEnabledClient extends originalClient {
  constructor(options = {}) {
    const intents = options.intents || [];
    const intentValues = intents.map((intent) => typeof intent === 'number' ? intent : intent.bitfield);
    if (!intentValues.some((value) => (BigInt(value) & BigInt(GatewayIntentBits.MessageContent)) === BigInt(GatewayIntentBits.MessageContent))) {
      intents.push(GatewayIntentBits.MessageContent);
    }
    super({ ...options, intents });
    this.on(Events.MessageCreate, (message) => {
      handleMessage(message, this).catch((error) => console.error('[AI] Message handler failed:', error.message));
    });
  }
}

// index.js destructures Client from discord.js. Replace only this constructor;
// all other discord.js exports and the existing index.js code remain untouched.
Object.defineProperty(discord, 'Client', { configurable: true, enumerable: true, writable: true, value: AiEnabledClient });
require('../index.js');

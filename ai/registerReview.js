const { MessageFlags } = require('discord.js');
const { handleInteraction } = require('../ai/mentionHandler');

module.exports = async function registerAiReviewInteractions(client) {
  client.on('interactionCreate', async (interaction) => {
    try {
      await handleInteraction(interaction);
    } catch (error) {
      console.error('[AI] Review interaction failed:', error.message);
      if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
        await interaction.reply({ content: 'Could not complete the review action. Try again later.', flags: MessageFlags.Ephemeral }).catch(() => {});
      }
    }
  });
};

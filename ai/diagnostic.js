#!/usr/bin/env node
require('dotenv').config();
const { testConnection } = require('./inceptionProvider');

async function main() {
  if (!process.env.INCEPTION_API_KEY) {
    console.error('AI diagnostic failed: INCEPTION_API_KEY is missing. Set it in the Pelican environment and rerun.');
    process.exitCode = 1;
    return;
  }
  console.log('INCEPTION_API_KEY is present (value hidden).');
  try {
    const result = await testConnection();
    console.log(`Inception Labs HTTP check passed; model=${result.model}; valid assistant text=${result.hasAssistantText}.`);
  } catch (error) {
    console.error(`Inception Labs diagnostic failed: ${error.message}`);
    process.exitCode = 1;
  }
}
main();

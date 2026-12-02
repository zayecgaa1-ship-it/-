const crypto = require('node:crypto');

function normalizeQuestion(value) {
  return String(value || '').toLocaleLowerCase('en-US')
    .replace(/<@!?\d+>/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hash(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function isMentionedBy(message, botId) {
  return Boolean(message && !message.author?.bot && botId && message.mentions?.users?.has(botId));
}

function isAriseRelated(text) {
  return /arise\s*crossover|arise|shadow|dungeon|hunter|guild|roblox|sung|jin.?woo|raid|boss|weapon|rank|build|code|update|progress|equipment|item|resource|نقابة|ارايز|أرايز|ظل|ظلال|زنزانة|دنجن|دنجون|بوس|زعيم|سلاح|رتبة|كود|روبلوكس|جولد|صياد|تطوير|تحديث|معدات|موارد|دروب/i.test(text);
}

module.exports = { normalizeQuestion, hash, isMentionedBy, isAriseRelated };

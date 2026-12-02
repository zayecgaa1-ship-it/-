const crypto = require('node:crypto');
const config = require('../ai/config');
const { Knowledge } = require('../ai/models');
const { SOURCES } = require('./sources');
const { candidateButtons } = require('../ai/reviewHandler');

const MAX_PAGE_BYTES = 1_000_000;
const userAgent = 'AriseCrossoverDiscordBot/1.0 (polite public-page research; no auth or protection bypass)';

function htmlToText(html) {
  return String(html).replace(/<(script|style|noscript)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?\s*>|<\/(p|li|h[1-6]|div|article|section)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim().slice(0, 8000);
}

async function robotsAllows(url) {
  const parsed = new URL(url);
  try {
    const response = await fetch(`${parsed.origin}/robots.txt`, { headers: { 'user-agent': userAgent }, signal: AbortSignal.timeout(8000) });
    if (!response.ok) return true;
    const text = await response.text();
    let applies = false;
    for (const line of text.split(/\r?\n/)) {
      const [rawKey, ...rest] = line.split(':');
      const key = rawKey?.trim().toLowerCase();
      const value = rest.join(':').trim();
      if (key === 'user-agent') applies = value === '*' || userAgent.toLowerCase().includes(value.toLowerCase());
      if (applies && key === 'disallow' && value && parsed.pathname.startsWith(value)) return false;
    }
  } catch { return false; }
  return true;
}

async function crawlSource(source) {
  const url = new URL(source.url);
  if (!['https:'].includes(url.protocol) || !(await robotsAllows(url.href))) return null;
  const response = await fetch(url.href, { headers: { 'user-agent': userAgent, accept: 'text/html' }, signal: AbortSignal.timeout(12000) });
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return null;
  const declaredLength = Number(response.headers.get('content-length'));
  if (declaredLength > MAX_PAGE_BYTES) return null;
  const html = await response.text();
  if (Buffer.byteLength(html) > MAX_PAGE_BYTES) return null;
  const text = htmlToText(html);
  if (text.length < 100) return null;
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.replace(/<[^>]+>/g, '').trim() || source.label;
  const pageHash = crypto.createHash('sha256').update(text).digest('hex');
  return { title: title.slice(0, 160), content: text, pageHash, sourceUrl: url.href, sourceType: source.type };
}

async function updateSources(client) {
  for (const source of SOURCES) {
    try {
      const page = await crawlSource(source);
      if (!page) continue;
      const exists = await Knowledge.findOne({ sourceUrl: page.sourceUrl, pageHash: page.pageHash });
      if (exists) continue;
      const priorApproved = await Knowledge.findOne({ sourceUrl: page.sourceUrl, status: 'approved', pageHash: { $ne: page.pageHash } }).lean();
      const item = await Knowledge.create({
        key: crypto.createHash('sha256').update(`${page.sourceUrl}\n${page.pageHash}`).digest('hex'),
        kind: 'source-page', question: page.title, answer: '', content: page.content,
        sourceUrl: page.sourceUrl, sourceType: page.sourceType,
        pageHash: page.pageHash, verifiedAt: new Date(), status: priorApproved ? 'conflict' : 'candidate',
      });
      const channel = await client.channels.fetch(config.unknownChannelId).catch(() => null);
      if (channel?.isTextBased()) {
        await channel.send({ embeds: [{ color: priorApproved ? 0xe74c3c : 0x3498db,
          title: priorApproved ? 'تعارض محتوى المصدر | Source change needs review' : 'محتوى مصدر جديد للمراجعة | New source content for review',
          description: `**${page.title}**\n${page.content.slice(0, 1200)}`,
          fields: [{ name: 'Source', value: page.sourceUrl }, { name: 'Type', value: page.sourceType }, { name: 'Fetched at', value: new Date().toISOString() }],
          footer: { text: `Knowledge candidate: ${item.id}; not usable until approved` },
        }], components: [candidateButtons(item.id)] }).catch((error) => console.error('[AI] Could not post source candidate:', error.message));
      }
    } catch (error) {
      console.warn(`[AI] Source update skipped for ${source.url}: ${error.message}`);
    }
  }
}

function scheduleSourceUpdates(client) {
  const interval = config.sourcesRefreshHours * 60 * 60 * 1000;
  const timer = setInterval(() => updateSources(client).catch((error) => console.error('[AI] Source refresh failed:', error.message)), interval);
  timer.unref?.();
  // Avoid delaying normal startup; the first scan starts after the bot is ready.
  setTimeout(() => updateSources(client).catch((error) => console.error('[AI] Initial source scan failed:', error.message)), 60_000).unref?.();
}

module.exports = { updateSources, scheduleSourceUpdates, crawlSource };

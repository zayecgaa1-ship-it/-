const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require('discord.js');
const { UnknownQuestion, Knowledge, Audit } = require('./models');
const config = require('./config');
const { hash, normalizeQuestion } = require('./knowledgeSearch');

const FALLBACK_REPLY = 'عذراً، ما قدرت أتحقق من إجابة سؤالك حالياً. تم إرسال سؤالك للإدارة والمساعدين لمراجعته.';

function isReviewer(member) {
  const roles = member?.roles?.cache;
  const roleOk = [config.adminRoleId, ...config.assistantRoleIds].some((id) => id && roles?.has(id));
  return Boolean(roleOk || member?.permissions?.has('Administrator'));
}

function questionButtons(id, disabled = false) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`ai-review:approve-answer:${id}`).setLabel('اعتماد الإجابة | Approve answer').setStyle(ButtonStyle.Success).setDisabled(disabled),
    new ButtonBuilder().setCustomId(`ai-review:pending:${id}`).setLabel('قيد المراجعة | Pending').setStyle(ButtonStyle.Secondary).setDisabled(disabled),
    new ButtonBuilder().setCustomId(`ai-review:reject:${id}`).setLabel('رفض | Reject').setStyle(ButtonStyle.Danger).setDisabled(disabled),
  );
}

function candidateButtons(id, disabled = false) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`ai-review:approve-source:${id}`).setLabel('اعتماد المصدر | Approve source').setStyle(ButtonStyle.Success).setDisabled(disabled),
    new ButtonBuilder().setCustomId(`ai-review:pending-source:${id}`).setLabel('Pending').setStyle(ButtonStyle.Secondary).setDisabled(disabled),
    new ButtonBuilder().setCustomId(`ai-review:reject-source:${id}`).setLabel('Reject').setStyle(ButtonStyle.Danger).setDisabled(disabled),
  );
}

async function reportUnknown(message, question, results, reason, context = '') {
  const key = hash(normalizeQuestion(question));
  const prior = await UnknownQuestion.findOne({ questionKey: key, status: { $in: ['open', 'pending'] } });
  if (prior) {
    prior.duplicateCount += 1;
    await prior.save();
    await message.reply({ content: FALLBACK_REPLY, allowedMentions: { repliedUser: false } });
    return prior;
  }

  const record = await UnknownQuestion.create({
    messageId: message.id,
    userId: message.author.id,
    question,
    questionKey: key,
    messageUrl: message.url,
    context: String(context).slice(0, 1200),
    searchResults: results.map(({ title, url, sourceType, verifiedAt }) => ({ title, url, sourceType, verifiedAt })),
    failureReason: reason,
  });
  const channel = await message.client.channels.fetch(config.unknownChannelId).catch((error) => {
    console.error('[AI] Cannot access unanswered-question channel:', error.message);
    return null;
  });
  const attempted = results.length
    ? results.map((item, index) => `${index + 1}. ${item.title || 'Knowledge result'} (${item.sourceType || 'approved'})\n${item.url || ''}`).join('\n').slice(0, 1000)
    : 'No approved results matched.';
  const fields = [
    { name: 'السؤال | Question', value: question.slice(0, 1024) || '(empty)' },
    { name: 'المستخدم | User', value: `<@${message.author.id}> (${message.author.id})`, inline: true },
    { name: 'الرسالة | Original message', value: `[Open message](${message.url})`, inline: true },
    { name: 'وقت الإرسال | Submitted at', value: new Date().toISOString(), inline: true },
    { name: 'محاولات البحث | Search results', value: attempted },
    { name: 'سبب عدم الإجابة | Reason', value: String(reason).slice(0, 1000) || 'No verified answer.' },
  ];
  if (context) fields.push({ name: 'سياق المحادثة | Relevant context', value: String(context).slice(0, 800) });
  const embed = new EmbedBuilder().setColor(0xe67e22)
    .setTitle('سؤال يحتاج مراجعة | Unanswered Arise question')
    .addFields(fields)
    .setFooter({ text: `Question review ID: ${record.id}` });

  if (channel?.isTextBased()) {
    const report = await channel.send({ embeds: [embed], components: [questionButtons(record.id)] }).catch((error) => {
      console.error('[AI] Could not publish unanswered-question report:', error.message);
      return null;
    });
    if (report) {
      record.reportMessageId = report.id;
      await record.save();
    }
  } else {
    console.error(`[AI] Unanswered-question channel ${config.unknownChannelId} is unavailable or not text-based.`);
  }
  await message.reply({ content: FALLBACK_REPLY, allowedMentions: { repliedUser: false } });
  return record;
}

async function handleReviewReply(message) {
  if (!message.reference?.messageId || !isReviewer(message.member)) return false;
  const question = await UnknownQuestion.findOne({
    reportMessageId: message.reference.messageId,
    status: { $in: ['open', 'pending'] },
  });
  if (!question || !message.content.trim()) return false;
  question.answerMessageId = message.id;
  question.status = 'pending';
  question.reviewedBy = message.author.id;
  await question.save();
  await Audit.create({
    actorId: message.author.id,
    action: 'answer-submitted-pending-approval',
    entityType: 'unknown-question',
    entityId: question.id,
    details: { answerMessageId: message.id },
  });
  await message.react('📝').catch(() => {});
  return true;
}

async function handleReviewButton(interaction) {
  if (!interaction.customId?.startsWith('ai-review:')) return false;
  if (!isReviewer(interaction.member)) {
    await interaction.reply({
      content: 'هذا الإجراء للمسؤولين والمساعدين المصرح لهم فقط. | Only configured admins and assistants may review AI knowledge.',
      ephemeral: true,
    });
    return true;
  }

  const [, action, id] = interaction.customId.split(':');
  const sourceAction = action.endsWith('-source');
  const operation = action.replace(/-source$/, '');
  const isAnswerApproval = action === 'approve-answer';
  if (!['approve-source', 'pending-source', 'reject-source', 'approve-answer', 'pending', 'reject'].includes(action)) {
    await interaction.reply({ content: 'إجراء مراجعة غير معروف. | Unknown review action.', ephemeral: true });
    return true;
  }

  await interaction.deferReply({ ephemeral: true });
  const Model = sourceAction ? Knowledge : UnknownQuestion;
  const record = await Model.findById(id);
  if (!record) {
    await interaction.editReply('لم يعد السجل موجودًا. | Review record not found.');
    return true;
  }

  if (operation === 'pending') {
    record.status = 'pending';
    record.reviewedBy = interaction.user.id;
    await record.save();
    await Audit.create({ actorId: interaction.user.id, action: 'marked-pending', entityType: sourceAction ? 'knowledge' : 'unknown-question', entityId: record.id });
    await interaction.editReply('تم وضعه قيد المراجعة. | Marked pending review.');
    return true;
  }

  if (operation === 'reject') {
    record.status = 'rejected';
    record.reviewedBy = interaction.user.id;
    record.reviewedAt = new Date();
    await record.save();
    await Audit.create({ actorId: interaction.user.id, action: 'rejected', entityType: sourceAction ? 'knowledge' : 'unknown-question', entityId: record.id });
    await interaction.message.edit({ components: [sourceAction ? candidateButtons(id, true) : questionButtons(id, true)] }).catch(() => {});
    await interaction.editReply('تم رفض السجل. | Rejected.');
    return true;
  }

  if (operation === 'approve' && sourceAction) {
    record.status = 'approved';
    record.approvedBy = interaction.user.id;
    record.approvedAt = new Date();
    record.verifiedAt = new Date();
    await record.save();
    await Audit.create({ actorId: interaction.user.id, action: 'approved-source-knowledge', entityType: 'knowledge', entityId: record.id, details: { sourceUrl: record.sourceUrl } });
    await interaction.message.edit({ components: [candidateButtons(id, true)] }).catch(() => {});
    await interaction.editReply('تم اعتماد معلومات المصدر وأصبحت قابلة للبحث. | Source approved and searchable.');
    return true;
  }

  // The button custom ID is approve-answer, not approve. Handle its actual name.
  if (isAnswerApproval) {
    if (!record.answerMessageId) {
      await interaction.editReply('ردّ على رسالة التقرير بالإجابة أولًا، ثم اضغط اعتماد الإجابة. | Reply to the report with the proposed answer first.');
      return true;
    }
    const answerMessage = await interaction.channel.messages.fetch(record.answerMessageId).catch(() => null);
    if (!answerMessage || !isReviewer(answerMessage.member) || !answerMessage.content.trim()) {
      await interaction.editReply('تعذر التحقق من إجابة المساعد. | Could not verify the submitted staff answer.');
      return true;
    }

    const normalized = normalizeQuestion(record.question);
    const knowledgeKey = hash(`${normalized}\n${normalizeQuestion(answerMessage.content)}`);
    const entry = await Knowledge.findOneAndUpdate({ key: knowledgeKey }, { $set: {
      key: knowledgeKey,
      kind: 'staff-answer',
      question: record.question,
      answer: answerMessage.content.trim().slice(0, 5000),
      content: `${record.question}\n${answerMessage.content}`.slice(0, 6000),
      sourceUrl: answerMessage.url,
      sourceType: 'staff',
      status: 'approved',
      submittedBy: answerMessage.author.id,
      approvedBy: interaction.user.id,
      approvedAt: new Date(),
      verifiedAt: new Date(),
    } }, { upsert: true, new: true, setDefaultsOnInsert: true });
    record.status = 'approved';
    record.reviewedBy = interaction.user.id;
    record.reviewedAt = new Date();
    await record.save();
    await Audit.create({ actorId: interaction.user.id, action: 'approved-staff-answer', entityType: 'knowledge', entityId: entry.id, details: { questionId: record.id, sourceUrl: answerMessage.url } });
    await interaction.message.edit({ components: [questionButtons(id, true)] }).catch(() => {});
    await interaction.editReply('تم اعتماد الإجابة وإضافتها إلى قاعدة المعرفة. | Answer approved and searchable.');
    return true;
  }

  await interaction.editReply('إجراء مراجعة غير معروف. | Unknown review action.');
  return true;
}

module.exports = { FALLBACK_REPLY, reportUnknown, handleReviewReply, handleReviewButton, isReviewer, candidateButtons, questionButtons };

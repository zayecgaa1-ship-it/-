const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require('discord.js');
const { UnknownQuestion, Knowledge, Audit } = require('./models');
const config = require('./config');
const { hash, normalizeQuestion } = require('./knowledgeSearch');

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
    await message.reply({ content: 'عذراً، ما قدرت أتحقق من إجابة سؤالك حالياً. سؤالك موجود بالفعل للمراجعة من الإدارة والمساعدين.\nSorry, I could not verify an answer right now. This question is already queued for review.', allowedMentions: { repliedUser: false } });
    return;
  }
  const channel = await message.client.channels.fetch(config.unknownChannelId).catch(() => null);
  const record = await UnknownQuestion.create({
    messageId: message.id, userId: message.author.id, question,
    questionKey: key, messageUrl: message.url,
    context: String(context).slice(0, 1200),
    searchResults: results.map(({ title, url, sourceType, verifiedAt }) => ({ title, url, sourceType, verifiedAt })),
    failureReason: reason,
  });
  const attempted = results.length ? results.map((item, i) => `${i + 1}. ${item.title || 'Knowledge result'} (${item.sourceType})\n${item.url}`).join('\n').slice(0, 1000) : 'No approved results matched.';
  const embed = new EmbedBuilder().setColor(0xe67e22).setTitle('سؤال يحتاج مراجعة | Unanswered Arise question')
    .addFields(
      { name: 'السؤال | Question', value: question.slice(0, 1024) || '(empty)' },
      { name: 'المستخدم | User', value: `<@${message.author.id}> (${message.author.id})`, inline: true },
      { name: 'الرسالة | Original message', value: `[Open message](${message.url})`, inline: true },
      { name: 'وقت الإرسال | Submitted at', value: new Date().toISOString(), inline: true },
      { name: 'محاولات البحث | Search results', value: attempted || 'None' },
      { name: 'سبب عدم الإجابة | Reason', value: reason.slice(0, 1000) },
      ...(context ? [{ name: 'سياق المحادثة | Relevant context', value: context.slice(0, 800) }] : []),
    ).setFooter({ text: `Question review ID: ${record.id}` });
  if (channel?.isTextBased()) {
    const report = await channel.send({ embeds: [embed], components: [questionButtons(record.id)] }).catch((error) => {
      console.error('[AI] Could not publish unknown question report:', error.message);
      return null;
    });
    if (report) {
      record.reportMessageId = report.id;
      await record.save();
    }
  }
  await message.reply({
    content: 'عذراً، ما قدرت أتحقق من إجابة سؤالك حالياً. تم إرسال سؤالك للإدارة والمساعدين لمراجعته.\nSorry, I couldn\'t verify an answer to your question right now. It has been forwarded to the administration and assistants for review.',
    allowedMentions: { repliedUser: false },
  });
}

async function handleReviewReply(message) {
  if (!message.reference?.messageId || !isReviewer(message.member)) return false;
  const question = await UnknownQuestion.findOne({ reportMessageId: message.reference.messageId, status: { $in: ['open', 'pending'] } });
  if (!question || !message.content.trim()) return false;
  question.answerMessageId = message.id;
  question.status = 'pending';
  question.reviewedBy = message.author.id;
  await question.save();
  await Audit.create({ actorId: message.author.id, action: 'answer-submitted-pending-approval', entityType: 'unknown-question', entityId: question.id, details: { answerMessageId: message.id } });
  await message.react('📝').catch(() => {});
  return true;
}

async function handleReviewButton(interaction) {
  if (!interaction.customId.startsWith('ai-review:')) return false;
  if (!isReviewer(interaction.member)) {
    await interaction.reply({ content: 'هذا الإجراء للمسؤولين والمساعدين المصرح لهم فقط. | Only configured admins and assistants may review AI knowledge.', ephemeral: true });
    return true;
  }
  const [, action, id] = interaction.customId.split(':');
  await interaction.deferReply({ ephemeral: true });
  const sourceAction = action.endsWith('-source');
  const operation = action.replace(/-source$/, '');
  const Model = sourceAction ? Knowledge : UnknownQuestion;
  const record = await Model.findById(id);
  if (!record) { await interaction.editReply('لم يعد السجل موجودًا. | Review record not found.'); return true; }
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
    await interaction.editReply('تم اعتماد معلومات المصدر وأصبحت قابلة للبحث. | Source information approved and searchable.');
    return true;
  }
  if (operation === 'approve' && action === 'approve-answer') {
    if (!record.answerMessageId) {
      await interaction.editReply('ردّ على رسالة التقرير بالإجابة أولًا، ثم اضغط اعتماد الإجابة. | Reply to the report with the proposed answer first, then approve it.');
      return true;
    }
    const answerMessage = await interaction.channel.messages.fetch(record.answerMessageId).catch(() => null);
    if (!answerMessage || !isReviewer(answerMessage.member)) {
      await interaction.editReply('تعذر التحقق من إجابة المساعد. أرسل ردًا جديدًا على التقرير. | Could not verify the submitted staff answer; submit a new reply to the report.');
      return true;
    }
    const normalized = normalizeQuestion(record.question);
    const knowledgeKey = hash(`${normalized}\n${normalizeQuestion(answerMessage.content)}`);
    const entry = await Knowledge.findOneAndUpdate({ key: knowledgeKey }, { $set: {
      key: knowledgeKey, kind: 'staff-answer', question: record.question,
      answer: answerMessage.content.trim().slice(0, 5000), content: `${record.question}\n${answerMessage.content}`.slice(0, 6000),
      sourceUrl: answerMessage.url, sourceType: 'staff', status: 'approved',
      submittedBy: answerMessage.author.id, approvedBy: interaction.user.id,
      approvedAt: new Date(), verifiedAt: new Date(),
    } }, { upsert: true, new: true });
    record.status = 'approved';
    record.reviewedBy = interaction.user.id;
    record.reviewedAt = new Date();
    await record.save();
    await Audit.create({ actorId: interaction.user.id, action: 'approved-staff-answer', entityType: 'knowledge', entityId: entry.id, details: { questionId: record.id, sourceUrl: answerMessage.url, submittedBy: answerMessage.author.id } });
    await interaction.message.edit({ components: [questionButtons(id, true)] }).catch(() => {});
    await interaction.editReply('تم اعتماد الإجابة وإضافتها إلى قاعدة المعرفة. | Answer approved and added to searchable knowledge.');
    return true;
  }
  await interaction.editReply('إجراء غير معروف. | Unknown review action.');
  return true;
}

module.exports = { reportUnknown, handleReviewReply, handleReviewButton, isReviewer, candidateButtons };

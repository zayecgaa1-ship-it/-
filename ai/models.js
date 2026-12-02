const mongoose = require('mongoose');

const knowledgeSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  kind: { type: String, enum: ['staff-answer', 'source-page'], required: true },
  question: { type: String, default: '' },
  answer: { type: String, default: '' },
  content: { type: String, default: '' },
  sourceUrl: { type: String, required: true },
  sourceType: { type: String, enum: ['official', 'community', 'staff'], required: true },
  status: { type: String, enum: ['candidate', 'approved', 'rejected', 'conflict'], default: 'candidate', index: true },
  verifiedAt: { type: Date, default: Date.now },
  approvedAt: { type: Date, default: null },
  approvedBy: { type: String, default: null },
  submittedBy: { type: String, default: null },
  pageHash: { type: String, default: null },
}, { timestamps: true });
knowledgeSchema.index({ status: 1, updatedAt: -1 });

const questionSchema = new mongoose.Schema({
  messageId: { type: String, required: true, unique: true },
  reportMessageId: { type: String, default: null },
  userId: { type: String, required: true },
  question: { type: String, required: true },
  questionKey: { type: String, required: true, index: true },
  messageUrl: { type: String, required: true },
  context: { type: String, default: '' },
  searchResults: { type: [mongoose.Schema.Types.Mixed], default: [] },
  failureReason: { type: String, required: true },
  answerMessageId: { type: String, default: null },
  status: { type: String, enum: ['open', 'pending', 'approved', 'rejected'], default: 'open', index: true },
  duplicateCount: { type: Number, default: 1 },
  reviewedBy: { type: String, default: null },
  reviewedAt: { type: Date, default: null },
}, { timestamps: true });
questionSchema.index({ questionKey: 1, status: 1 });

const auditSchema = new mongoose.Schema({
  actorId: { type: String, required: true },
  action: { type: String, required: true },
  entityType: { type: String, required: true },
  entityId: { type: String, required: true },
  details: { type: mongoose.Schema.Types.Mixed, default: {} },
}, { timestamps: true });

const usageSchema = new mongoose.Schema({
  userId: { type: String, required: true, index: true },
  model: { type: String, default: '' },
  provider: { type: String, default: 'cisoma' },
  promptTokens: { type: Number, default: 0 },
  completionTokens: { type: Number, default: 0 },
  totalTokens: { type: Number, default: 0 },
  estimatedUsd: { type: Number, default: null },
}, { timestamps: true });
usageSchema.index({ userId: 1, createdAt: -1 });

module.exports = {
  Knowledge: mongoose.models.AriseKnowledge || mongoose.model('AriseKnowledge', knowledgeSchema),
  UnknownQuestion: mongoose.models.AriseUnknownQuestion || mongoose.model('AriseUnknownQuestion', questionSchema),
  Audit: mongoose.models.AriseAiAudit || mongoose.model('AriseAiAudit', auditSchema),
  Usage: mongoose.models.AriseAiUsage || mongoose.model('AriseAiUsage', usageSchema),
};

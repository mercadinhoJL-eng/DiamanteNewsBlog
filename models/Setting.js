const mongoose = require('mongoose');

const settingSchema = new mongoose.Schema({
  key: { type: String, default: 'main', unique: true },
  trendingEnabled: { type: Boolean, default: true },
  trendingThreshold: { type: Number, default: 50 },
  moderatorEnabled: { type: Boolean, default: true },
  blockedWords: [{ type: String }],
  schedulingEnabled: { type: Boolean, default: true },
  // WhatsApp do suporte (só números, com 55) e dados de pagamento
  supportWhatsapp: { type: String, default: '' },
  pixInfo: { type: String, default: '' }
});

module.exports = mongoose.model('Setting', settingSchema);

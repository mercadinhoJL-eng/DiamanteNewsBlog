const mongoose = require('mongoose');

const settingSchema = new mongoose.Schema({
  key: { type: String, default: 'main', unique: true },
  trendingEnabled: { type: Boolean, default: true },
  trendingThreshold: { type: Number, default: 50 },
  moderatorEnabled: { type: Boolean, default: true },
  blockedWords: [{ type: String }],
  schedulingEnabled: { type: Boolean, default: true }
});

module.exports = mongoose.model('Setting', settingSchema);

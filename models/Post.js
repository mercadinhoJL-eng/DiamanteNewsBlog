const mongoose = require('mongoose');

const postSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  subtitle: { type: String, default: '' },
  slug: { type: String, required: true, unique: true },
  category: { type: String, default: 'Geral' },
  body: { type: String, required: true },
  summary: { type: String, default: '' },
  images: [{ type: String }],
  videos: [{ type: String }],
  audio: { type: String, default: '' },
  author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // published | hidden | pending (revisão) | scheduled (agendada)
  status: { type: String, default: 'published' },
  featured: { type: Boolean, default: false },
  views: { type: Number, default: 0 },
  publishAt: { type: Date, default: Date.now },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

postSchema.index({ status: 1, publishAt: -1 });
postSchema.index({ author: 1 });

module.exports = mongoose.model('Post', postSchema);

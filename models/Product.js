const mongoose = require('mongoose');

const productSchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  // valor em centavos; null = "Consulte"
  priceCents: { type: Number, default: null },
  category: { type: String, default: '', trim: true },
  images: [{ _id: false, url: String, caption: { type: String, default: '' } }],
  available: { type: Boolean, default: true },
  // combo (ex: pizza + refrigerante por um valor único)
  isCombo: { type: Boolean, default: false },
  // published = no ar | pending = em análise (robô segurou) | hidden = ocultado | removed = removido pelo dono do site
  status: { type: String, enum: ['published', 'pending', 'hidden', 'removed'], default: 'published' },
  // motivo informado pelo administrador (o autor vê no Estúdio)
  reason: { type: String, default: '' },
  moderatedAt: { type: Date, default: null },
  views: { type: Number, default: 0 },
  clicks: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

productSchema.index({ owner: 1, status: 1 });
productSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('Product', productSchema);

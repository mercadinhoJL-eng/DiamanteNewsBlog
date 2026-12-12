const mongoose = require('mongoose');

const promoSchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, required: true, trim: true },
  // texto do anúncio (pode ser longo: ação no bairro, mutirão, vaga...)
  description: { type: String, default: '', maxlength: 5000 },
  category: { type: String, default: '', trim: true },
  // selo rápido no card (opcional): Urgente, Promoção, Vaga, Ação / Comunidade
  badge: { type: String, default: '', trim: true },
  // foto do anúncio: URL permanente do Cloudinary (mesmo modelo do catálogo:
  // a pessoa envia pelo formulário e a URL fica guardada aqui). Vazio = sem foto.
  image: { type: String, default: '', trim: true },
  // valor em centavos; null = "Consulte"
  priceCents: { type: Number, default: null },
  // data de validade (opcional): quando chega, o anúncio sai do ar sozinho
  // (não aparece na página pública) e aparece como "Expirado" no Estúdio.
  // null = sem validade, fica no ar até o dono apagar.
  expiresAt: { type: Date, default: null },
  views: { type: Number, default: 0 },
  clicks: { type: Number, default: 0 },
  // published = no ar | pending = em análise (robô segurou) | hidden = ocultado | removed = removido pelo dono do site
  status: { type: String, enum: ['published', 'pending', 'hidden', 'removed'], default: 'published' },
  // motivo informado pelo administrador (o autor vê no Estúdio)
  reason: { type: String, default: '' },
  moderatedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

promoSchema.index({ owner: 1, status: 1 });
promoSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('Promo', promoSchema);

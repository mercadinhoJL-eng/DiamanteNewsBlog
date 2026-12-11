const mongoose = require('mongoose');

const linkSchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  // endereço do grupo de WhatsApp (chat.whatsapp.com, wa.me ou whatsapp.com).
  // O endereço divulgado é /links/:slug e /r/:id — a url aqui é só o destino,
  // por isso trocar o grupo não muda o que a pessoa já divulgou.
  url: { type: String, required: true, trim: true },
  category: { type: String, default: '', trim: true },
  // foto do grupo: URL permanente do Cloudinary (a foto da prévia do WhatsApp
  // é baixada e reenviada para o Cloudinary ao salvar, para não depender do
  // link do WhatsApp, que pode parar de funcionar). Vazio = sem foto.
  image: { type: String, default: '', trim: true },
  clicks: { type: Number, default: 0 },
  // Vigia de links quebrados: verifica o convite de tempos em tempos.
  // ok = convite válido na última verificação | broken = convite inválido
  // em 2 verificações seguidas (redefinido/revogado) | unchecked = ainda
  // não verificado ou a última leitura falhou (rede/bloqueio do WhatsApp).
  checkStatus: { type: String, enum: ['ok', 'broken', 'unchecked'], default: 'unchecked' },
  lastCheckedAt: { type: Date, default: null },
  checkFailures: { type: Number, default: 0 },
  // published = no ar | pending = em análise (robô segurou) | hidden = ocultado | removed = removido pelo dono do site
  status: { type: String, enum: ['published', 'pending', 'hidden', 'removed'], default: 'published' },
  // motivo informado pelo administrador (o autor vê no Estúdio)
  reason: { type: String, default: '' },
  moderatedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

linkSchema.index({ owner: 1, status: 1 });
linkSchema.index({ status: 1, createdAt: -1 });
// Vigia: busca o link publicado há mais tempo sem verificação.
linkSchema.index({ status: 1, lastCheckedAt: 1 });

module.exports = mongoose.model('Link', linkSchema);

const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  // nome guardado na hora, para o histórico continuar certo mesmo se o redator for excluído
  label: { type: String, default: '' },
  amountCents: { type: Number, required: true },
  days: { type: Number, default: 0 },
  method: { type: String, default: 'Pix' },
  note: { type: String, default: '' },
  paidAt: { type: Date, default: Date.now },
  createdAt: { type: Date, default: Date.now }
});

paymentSchema.index({ paidAt: -1 });
paymentSchema.index({ user: 1 });

module.exports = mongoose.model('Payment', paymentSchema);

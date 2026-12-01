const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  whatsapp: { type: String, default: '' },
  role: { type: String, enum: ['user', 'admin'], default: 'user' },
  // pending = aguardando você liberar | active = liberado | blocked = bloqueado
  status: { type: String, enum: ['pending', 'active', 'blocked'], default: 'pending' },
  // data limite do acesso (null = sem limite)
  accessUntil: { type: Date, default: null },
  blogName: { type: String, trim: true, default: '' },
  blogSlug: { type: String, unique: true, sparse: true },
  blogLogo: { type: String, default: '' },
  blogWallpaper: { type: String, default: '' },
  blogBio: { type: String, default: '' },
  adminNote: { type: String, default: '' },
  // aceite dos Termos de Uso
  termsAcceptedAt: { type: Date, default: null },
  termsVersion: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('User', userSchema);

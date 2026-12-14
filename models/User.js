const mongoose = require('mongoose');

// Identidade de um perfil de exemplo (só a admin usa, via Entrada VIP):
// cada tipo guarda nome, descrição, imagens, cores, endereço e slug
// próprios, sem gravar por cima dos outros. Usuário comum não usa isto:
// uma conta, um tipo, um perfil nos campos blog* de sempre.
const profileSchema = new mongoose.Schema({
  blogName: { type: String, trim: true, default: '' },
  blogSlug: { type: String, default: '' },
  blogLogo: { type: String, default: '' },
  blogCover: { type: String, default: '' },
  blogWallpaper: { type: String, default: '' },
  blogBio: { type: String, default: '' },
  profileNameColor: { type: String, default: '' },
  profileTextColor: { type: String, default: '' },
  contactWhatsapp: { type: String, default: '' },
  addrState: { type: String, default: '' },
  city: { type: String, default: '' },
  addrNeighborhood: { type: String, default: '' },
  addrStreet: { type: String, default: '' },
  addrNumber: { type: String, default: '' },
  addrRef: { type: String, default: '' },
  // true = exemplo criado pelo sistema (botão/VIP), ainda não editado por ela
  exampleSeed: { type: Boolean, default: false }
}, { _id: false });

const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  whatsapp: { type: String, default: '' },
  role: { type: String, enum: ['user', 'admin'], default: 'user' },
  // pending = aguardando você liberar | active = liberado | blocked = bloqueado
  status: { type: String, enum: ['pending', 'active', 'blocked'], default: 'pending' },
  // data limite do acesso (null = sem limite)
  accessUntil: { type: Date, default: null },
  // tipo da conta: '' (ainda não escolheu / contas antigas = notícias)
  blogType: { type: String, enum: ['', 'news', 'catalog', 'links', 'promo'], default: '' },
  blogName: { type: String, trim: true, default: '' },
  blogSlug: { type: String, unique: true, sparse: true },
  blogLogo: { type: String, default: '' },
  // foto de capa (banner no topo do perfil)
  blogCover: { type: String, default: '' },
  // papel de parede de fundo da loja/blog
  blogWallpaper: { type: String, default: '' },
  blogBio: { type: String, default: '' },
  // cores das letras do perfil público ('' = cor padrão do site)
  profileNameColor: { type: String, default: '' },
  profileTextColor: { type: String, default: '' },
  // contato público do blog (diferente do WhatsApp privado usado com o administrador)
  contactWhatsapp: { type: String, default: '' },
  // endereço do negócio (campos separados)
  addrState: { type: String, default: '' },
  city: { type: String, default: '' },
  addrNeighborhood: { type: String, default: '' },
  addrStreet: { type: String, default: '' },
  addrNumber: { type: String, default: '' },
  addrRef: { type: String, default: '' },
  // perfis de exemplo por tipo (privilégio só da admin/VIP; ver utils/profiles.js)
  profiles: {
    news: { type: profileSchema, default: () => ({}) },
    catalog: { type: profileSchema, default: () => ({}) },
    links: { type: profileSchema, default: () => ({}) },
    promo: { type: profileSchema, default: () => ({}) }
  },
  // limite de produtos do catálogo (0 = usar o padrão do site)
  productLimit: { type: Number, default: 0 },
  adminNote: { type: String, default: '' },
  // aceite dos Termos de Uso gerais
  termsAcceptedAt: { type: Date, default: null },
  termsVersion: { type: String, default: '' },
  // aceite das regras de cada tipo de conta
  typeTerms: [{ _id: false, kind: String, version: String, at: Date }],
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('User', userSchema);

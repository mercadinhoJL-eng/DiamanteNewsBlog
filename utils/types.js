// Tipos de conta do Diamante News.
// Para liberar um tipo novo para os usuários, troque enabled para true.
const TYPES = [
  {
    key: 'news',
    icon: '📰',
    name: 'Blog de notícias',
    desc: 'Publique matérias com texto, fotos, vídeo e áudio no seu próprio blog. Ideal para jornalistas, rádios, blogueiros e canais locais.',
    enabled: true
  },
  {
    key: 'catalog',
    icon: '🛍️',
    name: 'Catálogo de vendas',
    desc: 'Monte a vitrine do seu negócio: produtos com foto, descrição e valor, organizados por categoria. O cliente pede pelo seu WhatsApp. Ideal para pizzarias, restaurantes, lanchonetes e lojas.',
    enabled: false
  },
  {
    key: 'links',
    icon: '🔗',
    name: 'Links de grupos de WhatsApp',
    desc: 'Cadastre os links dos seus grupos por categoria e compartilhe sua lista. Se um link mudar, você troca aqui e o link que você divulgou continua funcionando.',
    enabled: false
  },
  {
    key: 'promo',
    icon: '📣',
    name: 'Divulgação',
    desc: 'Publique anúncios e avisos: promoções, vagas, eventos e serviços, com foto e botão de WhatsApp. Pode ter data de validade.',
    enabled: false
  }
];

// Troque a data quando mudar as regras dos tipos
const TERMS_VERSION = '2026-12-01';

function getType(key) {
  return TYPES.find((t) => t.key === key) || null;
}

function isEnabled(key) {
  const t = getType(key);
  return !!(t && t.enabled);
}

// Quem já existia (sem tipo definido) é de notícias
function typeOf(user) {
  return (user && user.blogType) || 'news';
}

module.exports = { TYPES, TERMS_VERSION, getType, isEnabled, typeOf };

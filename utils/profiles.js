// Identidade do perfil (nome, descrição, imagens, cores, endereço, slug).
//
// Regra do site: cada usuário comum tem UMA conta, UM tipo e UM perfil,
// guardado nos campos de sempre (blogName, blogSlug, blogBio...).
//
// Privilégio só da admin (Entrada VIP do Painel Master): ela mantém os
// 4 perfis de exemplo (notícias, catálogo, links e divulgação) salvos ao
// mesmo tempo, cada um com sua identidade em user.profiles[tipo]. Os campos
// de sempre viram o "espelho" do tipo que ela está testando agora, para
// todo o resto do site (Painel, Estúdio, assinaturas) continuar igual.
//
// Correção importante: tipo da admin SEM gaveta própria não herda a
// identidade do espelho (que é do último tipo salvo). Antes, salvar uma
// foto num tipo parecia salvar em todos, porque os tipos sem gaveta
// mostravam a identidade do espelho. Agora cada tipo sem gaveta abre
// limpo/com o exemplo daquele tipo, e a identidade antiga (legado) só
// vale para o tipo ao qual ela pertence.
//
// Usuário comum nunca lê nem escreve em profiles: mesmo que exista algo
// gravado ali (forjado ou resíduo), a página pública dele usa só os
// campos de sempre e só no tipo da conta dele.
const { slugify } = require('./helpers');
const { typeOf } = require('./types');

const PROFILE_TYPES = ['news', 'catalog', 'links', 'promo'];

const PROFILE_FIELDS = [
  'blogName', 'blogSlug', 'blogLogo', 'blogCover', 'blogWallpaper',
  'blogBio', 'profileNameColor', 'profileTextColor', 'contactWhatsapp',
  'addrState', 'city', 'addrNeighborhood', 'addrStreet', 'addrNumber', 'addrRef'
];

// As 4 lojas de exemplo da admin: nome, descrição e endereço público.
const EXAMPLE_PROFILES = {
  news: {
    blogName: 'Blog de Exemplo Diamante News',
    blogBio: 'Blog de exemplo do Diamante News 📰 Veja como fica o seu blog de notícias: matérias com foto e categoria, ajuda de IA para melhorar o texto e sugerir títulos, e o visitante lê tudo de graça, sem conta. Ao se cadastrar, o suporte libera seu acesso e você ganha 7 dias grátis para testar.',
    path: '/blog/'
  },
  catalog: {
    blogName: 'Loja de Exemplo Diamante News',
    blogBio: 'Loja de exemplo do Diamante News 🛍️ Veja como fica o seu catálogo: produtos com foto e preço, e o pedido vai direto para o seu WhatsApp. Serve para comida, roupas, mercadinho e todo tipo de venda!',
    path: '/blog/'
  },
  links: {
    blogName: 'Grupos de Exemplo Diamante News',
    blogBio: 'Página de exemplo do Diamante News 🔗 Veja como fica a sua página de links: grupos de WhatsApp organizados por tema, com nome e foto automáticos. É só colar o link do convite e compartilhar todos os seus grupos com um link só! Cadastre até 500 links na sua conta e deixe o vigia do site cuidar dos links quebrados por você.',
    path: '/links/'
  },
  promo: {
    blogName: 'Diamante News',
    blogBio: 'Página de exemplo do Diamante News 📣 Veja como fica a sua página de divulgação: anuncie oferta, vaga de emprego, evento, serviço ou ação no bairro, com foto e botão de WhatsApp. O visitante vê tudo de graça, sem conta. Ao se cadastrar, o suporte libera seu acesso e você ganha 7 dias grátis para testar.',
    path: '/divulgacao/'
  }
};

// Palavras que denunciam nome de outro exemplo gravado na gaveta errada
// (ex.: "Diamante News Noticias" salvo no catálogo).
const TYPE_KEYWORDS = {
  news: ['noticia'],
  catalog: ['loja', 'catalogo', 'venda'],
  links: ['grupo', 'link'],
  promo: ['divulga']
};

function isAdmin(user) {
  return !!(user && user.role === 'admin');
}

function pickProfile(source) {
  const out = {};
  PROFILE_FIELDS.forEach((f) => { out[f] = (source && source[f]) || ''; });
  return out;
}

function emptyProfile() {
  return pickProfile(null);
}

// Identidade dos campos de sempre (o perfil único de todo mundo).
function legacyProfile(user) {
  return pickProfile(user);
}

function normName(name) {
  return String(name || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

// O nome parece ser de OUTRO exemplo (e não deste tipo)?
function mismatchedExampleName(name, type) {
  const n = normName(name);
  if (!n) return false;
  const own = (TYPE_KEYWORDS[type] || []).some((k) => n.includes(k));
  if (own) return false;
  return PROFILE_TYPES.some(
    (t) => t !== type && TYPE_KEYWORDS[t].some((k) => n.includes(k))
  );
}

// Gaveta placeholder: criada pelo sistema (botão/VIP) ou clone errado.
// Só ela pode ser completada pelo botão das 4 lojas; identidade que a
// admin salvou de propósito nunca é sobrescrita.
function isPlaceholderProfile(p, type) {
  if (!p || !p.blogName) return true;
  if (p.exampleSeed) return true;
  if (p.blogName === 'Diamante — Teste VIP') return true;
  if (mismatchedExampleName(p.blogName, type)) return true;
  const ex = EXAMPLE_PROFILES[type];
  if (ex && p.blogName === ex.blogName && !p.blogBio) return true;
  return false;
}

// Identidade guardada só para este tipo (só existe para a admin).
function storedProfile(user, type) {
  if (!isAdmin(user) || !PROFILE_TYPES.includes(type)) return null;
  const p = user.profiles && user.profiles[type];
  if (!p || !p.blogName) return null;
  return { ...pickProfile(p), exampleSeed: !!p.exampleSeed };
}

// A qual tipo pertence a identidade antiga (campos de sempre) da admin?
// Se o nome/slug combina com um exemplo, é dele (ex.: "Diamante News" /
// diamante-news é da divulgação oficial). Senão, é do tipo aberto no VIP,
// porque os campos de sempre são o espelho dele.
function legacyOwnerType(user) {
  const legacy = legacyProfile(user);
  if (!legacy.blogName) return null;
  for (const t of PROFILE_TYPES) {
    const ex = EXAMPLE_PROFILES[t];
    if (legacy.blogName === ex.blogName || legacy.blogSlug === slugify(ex.blogName)) return t;
  }
  return typeOf(user);
}

// Identidade que vale para mostrar/editar o perfil deste tipo.
// Admin: a gaveta daquele tipo; sem gaveta, só herda o legado se ele
// pertencer àquele tipo — senão abre limpo, sem impersonar outro exemplo.
// Usuário comum: sempre os campos de sempre, sem exceção.
function profileOf(user, type) {
  if (!isAdmin(user)) return legacyProfile(user);
  const stored = storedProfile(user, type);
  if (stored) return stored;
  if (legacyOwnerType(user) === type) return legacyProfile(user);
  return emptyProfile();
}

function profileNameOf(user, type) {
  return profileOf(user, type).blogName || '';
}

// Objeto pronto para as telas que esperam blog.* / owner.*: a identidade
// do tipo por cima dos dados da conta (mantém _id, role, blogType...).
function profileView(user, type) {
  const base = user && typeof user.toObject === 'function' ? user.toObject() : { ...(user || {}) };
  return { ...base, ...profileOf(user, type) };
}

function writeDrawer(user, type, identity, seed) {
  if (!user.profiles) user.profiles = {};
  user.profiles[type] = { ...pickProfile(identity), exampleSeed: !!seed };
  if (typeof user.markModified === 'function') user.markModified('profiles');
}

function mirrorToLegacy(user, identity) {
  const clean = pickProfile(identity);
  PROFILE_FIELDS.forEach((f) => { user[f] = clean[f]; });
}

// Grava a identidade: admin grava na gaveta do tipo E espelha nos campos
// de sempre (a menos que mirror:false); usuário comum grava só nos
// campos de sempre. Salvar pelo formulário limpa a marca de exemplo
// semeado: a partir daí é identidade dela, o botão não mexe mais.
function applyProfile(user, type, identity, opts) {
  const clean = pickProfile(identity);
  if (!opts || opts.mirror !== false) mirrorToLegacy(user, clean);
  if (isAdmin(user) && PROFILE_TYPES.includes(type)) {
    writeDrawer(user, type, clean, !!(opts && opts.seed));
  }
  return clean;
}

// Slug livre para um perfil. A colisão só importa entre páginas que
// dividem o mesmo endereço: notícias e catálogo dividem /blog/:slug;
// links (/links/:slug) e divulgação (/divulgacao/:slug) têm endereço
// próprio, então o mesmo slug é liberado nos outros pares — é o que
// protege o endereço oficial /divulgacao/diamante-news de virar
// diamante-news-2 por causa de outro exemplo.
function slugRoutePair(type) {
  return type === 'news' || type === 'catalog' ? ['news', 'catalog'] : [type];
}

async function uniqueProfileSlug(User, base, selfId, type) {
  const root = slugify(base) || 'item';
  const pair = slugRoutePair(type);
  let slug = root;
  let i = 1;
  while (true) {
    const candidates = await User.find({
      $or: [
        { blogSlug: slug },
        ...pair.map((t) => ({ ['profiles.' + t + '.blogSlug']: slug }))
      ]
    }).select('_id blogSlug blogType role profiles').lean();
    let clash = false;
    for (const c of candidates) {
      const sameAccount = selfId && String(c._id) === String(selfId);
      // Gaveta de outra conta no mesmo endereço: colide.
      const drawerClash = pair.some(
        (t) => c.profiles && c.profiles[t] && c.profiles[t].blogSlug === slug
      );
      if (drawerClash && !(sameAccount && !pair.some(
        (t) => t !== type && c.profiles && c.profiles[t] && c.profiles[t].blogSlug === slug
      ))) {
        clash = true;
        break;
      }
      // Slug de sempre: colide se a página daquela conta usa este
      // endereço. Conta de notícias/catálogo (e o endereço antigo de
      // qualquer usuário comum) ocupa /blog/:slug; links e divulgação
      // só ocupam o endereço do próprio tipo.
      if (c.blogSlug === slug && !sameAccount) {
        const otherType = typeOf(c);
        const occupies = pair.includes('news')
          ? true
          : otherType === type;
        if (occupies) { clash = true; break; }
      }
    }
    if (!clash) return slug;
    i++;
    slug = root + '-' + i;
  }
}

// Identidade inicial de um exemplo: nome e descrição combinados, foto
// inicial do próprio site (ícone oficial) quando ela ainda não tem arte
// salva para aquele exemplo. Ela troca pela arte dela quando quiser.
function exampleIdentity(user, type, base, siteUrl) {
  const ex = EXAMPLE_PROFILES[type];
  const identity = { ...emptyProfile(), ...(base || {}) };
  identity.blogName = ex.blogName;
  identity.blogBio = ex.blogBio;
  if (!identity.blogLogo && siteUrl) identity.blogLogo = siteUrl + '/icons/icon-512.png';
  if (!identity.contactWhatsapp) identity.contactWhatsapp = (user && user.whatsapp) || '';
  return identity;
}

// Garante a gaveta de um tipo da admin sem nunca sobrescrever identidade
// que ela salvou de propósito: gaveta dela fica como está (só completa
// foto/descrição vazias); gaveta vazia/placeholder vira o exemplo daquele
// tipo, reaproveitando imagens/contato já salvos nela ou no legado que
// pertence àquele exemplo.
async function ensureExampleDrawer(User, user, type, siteUrl) {
  const ex = EXAMPLE_PROFILES[type];
  const stored = storedProfile(user, type);
  if (stored && !isPlaceholderProfile(stored, type)) {
    const identity = { ...stored };
    if (!identity.blogSlug) {
      identity.blogSlug = await uniqueProfileSlug(User, identity.blogName, user._id, type);
      writeDrawer(user, type, identity, false);
    }
    return { type, identity: pickProfile(identity), created: false };
  }

  // Base reaproveitável: a gaveta placeholder (imagens que ela já pôs
  // ali) ou o legado, se ele pertencer a este exemplo.
  let base = stored ? { ...stored } : null;
  if (!base && legacyOwnerType(user) === type) base = legacyProfile(user);
  // Legado com identidade dela de propósito (nome próprio daquele tipo):
  // adota como está, sem renomear nem trocar a descrição.
  if (base && base.blogName && !isPlaceholderProfile(base, type)) {
    const identity = { ...base };
    if (!identity.blogSlug) {
      identity.blogSlug = await uniqueProfileSlug(User, identity.blogName, user._id, type);
    }
    writeDrawer(user, type, identity, false);
    return { type, identity: pickProfile(identity), created: false };
  }
  const identity = exampleIdentity(user, type, base, siteUrl);
  // Nome novo (ou slug de clone errado) pede slug novo daquele exemplo.
  if (!base || base.blogName !== identity.blogName || !identity.blogSlug) {
    identity.blogSlug = await uniqueProfileSlug(User, identity.blogName, user._id, type);
  }
  writeDrawer(user, type, identity, true);
  return { type, identity: pickProfile(identity), created: true };
}

// Botão "Criar as 4 lojas de exemplo": cria/completa as 4 gavetas de uma
// vez. Apertar de novo não duplica nem sobrescreve o que ela editou.
async function createExampleProfiles(User, user, siteUrl) {
  if (!isAdmin(user)) return [];
  const results = [];
  for (const type of PROFILE_TYPES) {
    const r = await ensureExampleDrawer(User, user, type, siteUrl);
    results.push({
      type,
      name: r.identity.blogName,
      slug: r.identity.blogSlug,
      path: EXAMPLE_PROFILES[type].path + r.identity.blogSlug,
      created: r.created
    });
  }
  // O espelho (campos de sempre) continua sendo o tipo aberto no VIP.
  const current = storedProfile(user, typeOf(user));
  if (current) mirrorToLegacy(user, current);
  return results;
}

// Endereços públicos dos exemplos para mostrar no Painel (só os que já
// existem: gaveta salva ou legado que pertence àquele exemplo).
function exampleLinks(user) {
  if (!isAdmin(user)) return [];
  return PROFILE_TYPES.map((type) => {
    const p = profileOf(user, type);
    return {
      type,
      name: p.blogName || EXAMPLE_PROFILES[type].blogName,
      slug: p.blogSlug || '',
      path: p.blogSlug ? EXAMPLE_PROFILES[type].path + p.blogSlug : '',
      exists: !!p.blogName
    };
  });
}

// Ao trocar de tipo pelo VIP: guarda a identidade do tipo que está
// saindo na gaveta dele (se o legado pertencer a ele e ainda não houver
// gaveta) e garante a gaveta do tipo novo — limpa/exemplo daquele tipo,
// nunca clone do anterior. Depois espelha o tipo novo nos campos de
// sempre.
async function switchVipProfile(User, user, nextType, siteUrl) {
  if (!isAdmin(user) || !PROFILE_TYPES.includes(nextType)) return null;
  const current = typeOf(user);
  if (PROFILE_TYPES.includes(current) && current !== nextType
      && !storedProfile(user, current) && legacyOwnerType(user) === current) {
    const legacy = legacyProfile(user);
    writeDrawer(user, current, legacy, isPlaceholderProfile(legacy, current));
  }
  const r = await ensureExampleDrawer(User, user, nextType, siteUrl);
  mirrorToLegacy(user, r.identity);
  return r.identity;
}

// Compatibilidade com o nome antigo (semeadura síncrona sem criar
// gaveta nova): mantido só para não quebrar chamadas antigas.
function seedAndMirrorOnVipSwitch(user, nextType) {
  if (!isAdmin(user)) return;
  const current = typeOf(user);
  if (PROFILE_TYPES.includes(current) && !storedProfile(user, current)
      && legacyOwnerType(user) === current) {
    const legacy = legacyProfile(user);
    writeDrawer(user, current, legacy, isPlaceholderProfile(legacy, current));
  }
  const next = storedProfile(user, nextType);
  if (next) mirrorToLegacy(user, next);
}

// Acha o dono da página pública deste tipo pelo slug.
// - Usuário comum: só acha se o slug for o dele E o tipo da conta for
//   este (uma conta, um tipo — como sempre foi).
// - Admin: acha pela identidade daquele tipo (gaveta, ou legado que
//   pertence àquele exemplo), mesmo que o tipo atual dela no VIP seja
//   outro — os 4 exemplos ficam no ar ao mesmo tempo.
async function findProfileOwner(User, type, slug, hasAccess) {
  if (!PROFILE_TYPES.includes(type) || !slug) return null;
  const candidates = await User.find({
    $or: [{ blogSlug: slug }, { ['profiles.' + type + '.blogSlug']: slug }]
  });
  for (const owner of candidates) {
    if (!hasAccess(owner)) continue;
    if (isAdmin(owner)) {
      const profile = profileOf(owner, type);
      if (profile.blogName && profile.blogSlug === slug) {
        return { owner, profile: profileView(owner, type) };
      }
    } else if (typeOf(owner) === type && owner.blogSlug === slug) {
      return { owner, profile: profileView(owner, type) };
    }
  }
  return null;
}

module.exports = {
  PROFILE_TYPES,
  PROFILE_FIELDS,
  EXAMPLE_PROFILES,
  isAdmin,
  legacyProfile,
  legacyOwnerType,
  storedProfile,
  isPlaceholderProfile,
  profileOf,
  profileNameOf,
  profileView,
  applyProfile,
  ensureExampleDrawer,
  createExampleProfiles,
  exampleLinks,
  switchVipProfile,
  seedAndMirrorOnVipSwitch,
  uniqueProfileSlug,
  findProfileOwner
};

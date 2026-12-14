// Identidade do perfil (nome, descrição, imagens, cores, endereço, slug).
//
// Regra do site: cada usuário comum tem UMA conta, UM tipo e UM perfil,
// guardado nos campos de sempre (blogName, blogSlug, blogBio...).
//
// Só a admin, pela Entrada VIP, testa os 4 tipos na própria conta. Para
// ela, cada tipo guarda a sua identidade em user.profiles[tipo]: apertar
// Salvar numa loja grava só na gaveta daquela loja, e trocar de tipo
// carrega a gaveta daquele tipo. Nada é criado sozinho: tipo ainda sem
// gaveta salva abre limpo, sem nome/foto/descrição de outra loja.
//
// Os campos de sempre são o espelho do tipo aberto agora, para o resto
// do site continuar igual. Usuário comum nunca lê nem escreve em
// profiles: mesmo que exista algo gravado ali, a página pública dele usa
// só os campos de sempre e só no tipo da conta dele.
const { slugify } = require('./helpers');
const { typeOf } = require('./types');

const PROFILE_TYPES = ['news', 'catalog', 'links', 'promo'];

const PROFILE_FIELDS = [
  'blogName', 'blogSlug', 'blogLogo', 'blogCover', 'blogWallpaper',
  'blogBio', 'profileNameColor', 'profileTextColor', 'contactWhatsapp',
  'addrState', 'city', 'addrNeighborhood', 'addrStreet', 'addrNumber', 'addrRef'
];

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

function legacyProfile(user) {
  return pickProfile(user);
}

function storedProfile(user, type) {
  if (!isAdmin(user) || !PROFILE_TYPES.includes(type)) return null;
  const p = user.profiles && user.profiles[type];
  if (!p || !p.blogName) return null;
  return pickProfile(p);
}

// Nomes/endereços já conhecidos das lojas dela, só para reconhecer a
// qual loja pertence a identidade antiga (campos de sempre) quando ela
// ainda não tem gaveta — ex.: "Diamante News" / diamante-news é a loja
// de divulgação oficial. Isto não cria nem renomeia nada.
const KNOWN_LEGACY = [
  { type: 'promo', names: ['Diamante News'], slugs: ['diamante-news'] },
  { type: 'catalog', names: ['Loja de Exemplo Diamante News'], slugs: ['loja-de-exemplo-diamante-news'] },
  { type: 'links', names: ['Grupos de Exemplo Diamante News'], slugs: ['grupos-de-exemplo-diamante-news'] },
  {
    type: 'news',
    names: ['Blog de Exemplo Diamante News', 'Diamante News Noticias', 'Diamante News Notícias'],
    slugs: ['blog-de-exemplo-diamante-news', 'diamante-news-noticias']
  }
];

function legacyOwnerType(user) {
  const legacy = legacyProfile(user);
  if (!legacy.blogName && !legacy.blogSlug) return null;
  for (const known of KNOWN_LEGACY) {
    if (known.names.includes(legacy.blogName) || known.slugs.includes(legacy.blogSlug)) {
      return known.type;
    }
  }
  return typeOf(user);
}

// Admin: a gaveta daquele tipo; sem gaveta, só usa a identidade antiga
// se ela pertencer àquele tipo — senão abre limpo, sem pegar nada de
// outra loja. Usuário comum: sempre os campos de sempre.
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

function profileView(user, type) {
  const base = user && typeof user.toObject === 'function' ? user.toObject() : { ...(user || {}) };
  const view = { ...base, ...profileOf(user, type) };
  delete view.profiles;
  return view;
}

function writeDrawer(user, type, identity) {
  if (!user.profiles) user.profiles = {};
  user.profiles[type] = pickProfile(identity);
  if (typeof user.markModified === 'function') user.markModified('profiles');
}

function mirrorToLegacy(user, identity) {
  const clean = pickProfile(identity);
  PROFILE_FIELDS.forEach((f) => { user[f] = clean[f]; });
}

// O Salvar do perfil: admin grava na gaveta do tipo aberto e espelha nos
// campos de sempre; usuário comum grava só nos campos de sempre.
// Nenhuma outra gaveta é tocada.
function applyProfile(user, type, identity) {
  const clean = pickProfile(identity);
  mirrorToLegacy(user, clean);
  if (isAdmin(user) && PROFILE_TYPES.includes(type)) {
    writeDrawer(user, type, clean);
  }
  return clean;
}

// Trocar de tipo pelo VIP: carrega a gaveta do tipo novo para o espelho
// (ou formulário limpo, se ela ainda não salvou aquela loja). Antes de
// trocar o espelho, se a identidade antiga ainda não tem gaveta, ela é
// guardada na gaveta da loja à qual pertence — só para não se perder;
// nenhuma gaveta já salva é reescrita.
function switchVipProfile(user, nextType) {
  if (!isAdmin(user) || !PROFILE_TYPES.includes(nextType)) return null;
  const owner = legacyOwnerType(user);
  const legacy = legacyProfile(user);
  if (owner && legacy.blogName && !storedProfile(user, owner)) {
    writeDrawer(user, owner, legacy);
  }
  const next = profileOf(user, nextType);
  mirrorToLegacy(user, next);
  return next;
}

// Slug livre. A colisão só importa entre páginas que dividem o mesmo
// endereço: notícias e catálogo dividem /blog/:slug; links e divulgação
// têm endereço próprio — é o que protege /divulgacao/diamante-news.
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
      const drawerClash = pair.some(
        (t) => c.profiles && c.profiles[t] && c.profiles[t].blogSlug === slug
      );
      if (drawerClash && !(sameAccount && !pair.some(
        (t) => t !== type && c.profiles && c.profiles[t] && c.profiles[t].blogSlug === slug
      ))) {
        clash = true;
        break;
      }
      if (c.blogSlug === slug && !sameAccount) {
        const otherType = typeOf(c);
        const occupies = pair.includes('news') ? true : otherType === type;
        if (occupies) { clash = true; break; }
      }
    }
    if (!clash) return slug;
    i++;
    slug = root + '-' + i;
  }
}

// Acha o dono da página pública deste tipo pelo slug. Usuário comum: só
// no tipo da conta dele. Admin: pela identidade daquele tipo, mesmo
// testando outro tipo no VIP; sem gaveta salva daquele tipo, não mostra
// identidade de outro tipo.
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
  isAdmin,
  legacyProfile,
  legacyOwnerType,
  storedProfile,
  profileOf,
  profileNameOf,
  profileView,
  applyProfile,
  switchVipProfile,
  uniqueProfileSlug,
  findProfileOwner
};

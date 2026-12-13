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

function isAdmin(user) {
  return !!(user && user.role === 'admin');
}

function pickProfile(source) {
  const out = {};
  PROFILE_FIELDS.forEach((f) => { out[f] = (source && source[f]) || ''; });
  return out;
}

// Identidade dos campos de sempre (o perfil único de todo mundo).
function legacyProfile(user) {
  return pickProfile(user);
}

// Identidade guardada só para este tipo (só existe para a admin).
function storedProfile(user, type) {
  if (!isAdmin(user) || !PROFILE_TYPES.includes(type)) return null;
  const p = user.profiles && user.profiles[type];
  if (!p || !p.blogName) return null;
  return pickProfile(p);
}

// Identidade que vale para mostrar/editar o perfil deste tipo.
// Admin: a identidade daquele tipo; se ainda não salvou nenhuma para ele,
// os campos de sempre (é assim que o perfil oficial antigo continua no
// ar e é semeado na primeira edição daquele tipo).
// Usuário comum: sempre os campos de sempre, sem exceção.
function profileOf(user, type) {
  return storedProfile(user, type) || legacyProfile(user);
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

// Grava a identidade: admin grava na gaveta do tipo E espelha nos campos
// de sempre; usuário comum grava só nos campos de sempre.
function applyProfile(user, type, identity) {
  const clean = pickProfile(identity);
  PROFILE_FIELDS.forEach((f) => { user[f] = clean[f]; });
  if (isAdmin(user) && PROFILE_TYPES.includes(type)) {
    if (!user.profiles) user.profiles = {};
    user.profiles[type] = clean;
    if (typeof user.markModified === 'function') user.markModified('profiles');
  }
  return clean;
}

// Ao trocar de tipo pelo VIP: antes de sair do tipo atual, guarda a
// identidade que está nos campos de sempre na gaveta dele (se ainda não
// houver uma), para o exemplo daquele tipo não se perder. Depois espelha
// a identidade do tipo novo (se já existir) nos campos de sempre.
function seedAndMirrorOnVipSwitch(user, nextType) {
  if (!isAdmin(user)) return;
  const current = typeOf(user);
  if (PROFILE_TYPES.includes(current) && user.blogName && !storedProfile(user, current)) {
    if (!user.profiles) user.profiles = {};
    user.profiles[current] = legacyProfile(user);
    if (typeof user.markModified === 'function') user.markModified('profiles');
  }
  const next = storedProfile(user, nextType);
  if (next) PROFILE_FIELDS.forEach((f) => { user[f] = next[f]; });
}

// Slug livre para um perfil: não pode repetir o slug de sempre de outra
// conta, nem o slug de exemplo de nenhum tipo de outra conta, nem o slug
// dos outros tipos da própria admin (catálogo e notícias dividem o
// endereço /blog/...). O slug atual do próprio tipo e o espelho nos
// campos de sempre da própria conta não contam como colisão.
async function uniqueProfileSlug(User, base, selfId, type) {
  const root = slugify(base) || 'item';
  let slug = root;
  let i = 1;
  while (true) {
    const clash = await User.findOne({
      $or: [
        { blogSlug: slug },
        ...PROFILE_TYPES.map((t) => ({ ['profiles.' + t + '.blogSlug']: slug }))
      ]
    }).select('_id blogSlug profiles').lean();
    if (!clash) return slug;
    const sameAccount = selfId && String(clash._id) === String(selfId);
    if (sameAccount) {
      const ownOtherType = PROFILE_TYPES.some(
        (t) => t !== type && clash.profiles && clash.profiles[t] && clash.profiles[t].blogSlug === slug
      );
      if (!ownOtherType) return slug;
    }
    i++;
    slug = root + '-' + i;
  }
}

// Acha o dono da página pública deste tipo pelo slug.
// - Usuário comum: só acha se o slug for o dele E o tipo da conta for
//   este (uma conta, um tipo — como sempre foi).
// - Admin: acha pela identidade daquele tipo (ou pelo perfil de sempre,
//   enquanto ela ainda não salvou a identidade daquele tipo), mesmo que
//   o tipo atual dela no VIP seja outro — os 4 exemplos ficam no ar.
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
  storedProfile,
  profileOf,
  profileNameOf,
  profileView,
  applyProfile,
  seedAndMirrorOnVipSwitch,
  uniqueProfileSlug,
  findProfileOwner
};

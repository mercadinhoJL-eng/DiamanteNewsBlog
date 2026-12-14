const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const Post = require('../models/Post');
const { requireWriter, hasAccess, accessReason } = require('../middleware/auth');
const { CATEGORIES, uniqueSlug, makeSummary, fmtDate } = require('../utils/helpers');
const { getSettings, hasBlockedWord } = require('../utils/robot');
const { parseUrls, cleanUrl, toLocalInput, fromLocalInput } = require('../utils/media');
const { normalizePhone } = require('../utils/whatsapp');
const { getType, typeOf } = require('../utils/types');
const { profileOf, applyProfile, uniqueProfileSlug, EXAMPLE_PROFILES, isAdmin } = require('../utils/profiles');
const { UFS } = require('../utils/address');
const { cleanColor } = require('../utils/colors');

const router = express.Router();

const SETUP_TITLE = 'Configure seu blog';

// Formulário de perfil: mostra a identidade do tipo atual da conta.
// Para a admin (VIP), é a identidade de exemplo DAQUELE tipo; para o
// usuário comum, o perfil único dele, como sempre.
function setupView(req, res, error) {
  const type = typeOf(req.user);
  const t = getType(type);
  let profile = profileOf(req.user, type);
  // Admin em tipo ainda sem gaveta: o formulário já vem com o exemplo
  // DAQUELE tipo (nunca com nome/foto de outro exemplo).
  if (isAdmin(req.user) && !profile.blogName && EXAMPLE_PROFILES[type]) {
    profile = {
      ...profile,
      blogName: EXAMPLE_PROFILES[type].blogName,
      blogBio: EXAMPLE_PROFILES[type].blogBio,
      blogLogo: res.locals.siteUrl + '/icons/icon-512.png'
    };
  }
  return res.render('blog-setup', {
    title: SETUP_TITLE,
    error: error || null,
    profile,
    profileType: type,
    profileTypeName: t ? t.icon + ' ' + t.name : type,
    profilePath: type === 'links' ? '/links/' : type === 'promo' ? '/divulgacao/' : '/blog/'
  });
}

// Painel principal (também mostra login / pendente / configuração)
router.get('/', async (req, res, next) => {
  try {
    if (!req.user) return res.render('login', { title: 'Entrar', mode: 'login', error: null, email: '' });
    if (!hasAccess(req.user)) return res.render('pending', { title: 'Acesso', reason: accessReason(req.user) });
    if (!req.user.blogName) return setupView(req, res, null);
    const posts = await Post.find({ author: req.user._id }).sort({ createdAt: -1 });
    res.render('studio', { title: 'Meu Estúdio', posts, fmtDate, saved: req.query.salvo || '', profile: profileOf(req.user, 'news') });
  } catch (e) { next(e); }
});

// Configurar / editar o blog (nome, logo, papel de parede, WhatsApp, endereço)
router.get('/blog', requireWriter, (req, res) => {
  setupView(req, res, null);
});

router.post('/blog', requireWriter, async (req, res, next) => {
  try {
    const u = req.user;
    const name = String(req.body.blogName || '').trim().slice(0, 50);
    if (name.length < 3) {
      return setupView(req, res, 'O nome do blog precisa ter ao menos 3 letras.');
    }
    const waRaw = String(req.body.contactWhatsapp || '').trim();
    const wa = normalizePhone(waRaw);
    if (waRaw && !wa) {
      return setupView(req, res, 'WhatsApp inválido. Use DDD + número, exemplo: 71999998888');
    }

    // A identidade editada é a do tipo atual da conta. Só a admin tem
    // uma identidade guardada por tipo (exemplos do VIP); o usuário comum
    // grava no perfil único dele. Nenhum campo do formulário escolhe outro
    // tipo: forjar "blogType" ou "profiles[...]" não cria perfil de outro
    // tipo para usuário comum, e para a admin só vale o tipo aberto no VIP.
    const type = typeOf(u);
    const current = profileOf(u, type);
    const b = req.body;
    const uf = String(b.addrState || '').toUpperCase();
    const identity = {
      blogName: name,
      blogSlug: current.blogSlug,
      blogBio: String(b.blogBio || '').trim().slice(0, 500),
      // cores das letras do perfil: só #RRGGBB, senão volta ao padrão do site
      profileNameColor: cleanColor(b.profileNameColor),
      profileTextColor: cleanColor(b.profileTextColor),
      blogLogo: cleanUrl(b.blogLogo),
      blogCover: cleanUrl(b.blogCover),
      blogWallpaper: cleanUrl(b.blogWallpaper),
      contactWhatsapp: wa,
      addrState: UFS.includes(uf) ? uf : '',
      city: String(b.city || '').trim().slice(0, 60),
      addrNeighborhood: String(b.addrNeighborhood || '').trim().slice(0, 60),
      addrStreet: String(b.addrStreet || '').trim().slice(0, 80),
      addrNumber: String(b.addrNumber || '').trim().slice(0, 20),
      addrRef: String(b.addrRef || '').trim().slice(0, 120)
    };
    if (name !== current.blogName || !identity.blogSlug) {
      identity.blogSlug = await uniqueProfileSlug(User, name, u._id, type);
    }
    applyProfile(u, type, identity);
    await u.save();
    res.redirect('/estudio?salvo=perfil');
  } catch (e) { next(e); }
});

function formView(res, post, error) {
  return res.render('post-form', {
    title: post && post._id ? 'Editar matéria' : 'Nova matéria',
    post, categories: CATEGORIES, error, toLocalInput
  });
}

router.get('/novo', requireWriter, (req, res) => {
  if (!req.user.blogName) return res.redirect('/estudio');
  formView(res, null, null);
});

async function loadOwned(req) {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) return null;
  const post = await Post.findById(req.params.id);
  if (!post) return null;
  if (req.user.role === 'admin' || String(post.author) === String(req.user._id)) return post;
  return null;
}

router.get('/editar/:id', requireWriter, async (req, res, next) => {
  try {
    const post = await loadOwned(req);
    if (!post) return res.redirect('/estudio');
    formView(res, post, null);
  } catch (e) { next(e); }
});

router.post('/salvar', requireWriter, async (req, res, next) => {
  try {
    const b = req.body;
    const isAdmin = req.user.role === 'admin';

    let post = null;
    if (b.id) {
      req.params.id = b.id;
      post = await loadOwned(req);
      if (!post) return res.redirect('/estudio');
    }

    const title = String(b.title || '').trim().slice(0, 150);
    const subtitle = String(b.subtitle || '').trim().slice(0, 200);
    const text = String(b.body || '').trim();
    const category = CATEGORIES.includes(b.category) ? b.category : 'Geral';
    const images = parseUrls(b.images, 20);
    const videos = parseUrls(b.videos, 10);
    const audio = cleanUrl(b.audio);
    const wanted = fromLocalInput(b.publishAt);

    if (!title || text.length < 20) {
      const draft = {
        _id: post ? post._id : undefined,
        title, subtitle, category, body: text, images, videos, audio,
        publishAt: wanted
      };
      return formView(res, draft, 'Preencha o título e um texto com pelo menos 20 letras.');
    }

    const settings = await getSettings();
    const now = new Date();
    const future = settings.schedulingEnabled && wanted && wanted > now;
    const publishAt = future ? wanted : post ? (post.publishAt <= now ? post.publishAt : now) : now;

    let status = future ? 'scheduled' : 'published';
    // Robô moderador: segura a matéria para revisão (admin passa direto)
    if (!isAdmin && hasBlockedWord(settings, title, subtitle, text)) status = 'pending';
    if (post && post.status === 'hidden') status = 'hidden';

    if (!post) {
      post = new Post({
        author: req.user._id,
        slug: await uniqueSlug(Post, title, 'slug')
      });
    }
    Object.assign(post, {
      title, subtitle, category, body: text,
      summary: makeSummary(text),
      images, videos, audio,
      status, publishAt, updatedAt: new Date()
    });
    await post.save();

    if (isAdmin && String(post.author) !== String(req.user._id)) return res.redirect('/admin#materias');
    res.redirect('/estudio?salvo=' + status);
  } catch (e) { next(e); }
});

router.post('/excluir/:id', requireWriter, async (req, res, next) => {
  try {
    const post = await loadOwned(req);
    if (post) await Post.deleteOne({ _id: post._id });
    res.redirect(req.user.role === 'admin' && req.get('referer') && req.get('referer').includes('/admin') ? '/admin#materias' : '/estudio');
  } catch (e) { next(e); }
});

module.exports = router;

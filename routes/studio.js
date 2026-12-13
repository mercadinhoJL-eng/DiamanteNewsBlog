const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const Post = require('../models/Post');
const { requireWriter, hasAccess, accessReason } = require('../middleware/auth');
const { CATEGORIES, uniqueSlug, makeSummary, fmtDate } = require('../utils/helpers');
const { getSettings, hasBlockedWord } = require('../utils/robot');
const { parseUrls, cleanUrl, toLocalInput, fromLocalInput } = require('../utils/media');
const { normalizePhone } = require('../utils/whatsapp');
const { getType } = require('../utils/types');
const { UFS } = require('../utils/address');
const { cleanColor } = require('../utils/colors');

const router = express.Router();

const SETUP_TITLE = 'Configure seu blog';

// Painel principal (também mostra login / pendente / configuração)
router.get('/', async (req, res, next) => {
  try {
    if (!req.user) return res.render('login', { title: 'Entrar', mode: 'login', error: null, email: '' });
    if (!hasAccess(req.user)) return res.render('pending', { title: 'Acesso', reason: accessReason(req.user) });
    if (!req.user.blogName) return res.render('blog-setup', { title: SETUP_TITLE, error: null });
    const posts = await Post.find({ author: req.user._id }).sort({ createdAt: -1 });
    res.render('studio', { title: 'Meu Estúdio', posts, fmtDate, saved: req.query.salvo || '' });
  } catch (e) { next(e); }
});

// Configurar / editar o blog (nome, logo, papel de parede, WhatsApp, endereço)
router.get('/blog', requireWriter, (req, res) => {
  res.render('blog-setup', { title: SETUP_TITLE, error: null });
});

router.post('/blog', requireWriter, async (req, res, next) => {
  try {
    const u = req.user;
    const name = String(req.body.blogName || '').trim().slice(0, 50);
    if (name.length < 3) {
      return res.render('blog-setup', { title: SETUP_TITLE, error: 'O nome do blog precisa ter ao menos 3 letras.' });
    }
    const waRaw = String(req.body.contactWhatsapp || '').trim();
    const wa = normalizePhone(waRaw);
    if (waRaw && !wa) {
      return res.render('blog-setup', { title: SETUP_TITLE, error: 'WhatsApp inválido. Use DDD + número, exemplo: 71999998888' });
    }

    if (name !== u.blogName || !u.blogSlug) {
      u.blogSlug = await uniqueSlug(User, name, 'blogSlug', u._id);
    }
    u.blogName = name;
    u.blogBio = String(req.body.blogBio || '').trim().slice(0, 500);
    // cores das letras do perfil: só #RRGGBB, senão volta ao padrão do site
    u.profileNameColor = cleanColor(req.body.profileNameColor);
    u.profileTextColor = cleanColor(req.body.profileTextColor);
    u.blogLogo = cleanUrl(req.body.blogLogo);
    u.blogCover = cleanUrl(req.body.blogCover);
    u.blogWallpaper = cleanUrl(req.body.blogWallpaper);
    u.contactWhatsapp = wa;
    const b = req.body;
    const uf = String(b.addrState || '').toUpperCase();
    u.addrState = UFS.includes(uf) ? uf : '';
    u.city = String(b.city || '').trim().slice(0, 60);
    u.addrNeighborhood = String(b.addrNeighborhood || '').trim().slice(0, 60);
    u.addrStreet = String(b.addrStreet || '').trim().slice(0, 80);
    u.addrNumber = String(b.addrNumber || '').trim().slice(0, 20);
    u.addrRef = String(b.addrRef || '').trim().slice(0, 120);
    // só o dono pode trocar o tipo da própria conta (para testar os módulos)
    // admin pode escolher qualquer tipo, inclusive os ainda desativados para o público
    if (u.role === 'admin' && getType(req.body.blogType)) u.blogType = req.body.blogType;
    await u.save();
    res.redirect('/estudio');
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

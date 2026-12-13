const express = require('express');
const mongoose = require('mongoose');
const Product = require('../models/Product');
const { requireWriter, hasAccess } = require('../middleware/auth');
const { typeOf } = require('../utils/types');
const { profileOf, profileNameOf } = require('../utils/profiles');
const { getSettings, hasBlockedWord } = require('../utils/robot');
const { cleanUrl } = require('../utils/media');
const shop = require('../utils/shop');

const router = express.Router();

function isCatalog(u) {
  return !!(u && profileNameOf(u, 'catalog') && typeOf(u) === 'catalog');
}

function limitOf(u) {
  return u.productLimit > 0 ? u.productLimit : shop.DEFAULT_LIMIT;
}

function toArr(v) {
  return v == null ? [] : Array.isArray(v) ? v : [v];
}

async function loadOwn(req, id) {
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  const p = await Product.findById(id);
  if (!p) return null;
  if (req.user.role === 'admin' || String(p.owner) === String(req.user._id)) return p;
  return null;
}

// Painel do catálogo (no lugar do painel de notícias, só para contas de catálogo)
router.get('/', async (req, res, next) => {
  try {
    const u = req.user;
    if (!u || !hasAccess(u) || !isCatalog(u)) return next();
    const products = await Product.find({ owner: u._id })
      .sort({ createdAt: -1 })
      .select('name priceCents category images available isCombo status reason views clicks')
      .lean();
    const profile = profileOf(u, 'catalog');
    const shareUrl = res.locals.siteUrl + '/blog/' + profile.blogSlug;
    res.render('catalog-studio', {
      title: 'Meu Catálogo',
      products,
      limit: limitOf(u),
      shareUrl,
      shareWa: 'https://wa.me/?text=' + encodeURIComponent('Confira o catálogo de ' + profile.blogName + ': ' + shareUrl),
      profile,
      saved: req.query.salvo || '',
      err: req.query.erro || ''
    });
  } catch (e) { next(e); }
});

// Tudo que começa com /estudio/catalogo exige conta de catálogo
const sub = express.Router();
router.use('/catalogo', requireWriter, (req, res, next) => {
  if (!isCatalog(req.user)) return res.redirect('/estudio');
  next();
}, sub);

async function formView(req, res, p, error) {
  const cats = await Product.distinct('category', { owner: req.user._id });
  const imgs = (p && p.images ? p.images : []).map((i) => ({ url: i.url, caption: i.caption || '' }));
  res.render('product-form', {
    title: p && p._id ? 'Editar produto' : 'Novo produto',
    p,
    imgs,
    categories: cats.filter(Boolean).sort(),
    error,
    maxImages: shop.MAX_IMAGES,
    priceInput: shop.priceInput
  });
}

sub.get('/novo', async (req, res, next) => {
  try {
    const n = await Product.countDocuments({ owner: req.user._id });
    if (n >= limitOf(req.user)) return res.redirect('/estudio?erro=limite');
    await formView(req, res, null, null);
  } catch (e) { next(e); }
});

sub.get('/editar/:id', async (req, res, next) => {
  try {
    const p = await loadOwn(req, req.params.id);
    if (!p) return res.redirect('/estudio');
    await formView(req, res, p, null);
  } catch (e) { next(e); }
});

sub.post('/salvar', async (req, res, next) => {
  try {
    const u = req.user;
    const b = req.body;
    const isAdmin = u.role === 'admin';

    let p = null;
    if (b.id) {
      p = await loadOwn(req, b.id);
      if (!p) return res.redirect('/estudio');
    } else {
      const n = await Product.countDocuments({ owner: u._id });
      if (n >= limitOf(u)) return res.redirect('/estudio?erro=limite');
    }

    const name = String(b.name || '').trim().slice(0, 80);
    const description = String(b.description || '').trim().slice(0, 1500);
    let category = String(b.category || '').trim().slice(0, 40);
    const available = b.available === 'on';
    const isCombo = b.isCombo === 'on';
    if (isCombo && !category) category = 'Combos';

    const urls = toArr(b.imgUrl);
    const caps = toArr(b.imgCap);
    const images = [];
    urls.forEach((x, i) => {
      const c = cleanUrl(x);
      if (c && images.length < shop.MAX_IMAGES) {
        images.push({ url: c, caption: String(caps[i] || '').trim().slice(0, 100) });
      }
    });

    const rawPrice = String(b.price || '').trim();
    let priceCents = null;
    let error = '';
    if (rawPrice) {
      priceCents = shop.parsePrice(rawPrice);
      if (priceCents !== null && Number.isNaN(priceCents)) {
        error = 'Valor inválido. Escreva assim: 25,90 (ou deixe vazio para mostrar "Consulte").';
      } else if (priceCents === 0) {
        priceCents = null;
      }
    }
    if (!name) error = 'Informe o nome do produto.';

    if (error) {
      const draft = {
        _id: p ? p._id : undefined,
        name, description, category, available, isCombo, images,
        priceCents: Number.isNaN(priceCents) ? null : priceCents
      };
      return formView(req, res, draft, error);
    }

    // Robô: só segura para análise, quem decide é o dono do site
    let status = 'published';
    if (p && (p.status === 'hidden' || p.status === 'removed' || p.status === 'pending')) status = p.status;
    if (!isAdmin && status === 'published') {
      const settings = await getSettings();
      if (hasBlockedWord(settings, name, category, description)) status = 'pending';
    }

    if (!p) p = new Product({ owner: u._id });
    Object.assign(p, { name, description, category, priceCents, images, available, isCombo, status, updatedAt: new Date() });
    await p.save();
    res.redirect('/estudio?salvo=' + status);
  } catch (e) { next(e); }
});

// Esgotado / disponível com um toque
sub.post('/disponivel/:id', async (req, res, next) => {
  try {
    const p = await loadOwn(req, req.params.id);
    if (p) {
      p.available = !p.available;
      p.updatedAt = new Date();
      await p.save();
    }
    res.redirect('/estudio#p' + req.params.id);
  } catch (e) { next(e); }
});

sub.post('/excluir/:id', async (req, res, next) => {
  try {
    const p = await loadOwn(req, req.params.id);
    if (p) await Product.deleteOne({ _id: p._id });
    res.redirect('/estudio');
  } catch (e) { next(e); }
});

module.exports = router;

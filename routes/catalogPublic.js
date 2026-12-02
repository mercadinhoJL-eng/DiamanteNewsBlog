const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const Product = require('../models/Product');
const { hasAccess } = require('../middleware/auth');
const { typeOf } = require('../utils/types');
const { waLink } = require('../utils/whatsapp');
const { thumb, price } = require('../utils/shop');

const router = express.Router();

// Vitrine pública: só assume o endereço se a conta for de catálogo; senão passa para o blog de notícias
router.get('/blog/:slug', async (req, res, next) => {
  try {
    const owner = await User.findOne({ blogSlug: req.params.slug });
    if (!owner || typeOf(owner) !== 'catalog' || !hasAccess(owner)) return next();

    const products = await Product.find({ owner: owner._id, status: 'published' })
      .sort({ createdAt: -1 })
      .select('name priceCents category images available')
      .lean();

    const map = new Map();
    products.forEach((p) => {
      const k = p.category || '';
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(p);
    });
    const groups = Array.from(map.entries())
      .map(([name, items]) => ({ name, items }))
      .sort((a, b) => {
        if (!a.name) return 1;
        if (!b.name) return -1;
        return a.name.localeCompare(b.name, 'pt-BR');
      });

    const first = products.find((p) => p.images && p.images[0]);
    const img = owner.blogLogo || (first && first.images[0].url) || '';
    const base = res.locals.siteUrl;
    res.render('catalog-public', {
      title: owner.blogName,
      blog: owner,
      groups,
      total: products.length,
      ogTitle: owner.blogName + ' • Catálogo',
      ogDesc: owner.blogBio || 'Veja os produtos e peça pelo WhatsApp.',
      ogImage: img ? thumb(img, 800) : base + '/icons/icon-512.png',
      ogUrl: base + '/blog/' + owner.blogSlug
    });
  } catch (e) { next(e); }
});

async function loadProduct(req) {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) return null;
  const p = await Product.findById(req.params.id).lean();
  if (!p) return null;
  const owner = await User.findById(p.owner);
  if (!owner) return null;
  const isAdmin = !!(req.user && req.user.role === 'admin');
  if (!isAdmin && (p.status !== 'published' || !hasAccess(owner))) return null;
  return { p, owner, isAdmin };
}

router.get('/p/:id', async (req, res, next) => {
  try {
    const r = await loadProduct(req);
    if (!r) return next();
    const { p, owner, isAdmin } = r;
    const isOwner = !!(req.user && String(req.user._id) === String(owner._id));
    if (!isAdmin && !isOwner) Product.updateOne({ _id: p._id }, { $inc: { views: 1 } }).catch(() => {});

    const others = await Product.find({ owner: owner._id, status: 'published', _id: { $ne: p._id } })
      .sort({ createdAt: -1 })
      .limit(6)
      .select('name priceCents images available')
      .lean();

    const base = res.locals.siteUrl;
    const url = base + '/p/' + p._id;
    const cover = p.images && p.images[0] ? p.images[0].url : owner.blogLogo || '';
    res.render('product', {
      title: p.name,
      p,
      owner,
      others,
      preview: p.status !== 'published' ? p.status : '',
      canOrder: !!owner.contactWhatsapp && p.available,
      shareWa: 'https://wa.me/?text=' + encodeURIComponent(p.name + ' - ' + price(p.priceCents) + '\n' + url),
      ogTitle: p.name + ' • ' + price(p.priceCents),
      ogDesc: (p.description || owner.blogName).replace(/\s+/g, ' ').slice(0, 150),
      ogImage: cover ? thumb(cover, 800) : base + '/icons/icon-512.png',
      ogUrl: url
    });
  } catch (e) { next(e); }
});

// Botão "Pedir pelo WhatsApp": conta o clique e abre a conversa já com a mensagem pronta
router.get('/p/:id/pedir', async (req, res, next) => {
  try {
    const r = await loadProduct(req);
    if (!r) return next();
    const { p, owner } = r;
    const back = '/p/' + p._id;
    if (!owner.contactWhatsapp || !p.available) return res.redirect(back);
    Product.updateOne({ _id: p._id }, { $inc: { clicks: 1 } }).catch(() => {});
    const text =
      'Olá! Vi "' + p.name + '" (' + price(p.priceCents) + ') no seu catálogo do Diamante News e gostaria de fazer um pedido.\n' +
      res.locals.siteUrl + back;
    const link = waLink(owner.contactWhatsapp, text);
    res.redirect(link || back);
  } catch (e) { next(e); }
});

module.exports = router;

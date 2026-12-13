const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const Promo = require('../models/Promo');
const { hasAccess } = require('../middleware/auth');
const { waLink } = require('../utils/whatsapp');
const { thumb, price } = require('../utils/shop');
const { fmtDate, makeStoreShareText } = require('../utils/helpers');
const { addressLine } = require('../utils/address');
const { findProfileOwner, profileView } = require('../utils/profiles');

const router = express.Router();

// Dono da divulgação: usuário comum só no tipo dele; a admin também pelo
// perfil de exemplo de divulgação, mesmo testando outro tipo no VIP.
async function promoOwner(slug) {
  const found = await findProfileOwner(User, 'promo', slug, hasAccess);
  return found ? found.profile : null;
}

// Só anúncio no ar e dentro da validade aparece para o visitante.
// Vencido sai do ar sozinho: não entra na lista nem na página do anúncio.
function notExpiredQuery() {
  return { $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] };
}

// Página pública da pessoa: /divulgacao/:slug
router.get('/divulgacao/:slug', async (req, res, next) => {
  try {
    const owner = await promoOwner(req.params.slug);
    if (!owner) return next();

    const promos = await Promo.find({ owner: owner._id, status: 'published', ...notExpiredQuery() })
      .sort({ createdAt: -1 })
      .select('title description category badge image priceCents expiresAt views clicks')
      .lean();

    const map = new Map();
    promos.forEach((p) => {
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

    const base = res.locals.siteUrl;
    const profileUrl = base + '/divulgacao/' + owner.blogSlug;
    // Compartilhar a loja inteira: título + preço dos 15 anúncios mais
    // recentes; se tiver mais, a lista corta em 15 e avisa "e muito mais".
    const shareItems = promos.slice(0, 15).map((p) => p.title + ' — ' + price(p.priceCents));
    const shareLoja = 'https://wa.me/?text=' + encodeURIComponent(
      makeStoreShareText(owner, profileUrl, shareItems, promos.length > 15, addressLine(owner))
    );
    res.render('promo-public', {
      title: owner.blogName,
      blog: owner,
      groups,
      total: promos.length,
      shareLoja,
      ogTitle: owner.blogName + ' • Divulgação',
      ogDesc: owner.blogBio || 'Veja os anúncios e avisos.',
      ogImage: owner.blogLogo ? thumb(owner.blogLogo, 800) : base + '/icons/icon-512.png',
      ogUrl: profileUrl
    });
  } catch (e) { next(e); }
});

async function loadPromo(req) {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) return null;
  const p = await Promo.findById(req.params.id).lean();
  if (!p) return null;
  const account = await User.findById(p.owner);
  if (!account) return null;
  const owner = profileView(account, 'promo');
  const isAdmin = !!(req.user && req.user.role === 'admin');
  // Dono e admin veem até anúncio fora do ar (pré-visualização); o visitante
  // só vê anúncio publicado e dentro da validade.
  if (!isAdmin && String(req.user && req.user._id) !== String(owner._id)) {
    const expired = p.expiresAt && new Date(p.expiresAt) <= new Date();
    if (p.status !== 'published' || expired || !hasAccess(owner)) return null;
  }
  return { p, owner, isAdmin };
}

// Página do anúncio: endereço estável para compartilhar (/d/:id).
// Se a pessoa editar o anúncio, o link divulgado continua o mesmo.
router.get('/d/:id', async (req, res, next) => {
  try {
    const r = await loadPromo(req);
    if (!r) return next();
    const { p, owner, isAdmin } = r;
    const isOwner = !!(req.user && String(req.user._id) === String(owner._id));
    if (!isAdmin && !isOwner) Promo.updateOne({ _id: p._id }, { $inc: { views: 1 } }).catch(() => {});

    const others = await Promo.find({ owner: owner._id, status: 'published', _id: { $ne: p._id }, ...notExpiredQuery() })
      .sort({ createdAt: -1 })
      .limit(6)
      .select('title priceCents badge image')
      .lean();

    const base = res.locals.siteUrl;
    const url = base + '/d/' + p._id;
    const expired = p.expiresAt && new Date(p.expiresAt) <= new Date();
    const preview = p.status !== 'published' ? p.status : (expired ? 'expirado' : '');
    res.render('promo-detail', {
      title: p.title,
      p,
      owner,
      others,
      preview,
      expired: !!expired,
      canZap: !!owner.contactWhatsapp && !expired && p.status === 'published',
      fmtDate,
      shareWa: 'https://wa.me/?text=' + encodeURIComponent(p.title + ' - ' + price(p.priceCents) + '\n' + url),
      ogTitle: p.title + ' • ' + price(p.priceCents),
      ogDesc: (p.description || owner.blogName).replace(/\s+/g, ' ').slice(0, 150),
      ogImage: p.image ? thumb(p.image, 800) : (owner.blogLogo ? thumb(owner.blogLogo, 800) : base + '/icons/icon-512.png'),
      ogUrl: url
    });
  } catch (e) { next(e); }
});

// "Falar no WhatsApp": conta +1 clique e só então abre a conversa já com
// a mensagem pronta (mesmo padrão do redirecionador /r/:id dos links).
router.get('/d/:id/zap', async (req, res, next) => {
  try {
    const r = await loadPromo(req);
    if (!r) return next();
    const { p, owner } = r;
    const back = '/d/' + p._id;
    const expired = p.expiresAt && new Date(p.expiresAt) <= new Date();
    if (!owner.contactWhatsapp || p.status !== 'published' || expired) return res.redirect(back);
    Promo.updateOne({ _id: p._id }, { $inc: { clicks: 1 } }).catch(() => {});
    const text =
      'Olá! Vi o anúncio "' + p.title + '" (' + price(p.priceCents) + ') no Diamante News e quero falar sobre ele.\n' +
      res.locals.siteUrl + back;
    const link = waLink(owner.contactWhatsapp, text);
    res.redirect(link || back);
  } catch (e) { next(e); }
});

module.exports = router;

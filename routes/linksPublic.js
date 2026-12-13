const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const Link = require('../models/Link');
const { hasAccess } = require('../middleware/auth');
const { typeOf } = require('../utils/types');
const { waLink } = require('../utils/whatsapp');
const { thumb } = require('../utils/shop');
const { makeStoreShareText } = require('../utils/helpers');
const { addressLine } = require('../utils/address');
const { findProfileOwner } = require('../utils/profiles');

const router = express.Router();

// Dono da lista de links: usuário comum só no tipo dele; a admin também
// pelo perfil de exemplo de links, mesmo testando outro tipo no VIP.
async function linksOwner(slug) {
  const found = await findProfileOwner(User, 'links', slug, hasAccess);
  return found ? found.profile : null;
}

// Página pública da pessoa: /links/:slug
router.get('/links/:slug', async (req, res, next) => {
  try {
    const owner = await linksOwner(req.params.slug);
    if (!owner) return next();

    // Links quebrados (convite redefinido, segundo o vigia) não aparecem
    // para o visitante — só o dono vê, no Estúdio, para corrigir.
    const links = await Link.find({ owner: owner._id, status: 'published', checkStatus: { $ne: 'broken' } })
      .sort({ createdAt: -1 })
      .select('title url category description image clicks')
      .lean();

    const map = new Map();
    links.forEach((l) => {
      const k = l.category || '';
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(l);
    });
    const groups = Array.from(map.entries())
      .map(([name, items]) => ({ name, items }))
      .sort((a, b) => {
        if (!a.name) return 1;
        if (!b.name) return -1;
        return a.name.localeCompare(b.name, 'pt-BR');
      });

    const base = res.locals.siteUrl;
    const profileUrl = base + '/links/' + owner.blogSlug;
    // Compartilhar a loja inteira: os nomes dos temas, com a quantidade
    // de grupos em cada um (não os 500 grupos); corta em 15 temas.
    const shareItems = groups.slice(0, 15).map((g) => 'Links de ' + (g.name || 'Outros') + ' (' + g.items.length + ')');
    const shareLoja = 'https://wa.me/?text=' + encodeURIComponent(
      makeStoreShareText(owner, profileUrl, shareItems, groups.length > 15, addressLine(owner))
    );
    res.render('links-public', {
      title: owner.blogName,
      blog: owner,
      groups,
      total: links.length,
      shareLoja,
      ogTitle: owner.blogName + ' • Links',
      ogDesc: owner.blogBio || 'Veja os grupos de WhatsApp.',
      ogImage: owner.blogLogo ? thumb(owner.blogLogo, 800) : base + '/icons/icon-512.png',
      ogUrl: profileUrl
    });
  } catch (e) { next(e); }
});

// Saída para o grupo: conta +1 clique e redireciona.
// O endereço divulgado (/links/:slug e /r/:id) nunca muda,
// mesmo que o dono troque o link do grupo por dentro.
router.get('/r/:id', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return next();
    const l = await Link.findById(req.params.id).lean();
    if (!l || l.status !== 'published' || l.checkStatus === 'broken') return next();
    const account = await User.findById(l.owner);
    if (!account || !hasAccess(account)) return next();
    // Usuário comum: só sai pelo grupo se a conta for de links (como sempre).
    // Admin: o exemplo de links continua valendo em qualquer tipo do VIP.
    if (account.role !== 'admin' && typeOf(account) !== 'links') return next();
    Link.updateOne({ _id: l._id }, { $inc: { clicks: 1 } }).catch(() => {});
    res.redirect(l.url);
  } catch (e) { next(e); }
});

module.exports = router;

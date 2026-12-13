const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const Product = require('../models/Product');
const { hasAccess } = require('../middleware/auth');
const { waLink } = require('../utils/whatsapp');
const { thumb, price } = require('../utils/shop');
const { makeStoreShareText } = require('../utils/helpers');
const { addressLine } = require('../utils/address');
const { findProfileOwner, profileView } = require('../utils/profiles');

const router = express.Router();

// Dono do catálogo: usuário comum só no tipo dele; a admin também pelo
// perfil de exemplo de catálogo, mesmo testando outro tipo no VIP.
// Devolve a conta já com a identidade de catálogo por cima (nome, slug,
// imagens, WhatsApp de contato...), para o resto da rota não mudar.
async function catalogOwner(slug) {
  const found = await findProfileOwner(User, 'catalog', slug, hasAccess);
  return found ? found.profile : null;
}

function clean(s, n) {
  return String(s || '').replace(/[\r\n]+/g, ' ').trim().slice(0, n);
}

// Vitrine pública: só assume o endereço se a conta for de catálogo; senão passa para o blog de notícias
router.get('/blog/:slug', async (req, res, next) => {
  try {
    const owner = await catalogOwner(req.params.slug);
    if (!owner) return next();

    const products = await Product.find({ owner: owner._id, status: 'published' })
      .sort({ createdAt: -1 })
      .select('name priceCents category images available isCombo')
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
        if (a.name === 'Combos') return -1; // combos primeiro
        if (b.name === 'Combos') return 1;
        if (!a.name) return 1;
        if (!b.name) return -1;
        return a.name.localeCompare(b.name, 'pt-BR');
      });

    const first = products.find((p) => p.images && p.images[0]);
    const img = owner.blogLogo || (first && first.images[0].url) || '';
    const base = res.locals.siteUrl;
    const profileUrl = base + '/blog/' + owner.blogSlug;
    // Compartilhar a loja inteira: nome + preço dos 15 produtos mais
    // recentes; se tiver mais, a lista corta em 15 e avisa "e muito mais".
    const shareItems = products.slice(0, 15).map((p) => p.name + ' — ' + price(p.priceCents));
    const shareLoja = 'https://wa.me/?text=' + encodeURIComponent(
      makeStoreShareText(owner, profileUrl, shareItems, products.length > 15, addressLine(owner))
    );
    res.render('catalog-public', {
      title: owner.blogName,
      blog: owner,
      groups,
      total: products.length,
      ordersOn: !!owner.contactWhatsapp,
      shareLoja,
      ogTitle: owner.blogName + ' • Catálogo',
      ogDesc: owner.blogBio || 'Veja os produtos e peça pelo WhatsApp.',
      ogImage: img ? thumb(img, 800) : base + '/icons/icon-512.png',
      ogUrl: profileUrl
    });
  } catch (e) { next(e); }
});

// Dados atualizados dos itens do carrinho (preço e disponibilidade)
router.get('/blog/:slug/itens', async (req, res, next) => {
  try {
    const owner = await catalogOwner(req.params.slug);
    if (!owner) return res.status(404).json([]);
    const ids = String(req.query.ids || '')
      .split(',')
      .filter((x) => mongoose.Types.ObjectId.isValid(x))
      .slice(0, 40);
    const list = await Product.find({ _id: { $in: ids }, owner: owner._id, status: 'published' })
      .select('name priceCents images available')
      .lean();
    res.set('Cache-Control', 'no-store');
    res.json(list.map((p) => ({
      id: String(p._id),
      name: p.name,
      priceCents: p.priceCents,
      available: !!p.available,
      img: p.images && p.images[0] ? thumb(p.images[0].url, 160) : ''
    })));
  } catch (e) { next(e); }
});

// Tela "Meu pedido" (o carrinho fica no celular do cliente)
const ERROS = {
  vazio: 'Seu pedido está vazio ou os produtos ficaram indisponíveis. Confira o carrinho.',
  dados: 'Preencha seu nome e, se for entrega, a rua com número e o bairro.',
  zap: 'Este estabelecimento ainda não cadastrou o WhatsApp para receber pedidos.'
};

router.get('/blog/:slug/pedido', async (req, res, next) => {
  try {
    const owner = await catalogOwner(req.params.slug);
    if (!owner) return next();
    res.render('cart', {
      title: 'Meu pedido • ' + owner.blogName,
      blog: owner,
      ordersOn: !!owner.contactWhatsapp,
      erro: ERROS[req.query.erro] || ''
    });
  } catch (e) { next(e); }
});

// Recebe o pedido, confere os preços no banco e abre o WhatsApp do estabelecimento com tudo pronto
router.post('/blog/:slug/pedido', async (req, res, next) => {
  try {
    const owner = await catalogOwner(req.params.slug);
    if (!owner) return next();
    const back = '/blog/' + owner.blogSlug + '/pedido';
    if (!owner.contactWhatsapp) return res.redirect(back + '?erro=zap');

    const b = req.body;
    let raw = [];
    try { raw = JSON.parse(b.items || '[]'); } catch (e) { raw = []; }
    if (!Array.isArray(raw)) raw = [];

    const wanted = [];
    raw.slice(0, 30).forEach((it) => {
      if (!it || !mongoose.Types.ObjectId.isValid(it.id)) return;
      const q = Math.min(Math.max(parseInt(it.q, 10) || 0, 0), 99);
      if (q) wanted.push({ id: String(it.id), q, n: clean(it.n, 100) });
    });

    const ids = Array.from(new Set(wanted.map((l) => l.id)));
    const prods = await Product.find({ _id: { $in: ids }, owner: owner._id, status: 'published', available: true })
      .select('name priceCents')
      .lean();
    const pm = new Map(prods.map((p) => [String(p._id), p]));
    const lines = wanted.filter((l) => pm.has(l.id));
    if (!lines.length) return res.redirect(back + '?erro=vazio');

    const nome = clean(b.nome, 60);
    const modo = b.modo === 'retirada' ? 'retirada' : 'entrega';
    const rua = clean(b.rua, 90);
    const bairro = clean(b.bairro, 60);
    const ref = clean(b.ref, 100);
    if (nome.length < 2 || (modo === 'entrega' && (!rua || !bairro))) return res.redirect(back + '?erro=dados');

    const pag = ['Pix', 'Dinheiro', 'Cartão'].includes(b.pag) ? b.pag : 'a combinar';
    const troco = clean(b.troco, 20);
    const obs = clean(b.obs, 200);

    let total = 0;
    let unk = false;
    const out = [];
    out.push('🛒 *NOVO PEDIDO* — ' + owner.blogName);
    out.push('');
    out.push('👤 *Cliente:* ' + nome);
    out.push(modo === 'entrega' ? '🛵 *Receber:* Entrega' : '🏪 *Receber:* Retirar no local');
    if (modo === 'entrega') out.push('📍 *Endereço:* ' + rua + ' - ' + bairro + (ref ? ' (' + ref + ')' : ''));
    out.push('');
    out.push('*Itens:*');
    lines.forEach((l) => {
      const p = pm.get(l.id);
      let sub = 'a consultar';
      if (p.priceCents == null) unk = true;
      else { total += p.priceCents * l.q; sub = price(p.priceCents * l.q); }
      out.push('• ' + l.q + 'x ' + p.name + ' — ' + sub);
      if (l.n) out.push('   ↳ ' + l.n);
    });
    out.push('');
    out.push('💰 *Total dos itens:* ' + (total ? price(total) : 'a consultar') + (unk && total ? ' + itens a consultar' : ''));
    if (modo === 'entrega') out.push('🛵 Taxa de entrega: a confirmar');
    out.push('💳 *Pagamento:* ' + pag + (pag === 'Dinheiro' && troco ? ' (troco para ' + troco + ')' : ''));
    if (obs) out.push('📝 *Obs:* ' + obs);
    out.push('');
    out.push('Pedido feito pelo catálogo: ' + res.locals.siteUrl + '/blog/' + owner.blogSlug);
    out.push('Aguardo a confirmação, obrigado! 🙏');

    Product.updateMany({ _id: { $in: Array.from(pm.keys()) } }, { $inc: { clicks: 1 } }).catch(() => {});

    const link = waLink(owner.contactWhatsapp, out.join('\n'));
    res.redirect(link || back + '?erro=zap');
  } catch (e) { next(e); }
});

async function loadProduct(req) {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) return null;
  const p = await Product.findById(req.params.id).lean();
  if (!p) return null;
  const account = await User.findById(p.owner);
  if (!account) return null;
  const isAdmin = !!(req.user && req.user.role === 'admin');
  if (!isAdmin && (p.status !== 'published' || !hasAccess(account))) return null;
  return { p, owner: profileView(account, 'catalog'), isAdmin };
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
      .select('name priceCents images available isCombo')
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

// "Pedir só este": conta o clique e abre a conversa já com a mensagem pronta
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

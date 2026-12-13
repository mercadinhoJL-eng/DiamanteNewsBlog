const express = require('express');
const mongoose = require('mongoose');
const Promo = require('../models/Promo');
const { requireWriter, hasAccess } = require('../middleware/auth');
const { typeOf } = require('../utils/types');
const { profileOf, profileNameOf } = require('../utils/profiles');
const { getSettings, hasBlockedWord } = require('../utils/robot');
const { cleanUrl, toLocalInput, fromLocalInput } = require('../utils/media');
const { fmtDate } = require('../utils/helpers');
const shop = require('../utils/shop');
// A foto manual já sobe para o Cloudinary no navegador (mesmo modelo dos
// links); o reenvio no servidor aqui é só a rede de segurança para uma URL
// que não seja do Cloudinary, igual ao dos links.
const { uploadImageToCloudinary } = require('./linksStudio');

const router = express.Router();

const PROMO_LIMIT = 500; // anúncios por conta (igual aos links)

const PROMO_CATEGORIES = [
  'Ofertas e Promoções',
  'Vagas de Emprego',
  'Eventos',
  'Serviços',
  'Imóveis',
  'Veículos',
  'Político / Liderança / Ações Sociais',
  'Outros'
]; // categorias fixas para escolher — sem digitar

const PROMO_BADGES = [
  'Urgente',
  'Promoção',
  'Vaga',
  'Ação / Comunidade'
]; // selo rápido no card (opcional)

function isPromo(u) {
  return !!(u && profileNameOf(u, 'promo') && typeOf(u) === 'promo');
}

function isCloudinaryUrl(u) {
  return String(u || '').indexOf('res.cloudinary.com') !== -1;
}

// Vencido = tem validade e a data já passou. Anúncio vencido não aparece
// para o público (só o dono vê, no Estúdio, como "Expirado").
function isExpired(p, now) {
  return !!(p && p.expiresAt && new Date(p.expiresAt) <= (now || new Date()));
}

async function loadOwn(req, id) {
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  const p = await Promo.findById(id);
  if (!p) return null;
  if (req.user.role === 'admin' || String(p.owner) === String(req.user._id)) return p;
  return null;
}

// Painel de divulgação (no lugar do painel de notícias, só para contas de divulgação)
router.get('/', async (req, res, next) => {
  try {
    const u = req.user;
    if (!u || !hasAccess(u) || !isPromo(u)) return next();
    const promos = await Promo.find({ owner: u._id })
      .sort({ createdAt: -1 })
      .select('title description category badge image priceCents expiresAt status reason views clicks createdAt')
      .lean();
    const now = new Date();
    const profile = profileOf(u, 'promo');
    const shareUrl = res.locals.siteUrl + '/divulgacao/' + profile.blogSlug;
    res.render('promo-studio', {
      title: 'Minha Divulgação',
      promos,
      limit: PROMO_LIMIT,
      expiredCount: promos.filter((x) => x.status === 'published' && isExpired(x, now)).length,
      isExpired,
      fmtDate,
      shareUrl,
      profile,
      shareWa: 'https://wa.me/?text=' + encodeURIComponent('Confira meus anúncios no Diamante News: ' + shareUrl),
      saved: req.query.salvo || '',
      err: req.query.erro || ''
    });
  } catch (e) { next(e); }
});

// Tudo que começa com /estudio/divulgacao exige conta de divulgação
const sub = express.Router();
router.use('/divulgacao', requireWriter, (req, res, next) => {
  if (!isPromo(req.user)) return res.redirect('/estudio');
  next();
}, sub);

async function formView(req, res, p, error) {
  res.render('promo-form', {
    title: p && p._id ? 'Editar anúncio' : 'Novo anúncio',
    p,
    categories: PROMO_CATEGORIES,
    badges: PROMO_BADGES,
    error,
    toLocalInput,
    priceInput: shop.priceInput,
    cloud: {
      name: process.env.CLOUDINARY_CLOUD_NAME || '',
      preset: process.env.CLOUDINARY_UPLOAD_PRESET || ''
    }
  });
}

sub.get('/novo', async (req, res, next) => {
  try {
    const n = await Promo.countDocuments({ owner: req.user._id });
    if (n >= PROMO_LIMIT) return res.redirect('/estudio?erro=limite');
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
      const n = await Promo.countDocuments({ owner: u._id });
      if (n >= PROMO_LIMIT) return res.redirect('/estudio?erro=limite');
    }

    const title = String(b.title || '').trim().slice(0, 80);
    const rawCategory = String(b.category || '').trim();
    const category = PROMO_CATEGORIES.includes(rawCategory) ? rawCategory : 'Outros';
    const rawBadge = String(b.badge || '').trim();
    const badge = PROMO_BADGES.includes(rawBadge) ? rawBadge : '';
    const description = String(b.description || '').trim().slice(0, 5000); // limite do texto do anúncio (igual ao formulário e ao modelo)
    const rawImage = cleanUrl(b.image);

    // Validade: vazio = sem validade, fica no ar até o dono apagar.
    // Se a pessoa preencher, tem que ser uma data válida.
    let expiresAt = null;
    const rawExpires = String(b.expiresAt || '').trim();
    if (rawExpires) expiresAt = fromLocalInput(rawExpires);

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
    if (!title) error = 'Informe o título do anúncio.';
    else if (rawExpires && !expiresAt) error = 'Data de validade inválida. Escolha uma data e hora, ou deixe vazio para não ter validade.';

    if (error) {
      const draft = {
        _id: p ? p._id : undefined,
        title, description, category, badge, image: rawImage,
        priceCents: Number.isNaN(priceCents) ? null : priceCents,
        expiresAt: rawExpires ? expiresAt : null
      };
      return formView(req, res, draft, error);
    }

    // Foto do anúncio: se já é do Cloudinary, guarda como está; se é outra
    // URL, tenta reenviar para o Cloudinary para virar link permanente.
    // Se não der para enviar, guarda a URL mesmo assim e nunca trava o salvamento.
    let image = rawImage;
    if (image && !isCloudinaryUrl(image)) {
      image = (await uploadImageToCloudinary(image)) || image;
    }

    // Robô: só segura para análise, quem decide é o dono do site
    let status = 'published';
    if (p && (p.status === 'hidden' || p.status === 'removed' || p.status === 'pending')) status = p.status;
    if (!isAdmin && status === 'published') {
      const settings = await getSettings();
      if (hasBlockedWord(settings, title, category, description)) status = 'pending';
    }

    if (!p) p = new Promo({ owner: u._id });
    Object.assign(p, { title, description, category, badge, image, priceCents, expiresAt, status, updatedAt: new Date() });
    await p.save();
    res.redirect('/estudio?salvo=' + status);
  } catch (e) { next(e); }
});

// Renovar / Republicar: anúncio vencido volta ao ar com uma nova validade,
// sem refazer tudo do zero. Só muda a data — o resto do anúncio fica igual
// e a moderação anterior continua valendo (oculto/removido não volta sozinho).
sub.get('/renovar/:id', async (req, res, next) => {
  try {
    const p = await loadOwn(req, req.params.id);
    if (!p) return res.redirect('/estudio');
    if (!isExpired(p)) return res.redirect('/estudio/divulgacao/editar/' + p._id);
    res.render('promo-renew', {
      title: 'Renovar anúncio',
      p,
      toLocalInput,
      fmtDate,
      error: null
    });
  } catch (e) { next(e); }
});

sub.post('/renovar/:id', async (req, res, next) => {
  try {
    const p = await loadOwn(req, req.params.id);
    if (!p) return res.redirect('/estudio');
    if (!isExpired(p)) return res.redirect('/estudio/divulgacao/editar/' + p._id);
    const expiresAt = fromLocalInput(String(req.body.expiresAt || '').trim());
    if (!expiresAt || expiresAt <= new Date()) {
      return res.render('promo-renew', {
        title: 'Renovar anúncio',
        p,
        toLocalInput,
        fmtDate,
        error: 'Escolha uma data de validade no futuro para renovar o anúncio.'
      });
    }
    p.expiresAt = expiresAt;
    p.updatedAt = new Date();
    await p.save();
    res.redirect('/estudio?salvo=renovado');
  } catch (e) { next(e); }
});

sub.post('/excluir/:id', async (req, res, next) => {
  try {
    const p = await loadOwn(req, req.params.id);
    if (p) await Promo.deleteOne({ _id: p._id });
    res.redirect('/estudio');
  } catch (e) { next(e); }
});

// Exportados só para teste local (não são rotas).
router.isExpired = isExpired;
router.PROMO_CATEGORIES = PROMO_CATEGORIES;
router.PROMO_BADGES = PROMO_BADGES;

module.exports = router;

const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Post = require('../models/Post');
const Link = require('../models/Link');
const Promo = require('../models/Promo');
const { requireAdmin } = require('../middleware/auth');
const { getSettings } = require('../utils/robot');
const { fmtDate } = require('../utils/helpers');
const { switchVipProfile, createExampleProfiles, exampleLinks } = require('../utils/profiles');
const { normalizePhone } = require('../utils/whatsapp');
const { TERMS_VERSION, getType } = require('../utils/types');

const router = express.Router();
router.use(requireAdmin);

// Áreas do Painel Master: cada botão da barrinha abre só a sua tela.
// Catálogo e Financeiro são páginas próprias (/admin/catalogo e
// /admin/financeiro) com a mesma barrinha; as outras vivem aqui, via ?aba=.
const ABAS = ['inicio', 'liberacao', 'noticias', 'links', 'divulgacao', 'robo', 'config'];

// Ordem da lista: pendentes, vencendo/vencidos, ativos, bloqueados
function rank(u) {
  if (u.status === 'pending') return 0;
  if (u.status === 'blocked') return 3;
  if (u.left !== null && u.left <= 5) return 1;
  return 2;
}

router.get('/', async (req, res, next) => {
  try {
    const aba = ABAS.includes(req.query.aba) ? req.query.aba : 'inicio';
    const now = new Date();
    const [totalPosts, totalUsers, pendingUsers, pendingPosts, viewsAgg, settings, rawUsers, posts, links, promos] =
      await Promise.all([
        Post.countDocuments(),
        User.countDocuments({ role: 'user' }),
        User.countDocuments({ role: 'user', status: 'pending' }),
        Post.countDocuments({ status: 'pending' }),
        Post.aggregate([{ $group: { _id: null, total: { $sum: '$views' } } }]),
        getSettings(),
        User.find({ role: 'user' }).lean(),
        Post.find().sort({ createdAt: -1 }).limit(100).populate('author', 'blogName email'),
        Link.find().sort({ createdAt: -1 }).limit(100).populate('owner', 'blogName email'),
        Promo.find().sort({ createdAt: -1 }).limit(100).populate('owner', 'blogName email')
      ]);

    const users = rawUsers.map((u) => ({
      ...u,
      left: u.accessUntil ? Math.ceil((new Date(u.accessUntil) - now) / 86400000) : null
    }));
    users.sort(
      (a, b) =>
        rank(a) - rank(b) ||
        (a.left === null ? 99999 : a.left) - (b.left === null ? 99999 : b.left) ||
        new Date(b.createdAt) - new Date(a.createdAt)
    );

    const expiring = users.filter(
      (u) => u.status === 'active' && u.left !== null && u.left <= 5
    ).length;

    res.render('admin', {
      title: 'Painel Master',
      aba,
      stats: {
        totalPosts, totalUsers, pendingUsers, pendingPosts, expiring,
        totalViews: viewsAgg[0] ? viewsAgg[0].total : 0
      },
      settings, users, posts, links, promos, fmtDate, now,
      examples: exampleLinks(req.user),
      ok: String(req.query.ok || ''),
      erro: String(req.query.erro || '')
    });
  } catch (e) { next(e); }
});

// Entrada VIP — só admin (o router já usa requireAdmin).
// Troca o tipo da PRÓPRIA conta da admin para testar os 4 tipos
// (notícias, catálogo, links e divulgação) e abre o Estúdio.
// Os 4 tipos já têm módulo de publicação.
router.post('/testar/:tipo', async (req, res, next) => {
  try {
    const t = getType(String(req.params.tipo || ''));
    if (!t) return res.redirect('/admin');
    const u = req.user;
    // Guarda a identidade do tipo que ela está saindo e garante a gaveta
    // do tipo novo (limpa/exemplo daquele tipo, nunca clone do anterior):
    // cada exemplo fica salvo na sua gaveta, sem gravar por cima.
    await switchVipProfile(User, u, t.key, res.locals.siteUrl);
    u.blogType = t.key;
    if (!u.typeTerms.some((x) => x.kind === t.key)) {
      u.typeTerms.push({ kind: t.key, version: TERMS_VERSION, at: new Date() });
    }
    await u.save();
    res.redirect('/estudio?vip=' + t.key);
  } catch (e) { next(e); }
});

// Botão "Criar as 4 lojas de exemplo" — só admin (requireAdmin no router).
// Um toque cria/completa as 4 identidades de exemplo nas gavetas, sem
// sobrescrever identidade que ela já salvou e sem tocar em conteúdo
// (produtos, anúncios, links, matérias). Apertar de novo só confere.
router.post('/exemplos-criar', async (req, res, next) => {
  try {
    await createExampleProfiles(User, req.user, res.locals.siteUrl);
    await req.user.save();
    res.redirect('/admin?ok=exemplos#exemplos');
  } catch (e) { next(e); }
});

// Controle de acesso do redator
router.post('/usuario/:id', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.redirect('/admin?aba=liberacao');
    const u = await User.findById(req.params.id);
    if (!u || u.role === 'admin') return res.redirect('/admin?aba=liberacao');

    const action = req.body.action;
    const now = new Date();
    let ok = '';

    if (action === 'dias') {
      const d = Math.min(Math.max(parseInt(req.body.days) || 0, 1), 3650);
      const base = u.accessUntil && u.accessUntil > now ? u.accessUntil : now;
      u.accessUntil = new Date(base.getTime() + d * 86400000);
      u.status = 'active';
    } else if (action === 'bloquear') {
      u.status = 'blocked';
    } else if (action === 'desbloquear') {
      u.status = 'active';
    } else if (action === 'sempre') {
      u.status = 'active';
      u.accessUntil = null;
    } else if (action === 'nota') {
      u.adminNote = String(req.body.note || '').slice(0, 300);
    } else if (action === 'senha') {
      const pw = String(req.body.newPassword || '');
      if (pw.length < 6) return res.redirect('/admin?aba=liberacao&erro=senha');
      u.passwordHash = await bcrypt.hash(pw, 10);
      ok = 'senha';
    } else if (action === 'whatsapp') {
      const raw = String(req.body.phone || '').trim();
      const p = normalizePhone(raw);
      if (raw && !p) return res.redirect('/admin?aba=liberacao&erro=zap');
      u.whatsapp = p;
      ok = 'zap';
    } else if (action === 'excluir') {
      await Post.deleteMany({ author: u._id });
      await User.deleteOne({ _id: u._id });
      return res.redirect('/admin?aba=liberacao&ok=excluido');
    }

    await u.save();
    res.redirect('/admin?aba=liberacao' + (ok ? '&ok=' + ok : ''));
  } catch (e) { next(e); }
});

// Controle das matérias
router.post('/materia/:id', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.redirect('/admin?aba=noticias');
    const id = req.params.id;
    const action = req.body.action;

    if (action === 'destacar') await Post.updateOne({ _id: id }, { featured: true });
    else if (action === 'desdestacar') await Post.updateOne({ _id: id }, { featured: false });
    else if (action === 'ocultar') await Post.updateOne({ _id: id }, { status: 'hidden' });
    else if (action === 'aprovar') await Post.updateOne({ _id: id }, { status: 'published' });
    else if (action === 'excluir') await Post.deleteOne({ _id: id });

    res.redirect('/admin?aba=noticias');
  } catch (e) { next(e); }
});

// Controle dos links
router.post('/link/:id', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.redirect('/admin?aba=links');
    const id = req.params.id;
    const action = req.body.action;
    const reason = String(req.body.reason || '').trim().slice(0, 300);

    if (action === 'aprovar') {
      await Link.updateOne({ _id: id }, { status: 'published', reason: '', moderatedAt: new Date() });
    } else if (action === 'ocultar') {
      await Link.updateOne({ _id: id }, { status: 'hidden', reason: reason || 'Ocultado pelo administrador da plataforma.', moderatedAt: new Date() });
    } else if (action === 'excluir') {
      await Link.deleteOne({ _id: id });
    }

    res.redirect('/admin?aba=links');
  } catch (e) { next(e); }
});

// Controle dos anúncios de divulgação
router.post('/promo/:id', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.redirect('/admin?aba=divulgacao');
    const id = req.params.id;
    const action = req.body.action;
    const reason = String(req.body.reason || '').trim().slice(0, 300);

    if (action === 'aprovar') {
      await Promo.updateOne({ _id: id }, { status: 'published', reason: '', moderatedAt: new Date() });
    } else if (action === 'ocultar') {
      await Promo.updateOne({ _id: id }, { status: 'hidden', reason: reason || 'Ocultado pelo administrador da plataforma.', moderatedAt: new Date() });
    } else if (action === 'excluir') {
      await Promo.deleteOne({ _id: id });
    }

    res.redirect('/admin?aba=divulgacao');
  } catch (e) { next(e); }
});

// Configuração do Robô
router.post('/robo', async (req, res, next) => {
  try {
    const s = await getSettings();
    s.trendingEnabled = req.body.trendingEnabled === 'on';
    s.trendingThreshold = Math.max(parseInt(req.body.trendingThreshold) || 50, 1);
    s.moderatorEnabled = req.body.moderatorEnabled === 'on';
    s.schedulingEnabled = req.body.schedulingEnabled === 'on';
    s.blockedWords = String(req.body.blockedWords || '')
      .split(/[\n,;]+/)
      .map((w) => w.trim())
      .filter(Boolean)
      .slice(0, 200);
    await s.save();
    res.redirect('/admin?aba=robo');
  } catch (e) { next(e); }
});

// Configurações do site (WhatsApp de suporte e dados de pagamento)
router.post('/config', async (req, res, next) => {
  try {
    const s = await getSettings();
    const raw = String(req.body.supportWhatsapp || '').trim();
    const p = normalizePhone(raw);
    if (raw && !p) return res.redirect('/admin?aba=config&erro=zap');
    s.supportWhatsapp = p;
    s.pixInfo = String(req.body.pixInfo || '').trim().slice(0, 300);
    await s.save();
    if (req.app.locals.supportCache) req.app.locals.supportCache.at = 0;
    res.redirect('/admin?aba=config&ok=config');
  } catch (e) { next(e); }
});

module.exports = router;

const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const { requireAdmin } = require('../middleware/auth');
const { getExtra, setExtra } = require('../models/Extra');
const { waLink } = require('../utils/whatsapp');

const router = express.Router();
router.use(requireAdmin);

const DAY = 86400000;

const DEFAULTS = {
  dias: 7,
  opcoes: '7, 20, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 365',
  valor: '',
  link: '',
  template:
    'Olá, {nome}! ✅\n\n' +
    'Sua liberação no *Diamante News* foi aprovada.\n\n' +
    '🎁 Acesso de teste: {prazo}\n' +
    '🔗 Entre por aqui: {link}\n\n' +
    'Depois do período de teste, fale com o suporte para renovar seu plano.\n' +
    '💰 Valor do plano: {valor}\n' +
    '📞 Suporte: {suporte}'
};

function fmtDate(d) {
  return new Date(d).toLocaleDateString('pt-BR', { timeZone: 'America/Bahia' });
}

function fmtPhone(p) {
  p = String(p || '');
  if (p.length >= 12 && p.startsWith('55')) {
    const ddd = p.slice(2, 4);
    const n = p.slice(4);
    return '(' + ddd + ') ' + (n.length === 9 ? n.slice(0, 5) + '-' + n.slice(5) : n.slice(0, 4) + '-' + n.slice(4));
  }
  return p ? '+' + p : '';
}

function daysLeft(u) {
  if (!u.accessUntil) return null;
  return Math.max(0, Math.ceil((new Date(u.accessUntil) - Date.now()) / DAY));
}

function prazoText(u) {
  const left = daysLeft(u);
  if (left === null) return 'sem data limite';
  return left + (left === 1 ? ' dia' : ' dias') + ' (até ' + fmtDate(u.accessUntil) + ')';
}

// "7, 20, 30" -> [7, 20, 30] (de 1 a 730 dias, sem repetir)
function parseOpcoes(txt) {
  const seen = new Set();
  String(txt || '').split(/[^\d]+/).forEach((x) => {
    const n = parseInt(x, 10);
    if (n >= 1 && n <= 730) seen.add(n);
  });
  const arr = Array.from(seen).sort((a, b) => a - b);
  return arr.length ? arr : [7, 20, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 365];
}

function fill(tpl, vars) {
  return String(tpl).replace(/\{(\w+)\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(vars, k) ? vars[k] : m));
}

function buildMsg(u, cfg, res) {
  const left = daysLeft(u);
  return fill(cfg.template || DEFAULTS.template, {
    nome: u.blogName || String(u.email || '').split('@')[0],
    prazo: prazoText(u),
    dias: left === null ? '' : String(left),
    link: cfg.link || res.locals.siteUrl + '/estudio',
    valor: cfg.valor || 'a combinar com o suporte',
    suporte: fmtPhone(res.locals.supportPhone) || 'este mesmo número'
  });
}

const FLASH = {
  ok: 'Liberado! (sem WhatsApp válido cadastrado, então a mensagem não foi aberta.)',
  cfg: 'Mensagem salva.',
  blocked: 'Essa conta está bloqueada. Desbloqueie no Painel antes de liberar.'
};

router.get('/', async (req, res, next) => {
  try {
    const cfg = await getExtra('liberacao', DEFAULTS);
    const raw = await User.find({ role: 'user' }).sort({ createdAt: -1 }).limit(150).lean();
    const now = Date.now();

    const rank = { pending: 0, expired: 1, active: 2, blocked: 3 };
    const users = raw.map((u) => {
      let state = u.status;
      if (u.status === 'active' && u.accessUntil && new Date(u.accessUntil) < now) state = 'expired';
      const label = {
        pending: '⏳ Aguardando liberação',
        active: '✅ Liberado',
        expired: '⌛ Acesso vencido',
        blocked: '⛔ Bloqueado'
      }[state];
      const msg = state === 'active' || state === 'expired' ? buildMsg(u, cfg, res) : '';
      return {
        id: String(u._id),
        email: u.email,
        blogName: u.blogName,
        whatsapp: u.whatsapp,
        created: fmtDate(u.createdAt),
        state,
        label,
        prazo: state === 'pending' ? '—' : prazoText(u),
        msg,
        wa: msg ? waLink(u.whatsapp, msg) : ''
      };
    });
    users.sort((a, b) => rank[a.state] - rank[b.state]);

    res.render('admin-liberacoes', {
      title: 'Liberações',
      cfg,
      opcoes: parseOpcoes(cfg.opcoes),
      users,
      flash: FLASH[req.query.m] || ''
    });
  } catch (e) { next(e); }
});

// Libera (ou renova) e já abre o WhatsApp da pessoa com a mensagem pronta
router.post('/:id/liberar', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.redirect('/admin/liberacoes');
    const u = await User.findById(req.params.id);
    if (!u || u.role === 'admin') return res.redirect('/admin/liberacoes');
    if (u.status === 'blocked') return res.redirect('/admin/liberacoes?m=blocked');

    // dias: o que foi digitado no campo "outro" vale mais que a lista
    const custom = parseInt(req.body.custom, 10);
    const sel = custom >= 1 ? String(Math.min(custom, 730)) : String(req.body.dias || '');
    if (sel === 'sem') {
      u.accessUntil = null;
    } else {
      const d = Math.min(Math.max(parseInt(sel, 10) || 0, 1), 730);
      // "somar" soma aos dias que ainda restam; o padrão conta a partir de hoje
      const still = u.status === 'active' && u.accessUntil && new Date(u.accessUntil) > new Date();
      const base = req.body.modo === 'somar' && still ? new Date(u.accessUntil) : new Date();
      u.accessUntil = new Date(base.getTime() + d * DAY);
    }
    u.status = 'active';
    await u.save();

    const cfg = await getExtra('liberacao', DEFAULTS);
    const link = waLink(u.whatsapp, buildMsg(u, cfg, res));
    if (link) return res.redirect(link);
    res.redirect('/admin/liberacoes?m=ok');
  } catch (e) { next(e); }
});

router.post('/config', async (req, res, next) => {
  try {
    const b = req.body;
    const link = String(b.link || '').trim().slice(0, 200);
    await setExtra('liberacao', {
      dias: Math.min(Math.max(parseInt(b.dias, 10) || 7, 1), 730),
      opcoes: parseOpcoes(b.opcoes).join(', '),
      valor: String(b.valor || '').trim().slice(0, 100),
      link: /^https?:\/\//i.test(link) ? link : '',
      template: String(b.template || '').trim().slice(0, 2000) || DEFAULTS.template
    });
    res.redirect('/admin/liberacoes?m=cfg');
  } catch (e) { next(e); }
});

module.exports = router;

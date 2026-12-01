const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const Payment = require('../models/Payment');
const { requireAdmin } = require('../middleware/auth');
const { fmtDate } = require('../utils/helpers');
const { parseMoney, brl } = require('../utils/money');

const router = express.Router();
router.use(requireAdmin);

const METHODS = ['Pix', 'Dinheiro', 'Cartão', 'Outro'];

router.get('/', async (req, res, next) => {
  try {
    const [users, payments, byMonth, totals] = await Promise.all([
      User.find({ role: 'user' }).sort({ createdAt: -1 }).select('email blogName status').lean(),
      Payment.find().sort({ paidAt: -1 }).limit(50).lean(),
      Payment.aggregate([
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m', date: '$paidAt', timezone: 'America/Bahia' } },
            total: { $sum: '$amountCents' },
            n: { $sum: 1 }
          }
        },
        { $sort: { _id: -1 } },
        { $limit: 6 }
      ]),
      Payment.aggregate([{ $group: { _id: null, total: { $sum: '$amountCents' }, n: { $sum: 1 } } }])
    ]);

    const monthKey = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bahia' }).slice(0, 7);
    const cur = byMonth.find((m) => m._id === monthKey);

    res.render('financeiro', {
      title: 'Financeiro',
      users, payments, byMonth, methods: METHODS,
      month: { total: cur ? cur.total : 0, n: cur ? cur.n : 0 },
      all: { total: totals[0] ? totals[0].total : 0, n: totals[0] ? totals[0].n : 0 },
      fmtDate, brl,
      ok: String(req.query.ok || ''),
      erro: String(req.query.erro || '')
    });
  } catch (e) { next(e); }
});

// Registrar pagamento: grava no histórico e já libera/renova o acesso
router.post('/pagamento', async (req, res, next) => {
  try {
    const id = String(req.body.userId || '');
    if (!mongoose.Types.ObjectId.isValid(id)) return res.redirect('/admin/financeiro?erro=redator');
    const u = await User.findById(id);
    if (!u || u.role === 'admin') return res.redirect('/admin/financeiro?erro=redator');

    const cents = parseMoney(req.body.amount);
    if (!cents) return res.redirect('/admin/financeiro?erro=valor');

    const days = Math.min(Math.max(parseInt(req.body.days) || 30, 1), 3650);
    const method = METHODS.includes(req.body.method) ? req.body.method : 'Outro';
    const note = String(req.body.note || '').trim().slice(0, 200);

    const now = new Date();
    const base = u.accessUntil && u.accessUntil > now ? u.accessUntil : now;
    u.accessUntil = new Date(base.getTime() + days * 86400000);
    u.status = 'active';
    await u.save();

    await Payment.create({
      user: u._id,
      label: u.blogName || u.email,
      amountCents: cents,
      days, method, note,
      paidAt: now
    });
    res.redirect('/admin/financeiro?ok=pago');
  } catch (e) { next(e); }
});

// Excluir um lançamento (não tira os dias de acesso que já foram liberados)
router.post('/excluir/:id', async (req, res, next) => {
  try {
    if (mongoose.Types.ObjectId.isValid(req.params.id)) {
      await Payment.deleteOne({ _id: req.params.id });
    }
    res.redirect('/admin/financeiro?ok=excluido');
  } catch (e) { next(e); }
});

module.exports = router;

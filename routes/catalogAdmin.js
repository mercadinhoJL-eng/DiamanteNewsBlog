const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const Product = require('../models/Product');
const { requireAdmin } = require('../middleware/auth');
const shop = require('../utils/shop');

const router = express.Router();
router.use(requireAdmin);

const FILTERS = ['pending', 'published', 'hidden', 'removed', 'all'];

router.get('/', async (req, res, next) => {
  try {
    const s = FILTERS.includes(req.query.s) ? req.query.s : 'pending';

    const byStatus = await Product.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]);
    const counts = { pending: 0, published: 0, hidden: 0, removed: 0 };
    byStatus.forEach((r) => { counts[r._id] = r.n; });
    counts.all = counts.pending + counts.published + counts.hidden + counts.removed;

    const q = s === 'all' ? {} : { status: s };
    const products = await Product.find(q)
      .sort({ createdAt: -1 })
      .limit(100)
      .populate('owner', 'email blogName blogSlug whatsapp')
      .lean();

    const accounts = await User.find({ blogType: 'catalog' })
      .select('email blogName productLimit')
      .sort({ blogName: 1 })
      .lean();
    const perOwner = await Product.aggregate([{ $group: { _id: '$owner', n: { $sum: 1 } } }]);
    const nOf = {};
    perOwner.forEach((r) => { nOf[String(r._id)] = r.n; });

    res.render('admin-catalogo', {
      title: 'Moderação do catálogo',
      s, counts, products, accounts, nOf,
      defaultLimit: shop.DEFAULT_LIMIT,
      msg: req.query.m || ''
    });
  } catch (e) { next(e); }
});

router.post('/conta/:uid/limite', async (req, res, next) => {
  try {
    if (mongoose.Types.ObjectId.isValid(req.params.uid)) {
      const n = Math.min(Math.max(parseInt(req.body.limite, 10) || 0, 0), 5000);
      await User.updateOne({ _id: req.params.uid }, { $set: { productLimit: n } });
    }
    res.redirect('/admin/catalogo?m=limite#contas');
  } catch (e) { next(e); }
});

router.post('/:id/acao', async (req, res, next) => {
  try {
    const s = FILTERS.includes(req.body.s) ? req.body.s : 'pending';
    const back = '/admin/catalogo?s=' + s;
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.redirect(back);
    const p = await Product.findById(req.params.id);
    if (!p) return res.redirect(back);

    const reason = String(req.body.reason || '').trim().slice(0, 300);
    const action = req.body.action;

    if (action === 'aprovar') {
      p.status = 'published'; p.reason = ''; p.moderatedAt = new Date();
      await p.save();
    } else if (action === 'ocultar') {
      p.status = 'hidden';
      p.reason = reason || 'Ocultado pelo administrador da plataforma.';
      p.moderatedAt = new Date();
      await p.save();
    } else if (action === 'remover') {
      p.status = 'removed';
      p.reason = reason || 'Removido pelo administrador da plataforma por descumprir as regras.';
      p.moderatedAt = new Date();
      await p.save();
    } else if (action === 'excluir') {
      await Product.deleteOne({ _id: p._id });
    }
    res.redirect(back + '&m=ok');
  } catch (e) { next(e); }
});

module.exports = router;

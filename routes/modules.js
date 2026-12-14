// Ponto único onde os módulos novos (catálogo, links, divulgação) são ligados ao site.
// Este arquivo é carregado ANTES das rotas antigas.
const express = require('express');
const { getType } = require('../utils/types');
const { thumb, price } = require('../utils/shop');
const { UFS, addressLine, mapsLink } = require('../utils/address');

const router = express.Router();

// Ajudantes disponíveis em todas as telas
router.use((req, res, next) => {
  res.locals.thumb = thumb;
  res.locals.price = price;
  res.locals.UFS = UFS;
  res.locals.addressLine = addressLine;
  res.locals.mapsLink = mapsLink;
  next();
});

// Regras de cada tipo de conta: /termos/news, /termos/catalog ...
router.get('/termos/:tipo', (req, res, next) => {
  const t = getType(req.params.tipo);
  if (!t) return next();
  res.render('termos-tipo', { title: 'Regras: ' + t.name, t });
});

// Estúdio: escolha do tipo, depois o painel de cada tipo
router.use('/estudio', require('./studioTypes'));
router.use('/estudio', require('./catalogStudio'));
router.use('/estudio', require('./linksStudio'));
router.use('/estudio', require('./promoStudio'));

// Catálogo público: /blog/:slug (só contas de catálogo) e /p/:id
router.use(require('./catalogPublic'));

// Lista pública de links: /links/:slug e saída /r/:id
router.use(require('./linksPublic'));

// Divulgação pública: /divulgacao/:slug, anúncio /d/:id e saída /d/:id/zap
router.use(require('./promoPublic'));

// Robozinha com IA: POST /api/robo (visitante e conta)
router.use('/api', require('./robo'));

// Painel do dono
router.use('/admin/liberacoes', require('./liberacoes'));
router.use('/admin/catalogo', require('./catalogAdmin'));

module.exports = router;

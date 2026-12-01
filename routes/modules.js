// Ponto único onde os módulos novos (catálogo, links, divulgação) são ligados ao site.
// Este arquivo é carregado ANTES das rotas antigas.
const express = require('express');
const { getType } = require('../utils/types');

const router = express.Router();

// Regras de cada tipo de conta: /termos/news, /termos/catalog ...
router.get('/termos/:tipo', (req, res, next) => {
  const t = getType(req.params.tipo);
  if (!t) return next();
  res.render('termos-tipo', { title: 'Regras: ' + t.name, t });
});

router.use('/estudio', require('./studioTypes'));

module.exports = router;

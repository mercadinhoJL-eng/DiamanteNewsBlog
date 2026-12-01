const express = require('express');
const { hasAccess } = require('../middleware/auth');
const { TYPES, TERMS_VERSION, isEnabled, typeOf } = require('../utils/types');

const router = express.Router();

function chooseView(res, error) {
  return res.render('choose-type', {
    title: 'Escolha o tipo da sua conta',
    types: TYPES,
    error: error || null
  });
}

// Redator liberado que ainda não escolheu o tipo da conta
function needsType(u) {
  return !!(u && u.role !== 'admin' && hasAccess(u) && !u.blogType && !u.blogName);
}

// Tela de escolha do tipo (no lugar do Estúdio, só no primeiro acesso)
router.get('/', (req, res, next) => {
  if (needsType(req.user)) return chooseView(res);
  next();
});

router.post('/tipo', async (req, res, next) => {
  try {
    const u = req.user;
    if (!needsType(u)) return res.redirect('/estudio');
    const key = String(req.body.type || '');
    if (!isEnabled(key)) return chooseView(res, 'Escolha um dos tipos disponíveis.');
    if (req.body.terms !== 'on') {
      return chooseView(res, 'Para continuar, aceite os Termos de Uso e as regras do tipo escolhido.');
    }
    u.blogType = key;
    u.typeTerms.push({ kind: key, version: TERMS_VERSION, at: new Date() });
    await u.save();
    res.redirect('/estudio');
  } catch (e) { next(e); }
});

// Quem ainda não escolheu o tipo não pula direto para a configuração do blog
router.use('/blog', (req, res, next) => {
  if (needsType(req.user)) return res.redirect('/estudio');
  next();
});

// Telas de notícias só para contas de notícias (o dono pode usar sempre)
router.use(['/novo', '/editar', '/salvar', '/excluir'], (req, res, next) => {
  const u = req.user;
  if (u && u.role !== 'admin' && hasAccess(u) && typeOf(u) !== 'news') return res.redirect('/estudio');
  next();
});

module.exports = router;

const express = require('express');
const mongoose = require('mongoose');
const Link = require('../models/Link');
const { requireWriter, hasAccess } = require('../middleware/auth');
const { typeOf } = require('../utils/types');
const { getSettings, hasBlockedWord } = require('../utils/robot');
const { cleanUrl } = require('../utils/media');

const router = express.Router();

const LINK_LIMIT = 500; // links por conta

const LINK_CATEGORIES = [
  'Amizade',
  'Amor e Romance',
  'Animais e Pets',
  'Bazar e Desapego',
  'Carros e Motos',
  'Cidades',
  'Compra e Venda',
  'Comunidade e Bairro',
  'Concursos',
  'Desenhos e Animes',
  'Divulgação',
  'Educação',
  'Emagrecimento e Perda de Peso',
  'Esportes',
  'Eventos',
  'Fãs',
  'Figurinhas e Stickers',
  'Filmes e Séries',
  'Frases e Mensagens',
  'Futebol',
  'Games e Jogos',
  'Ganhar Dinheiro',
  'Gastronomia e Delivery',
  'Imobiliária',
  'Investimentos e Finanças',
  'Maternidade e Família',
  'Memes, Engraçados e Zoeira',
  'Moda e Beleza',
  'Música',
  'Namoro',
  'Negócios & Empreendedorismo',
  'Notícias',
  'Ofertas e Promoções',
  'Outros',
  'Política',
  'Profissões',
  'Receitas',
  'Redes Sociais',
  'Religião',
  'Saúde e Bem-Estar',
  'Tecnologia',
  'TV',
  'Vagas de Empregos',
  'Viagem e Turismo',
  'Vídeos',
]; // categorias fixas para escolher — sem digitar

function isLinks(u) {
  return !!(u && u.blogName && typeOf(u) === 'links');
}

// Só vale link de grupo de WhatsApp
function isWhatsappGroupUrl(raw) {
  const u = cleanUrl(raw);
  if (!u) return '';
  if (!/^https:\/\/(chat\.whatsapp\.com|wa\.me|whatsapp\.com)\/\S+$/i.test(u)) return '';
  return u;
}

async function loadOwn(req, id) {
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  const l = await Link.findById(id);
  if (!l) return null;
  if (req.user.role === 'admin' || String(l.owner) === String(req.user._id)) return l;
  return null;
}

// Painel de links (no lugar do painel de notícias, só para contas de links)
router.get('/', async (req, res, next) => {
  try {
    const u = req.user;
    if (!u || !hasAccess(u) || !isLinks(u)) return next();
    const links = await Link.find({ owner: u._id })
      .sort({ createdAt: -1 })
      .select('title url category description status reason clicks createdAt')
      .lean();
    const shareUrl = res.locals.siteUrl + '/links/' + u.blogSlug;
    res.render('links-studio', {
      title: 'Meus Links',
      links,
      limit: LINK_LIMIT,
      shareUrl,
      shareWa: 'https://wa.me/?text=' + encodeURIComponent('Confira meus grupos no Diamante News: ' + shareUrl),
      saved: req.query.salvo || '',
      err: req.query.erro || ''
    });
  } catch (e) { next(e); }
});

// Tudo que começa com /estudio/links exige conta de links
const sub = express.Router();
router.use('/links', requireWriter, (req, res, next) => {
  if (!isLinks(req.user)) return res.redirect('/estudio');
  next();
}, sub);

async function formView(req, res, l, error) {
  res.render('link-form', {
    title: l && l._id ? 'Editar link' : 'Novo link',
    l,
    categories: LINK_CATEGORIES,
    error
  });
}

sub.get('/novo', async (req, res, next) => {
  try {
    const n = await Link.countDocuments({ owner: req.user._id });
    if (n >= LINK_LIMIT) return res.redirect('/estudio?erro=limite');
    await formView(req, res, null, null);
  } catch (e) { next(e); }
});

sub.get('/editar/:id', async (req, res, next) => {
  try {
    const l = await loadOwn(req, req.params.id);
    if (!l) return res.redirect('/estudio');
    await formView(req, res, l, null);
  } catch (e) { next(e); }
});

sub.post('/salvar', async (req, res, next) => {
  try {
    const u = req.user;
    const b = req.body;
    const isAdmin = u.role === 'admin';

    let l = null;
    if (b.id) {
      l = await loadOwn(req, b.id);
      if (!l) return res.redirect('/estudio');
    } else {
      const n = await Link.countDocuments({ owner: u._id });
      if (n >= LINK_LIMIT) return res.redirect('/estudio?erro=limite');
    }

    const title = String(b.title || '').trim().slice(0, 80);
    const rawCategory = String(b.category || '').trim();
    const category = LINK_CATEGORIES.includes(rawCategory) ? rawCategory : 'Outros';
    const description = String(b.description || '').trim().slice(0, 500);
    const url = isWhatsappGroupUrl(b.url);

    let error = '';
    if (!title) error = 'Informe o título do grupo.';
    else if (!url) error = 'Cole um link de grupo de WhatsApp válido (chat.whatsapp.com, wa.me ou whatsapp.com).';

    if (error) {
      const draft = {
        _id: l ? l._id : undefined,
        title, url: String(b.url || '').trim().slice(0, 500), category, description
      };
      return formView(req, res, draft, error);
    }

    // Robô: só segura para análise, quem decide é o dono do site
    let status = 'published';
    if (l && (l.status === 'hidden' || l.status === 'removed' || l.status === 'pending')) status = l.status;
    if (!isAdmin && status === 'published') {
      const settings = await getSettings();
      if (hasBlockedWord(settings, title, category, description)) status = 'pending';
    }

    if (!l) l = new Link({ owner: u._id });
    Object.assign(l, { title, url, category, description, status, updatedAt: new Date() });
    await l.save();
    res.redirect('/estudio?salvo=' + status);
  } catch (e) { next(e); }
});

sub.post('/excluir/:id', async (req, res, next) => {
  try {
    const l = await loadOwn(req, req.params.id);
    if (l) await Link.deleteOne({ _id: l._id });
    res.redirect('/estudio');
  } catch (e) { next(e); }
});

module.exports = router;

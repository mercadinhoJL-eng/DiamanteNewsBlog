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

// Só convite de grupo tem prévia com nome: wa.me é número pessoal, não tem nome de grupo.
function isInviteUrl(raw) {
  const u = cleanUrl(raw);
  if (!u) return '';
  if (!/^https:\/\/(chat\.whatsapp\.com|whatsapp\.com)\/\S+$/i.test(u)) return '';
  return u;
}

function decodeEntities(s) {
  return String(s || '')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .trim();
}

// Lê nome, descrição e foto da prévia pública do convite (og:title, og:description, og:image).
// O próprio WhatsApp publica essa prévia na página do convite. Sem dependência nova.
// Devolve { name, description, image } — vazios quando a página não traz a prévia.
function extractInviteMeta(html) {
  const out = { name: '', description: '', image: '' };
  const head = String(html || '').slice(0, 300000); // só o começo basta e limita a resposta
  const props = [['og:title', 'name'], ['og:description', 'description'], ['og:image', 'image']];
  for (const [prop, key] of props) {
    const m = head.match(new RegExp('<meta[^>]+(?:property|name)=["\']' + prop + '["\'][^>]+content=["\']([^"\']+)["\']', 'i'))
      || head.match(new RegExp('<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:property|name)=["\']' + prop + '["\']', 'i'));
    if (m) out[key] = decodeEntities(m[1]).slice(0, 500);
  }
  return out;
}

function isCloudinaryUrl(u) {
  return String(u || '').indexOf('res.cloudinary.com') !== -1;
}

// Baixa a foto da prévia do WhatsApp e reenvia para o Cloudinary (upload
// sem assinatura, mesmo modelo do catálogo: CLOUDINARY_CLOUD_NAME +
// CLOUDINARY_UPLOAD_PRESET, já nas variáveis do Render). Devolve a URL
// permanente do Cloudinary ou '' se não der para enviar (sem Cloudinary
// configurado, download falhou, não é imagem ou é grande demais).
// Nunca joga erro para cima: quem chama usa o fallback (a URL do WhatsApp).
async function uploadImageToCloudinary(imageUrl) {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME || '';
  const preset = process.env.CLOUDINARY_UPLOAD_PRESET || '';
  if (!cloud || !preset) return '';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const r = await fetch(imageUrl, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36' }
    });
    if (!r.ok) return '';
    const type = String(r.headers.get('content-type') || '');
    if (type.indexOf('image/') !== 0) return '';
    const len = Number(r.headers.get('content-length') || 0);
    if (len && len > 5 * 1024 * 1024) return '';
    const buf = Buffer.from(await r.arrayBuffer());
    if (!buf.length || buf.length > 5 * 1024 * 1024) return '';
    const fd = new FormData();
    fd.append('file', new Blob([buf], { type: type.split(';')[0] || 'image/jpeg' }), 'foto.jpg');
    fd.append('upload_preset', preset);
    const ctrl2 = new AbortController();
    const timer2 = setTimeout(() => ctrl2.abort(), 15000);
    try {
      const up = await fetch('https://api.cloudinary.com/v1_1/' + cloud + '/image/upload', {
        method: 'POST', signal: ctrl2.signal, body: fd
      });
      const j = await up.json().catch(() => null);
      return (j && (j.secure_url || j.url)) || '';
    } finally {
      clearTimeout(timer2);
    }
  } catch (e) {
    return '';
  } finally {
    clearTimeout(timer);
  }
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
      .select('title url category description image status reason clicks createdAt')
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

// Prévia do convite: GET /estudio/links/previa?url=https://chat.whatsapp.com/...
// Abre a página pública do convite e devolve nome, descrição e foto do grupo.
// Nunca inventa um nome: se o WhatsApp bloquear a leitura, o convite estiver
// expirado/revogado ou a página não trouxer prévia, devolve { ok: false } e o
// nome fica para a pessoa digitar. Só busca os dois hosts de convite, https apenas.
sub.get('/previa', async (req, res) => {
  const u = isInviteUrl(req.query.url);
  if (!u) return res.json({ ok: false });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(u, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'pt-BR,pt;q=0.9'
      }
    });
    if (!r.ok) return res.json({ ok: false });
    const len = Number(r.headers.get('content-length') || 0);
    if (len && len > 1000000) return res.json({ ok: false });
    const html = await r.text();
    const meta = extractInviteMeta(html);
    if (!meta.name) return res.json({ ok: false });
    // A foto da prévia já sobe para o Cloudinary aqui, na hora, para a
    // pessoa ver o link do Cloudinary antes de salvar. Se o upload falhar,
    // a foto continua sendo a URL do WhatsApp (fallback) e o nome volta
    // normalmente — a prévia nunca trava por causa da foto.
    let image = meta.image || '';
    let imageSource = '';
    if (image) {
      const up = await uploadImageToCloudinary(image);
      if (up) { image = up; imageSource = 'cloudinary'; }
      else { imageSource = 'whatsapp'; }
    }
    return res.json({ ok: true, name: meta.name, description: meta.description, image, imageSource });
  } catch (e) {
    return res.json({ ok: false });
  } finally {
    clearTimeout(timer);
  }
});

async function formView(req, res, l, error) {
  res.render('link-form', {
    title: l && l._id ? 'Editar link' : 'Novo link',
    l,
    categories: LINK_CATEGORIES,
    error,
    cloud: {
      name: process.env.CLOUDINARY_CLOUD_NAME || '',
      preset: process.env.CLOUDINARY_UPLOAD_PRESET || ''
    }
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
    const rawImage = cleanUrl(b.image);

    let error = '';
    if (!title) error = 'Informe o título do grupo.';
    else if (!url) error = 'Cole um link de grupo de WhatsApp válido (chat.whatsapp.com, wa.me ou whatsapp.com).';

    if (error) {
      const draft = {
        _id: l ? l._id : undefined,
        title, url: String(b.url || '').trim().slice(0, 500), category, description, image: rawImage
      };
      return formView(req, res, draft, error);
    }

    // Foto do grupo: se já é do Cloudinary, guarda como está; se é da prévia
    // do WhatsApp, baixa e reenvia para o Cloudinary para virar link
    // permanente. Se não der para enviar, guarda a URL do WhatsApp mesmo
    // (a foto aparece agora; pode quebrar depois) e nunca trava o salvamento.
    let image = rawImage;
    if (image && !isCloudinaryUrl(image)) {
      image = (await uploadImageToCloudinary(image)) || image;
    }

    // Robô: só segura para análise, quem decide é o dono do site
    let status = 'published';
    if (l && (l.status === 'hidden' || l.status === 'removed' || l.status === 'pending')) status = l.status;
    if (!isAdmin && status === 'published') {
      const settings = await getSettings();
      if (hasBlockedWord(settings, title, category, description)) status = 'pending';
    }

    if (!l) l = new Link({ owner: u._id });
    Object.assign(l, { title, url, category, description, image, status, updatedAt: new Date() });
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

// Exportado só para teste local da extração da prévia (não é rota).
router.extractInviteMeta = extractInviteMeta;
// Exportado só para teste local do envio da foto ao Cloudinary (não é rota).
router.uploadImageToCloudinary = uploadImageToCloudinary;

module.exports = router;

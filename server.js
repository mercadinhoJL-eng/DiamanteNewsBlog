const express = require('express');
const path = require('path');
const mongoose = require('mongoose');
const cookieParser = require('cookie-parser');
const { loadUser } = require('./middleware/auth');
const { getSettings } = require('./utils/robot');
const { normalizePhone, waLink } = require('./utils/whatsapp');
const { TYPES } = require('./utils/types');

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.set('trust proxy', 1);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1d' }));
app.use(loadUser);

app.use((req, res, next) => {
  res.locals.user = req.user || null;
  res.locals.siteUrl =
    process.env.SITE_URL || req.protocol + '://' + req.get('host');
  res.locals.cloud = {
    name: process.env.CLOUDINARY_CLOUD_NAME || '',
    preset: process.env.CLOUDINARY_UPLOAD_PRESET || ''
  };
  res.locals.blogTypes = TYPES;
  next();
});

// WhatsApp de suporte: vem do painel do dono (guardado no banco), não do código
app.locals.supportCache = { at: 0, phone: '' };
app.use(async (req, res, next) => {
  const c = app.locals.supportCache;
  try {
    if (Date.now() - c.at > 60000) {
      const s = await getSettings();
      c.phone = normalizePhone(s.supportWhatsapp);
      c.at = Date.now();
    }
  } catch (e) {}
  res.locals.supportPhone = c.phone;
  res.locals.waLink = waLink;
  next();
});

app.get('/termos', (req, res) => res.render('termos', { title: 'Termos de Uso' }));

// Módulos novos (carregam antes das rotas antigas)
app.use(require('./routes/modules'));

app.use('/', require('./routes/public'));
app.use('/auth', require('./routes/auth'));
app.use('/estudio', require('./routes/studio'));
app.use('/api', require('./routes/api'));
app.use('/admin/financeiro', require('./routes/finance'));
app.use('/admin', require('./routes/admin'));

app.get('/health', (req, res) => res.send('ok'));

app.use((req, res) => {
  res.status(404).render('message', {
    title: 'Página não encontrada',
    text: 'Esse endereço não existe no Diamante News.'
  });
});

const PORT = process.env.PORT || 3000;

mongoose
  .connect(process.env.MONGODB_URI)
  .then(() => {
    console.log('MongoDB conectado');
    app.listen(PORT, () => console.log('Diamante News na porta ' + PORT));
    // Vigia de links quebrados: verifica 1 convite a cada 2 minutos, por
    // debaixo do pano, mesmo sem ninguém online. O progresso fica no banco,
    // então depois de um reinício ou deploy ele continua de onde parou.
    require('./routes/linksStudio').startLinkWatcher();
  })
  .catch((err) => {
    console.error('Erro ao conectar no MongoDB:', err.message);
    process.exit(1);
  });

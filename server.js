const express = require('express');
const path = require('path');
const mongoose = require('mongoose');
const cookieParser = require('cookie-parser');
const { loadUser } = require('./middleware/auth');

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
  next();
});

app.use('/', require('./routes/public'));
app.use('/auth', require('./routes/auth'));
app.use('/estudio', require('./routes/studio'));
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
  })
  .catch((err) => {
    console.error('Erro ao conectar no MongoDB:', err.message);
    process.exit(1);
  });

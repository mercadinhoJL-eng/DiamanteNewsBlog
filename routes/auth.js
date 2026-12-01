const express = require('express');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { signToken, setCookie } = require('../middleware/auth');
const { normalizePhone } = require('../utils/whatsapp');

const router = express.Router();

// Troque esta data se você mudar os Termos de Uso (e a data na página /termos)
const TERMS_VERSION = '2026-12-01';

function showLogin(res, mode, error, email, whatsapp) {
  return res.render('login', {
    title: mode === 'register' ? 'Criar conta' : 'Entrar',
    mode, error,
    email: email || '',
    whatsapp: whatsapp || ''
  });
}

router.post('/register', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const whatsappRaw = String(req.body.whatsapp || '').trim();
    const phone = normalizePhone(whatsappRaw);
    const accepted = req.body.terms === 'on';

    const adminEmail = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const isAdmin = adminEmail && email === adminEmail;

    if (!/^\S+@\S+\.\S+$/.test(email)) return showLogin(res, 'register', 'E-mail inválido.', email, whatsappRaw);
    if (password.length < 6) return showLogin(res, 'register', 'A senha precisa ter no mínimo 6 caracteres.', email, whatsappRaw);
    if (!isAdmin && !phone) return showLogin(res, 'register', 'Informe seu WhatsApp com DDD. Exemplo: 71999998888', email, whatsappRaw);
    if (!isAdmin && !accepted) return showLogin(res, 'register', 'Para criar a conta, é preciso aceitar os Termos de Uso.', email, whatsappRaw);
    if (await User.exists({ email })) return showLogin(res, 'register', 'Esse e-mail já está cadastrado.', email, whatsappRaw);

    const user = await User.create({
      email,
      passwordHash: await bcrypt.hash(password, 10),
      whatsapp: phone,
      role: isAdmin ? 'admin' : 'user',
      status: isAdmin ? 'active' : 'pending',
      termsAcceptedAt: accepted ? new Date() : null,
      termsVersion: accepted ? TERMS_VERSION : ''
    });
    setCookie(res, signToken(user._id));
    res.redirect(isAdmin ? '/admin' : '/estudio');
  } catch (e) { next(e); }
});

router.post('/login', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const user = await User.findOne({ email });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return showLogin(res, 'login', 'E-mail ou senha incorretos.', email);
    }
    setCookie(res, signToken(user._id));
    res.redirect(user.role === 'admin' ? '/admin' : '/estudio');
  } catch (e) { next(e); }
});

router.get('/logout', (req, res) => {
  res.clearCookie('token');
  res.redirect('/');
});

module.exports = router;

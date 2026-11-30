const express = require('express');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { signToken, setCookie } = require('../middleware/auth');

const router = express.Router();

function showLogin(res, mode, error, email) {
  return res.render('login', {
    title: mode === 'register' ? 'Criar conta' : 'Entrar',
    mode, error, email: email || ''
  });
}

router.post('/register', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!/^\S+@\S+\.\S+$/.test(email)) return showLogin(res, 'register', 'E-mail inválido.', email);
    if (password.length < 6) return showLogin(res, 'register', 'A senha precisa ter no mínimo 6 caracteres.', email);
    if (await User.exists({ email })) return showLogin(res, 'register', 'Esse e-mail já está cadastrado.', email);

    const adminEmail = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const isAdmin = adminEmail && email === adminEmail;

    const user = await User.create({
      email,
      passwordHash: await bcrypt.hash(password, 10),
      role: isAdmin ? 'admin' : 'user',
      status: isAdmin ? 'active' : 'pending'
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

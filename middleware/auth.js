const jwt = require('jsonwebtoken');
const User = require('../models/User');

if (!process.env.JWT_SECRET) {
  console.warn('ATENÇÃO: defina JWT_SECRET nas variáveis de ambiente!');
}
const SECRET = process.env.JWT_SECRET || 'segredo-temporario-troque';

function signToken(userId) {
  return jwt.sign({ id: userId }, SECRET, { expiresIn: '30d' });
}

function setCookie(res, token) {
  res.cookie('token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 30 * 24 * 3600 * 1000
  });
}

async function loadUser(req, res, next) {
  req.user = null;
  const token = req.cookies && req.cookies.token;
  if (token) {
    try {
      const data = jwt.verify(token, SECRET);
      req.user = await User.findById(data.id);
    } catch (e) {
      req.user = null;
    }
  }
  next();
}

function hasAccess(user) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.status !== 'active') return false;
  return !user.accessUntil || user.accessUntil > new Date();
}

function requireWriter(req, res, next) {
  if (!req.user) return res.redirect('/estudio');
  if (!hasAccess(req.user)) {
    return res.status(403).render('pending', { reason: accessReason(req.user) });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).render('message', {
      title: 'Acesso restrito',
      text: 'Esta área é exclusiva do administrador.'
    });
  }
  next();
}

function accessReason(user) {
  if (user.status === 'blocked') return 'blocked';
  if (user.status === 'pending') return 'pending';
  return 'expired';
}

module.exports = { signToken, setCookie, loadUser, hasAccess, requireWriter, requireAdmin, accessReason };

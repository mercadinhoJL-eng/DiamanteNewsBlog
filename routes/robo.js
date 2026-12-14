const express = require('express');
const crypto = require('crypto');
const RoboUso = require('../models/RoboUso');
const { perguntar } = require('../utils/roboIA');

const router = express.Router();
const POR_DIA = 10;

// Quem tem conta: conta por usuário. Visitante: pela conexão de internet.
function quem(req) {
  if (req.user) return 'u:' + req.user._id;
  const ip = req.get('cf-connecting-ip') || req.get('true-client-ip') ||
    String(req.get('x-forwarded-for') || '').split(',')[0].trim() || req.ip;
  return 'v:' + crypto.createHmac('sha256', process.env.JWT_SECRET || 'robo').update(String(ip)).digest('hex').slice(0, 24);
}

const hoje = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bahia' });

// Soma 1 de forma segura; devolve null se já usou as 10 de hoje
async function reservar(id) {
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    try {
      return await RoboUso.findOneAndUpdate(
        { _id: id, count: { $lt: POR_DIA } },
        { $inc: { count: 1 } },
        { upsert: true, new: true }
      );
    } catch (e) {
      if (e.code !== 11000) throw e;
    }
  }
  return null;
}

router.post('/robo', async (req, res) => {
  if (!req.is('application/json')) return res.status(415).json({ falha: true });
  const pergunta = String((req.body && req.body.pergunta) || '').trim().slice(0, 300);
  if (!pergunta) return res.status(400).json({ falha: true });
  const zap = res.locals.supportPhone
    ? res.locals.waLink(res.locals.supportPhone, 'Olá! Preciso de ajuda no Diamante News.')
    : '';
  const id = quem(req) + '|' + hoje();
  let uso;
  try {
    uso = await reservar(id);
    if (!uso) return res.status(429).json({ limite: true, zap });
    const texto = await perguntar(req.user, pergunta);
    const suporte = texto.includes('[SUPORTE]');
    res.json({
      resposta: texto.replace(/\[SUPORTE\]/g, '').trim(),
      zap: suporte ? zap : '',
      restam: POR_DIA - uso.count
    });
  } catch (e) {
    console.error('Robozinha:', e.message);
    // falha da IA não gasta pergunta
    if (uso) await RoboUso.updateOne({ _id: id }, { $inc: { count: -1 } }).catch(() => {});
    res.status(502).json({ falha: true, zap });
  }
});

module.exports = router;

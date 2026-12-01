const express = require('express');
const { hasAccess } = require('../middleware/auth');

const router = express.Router();

// Configuração do provedor de IA (qualquer API compatível com o formato OpenAI)
// Groq (padrão):  AI_BASE_URL=https://api.groq.com/openai/v1   AI_MODEL=llama-3.3-70b-versatile
// Gemini:         AI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai   AI_MODEL=<modelo do Gemini>
const BASE = (process.env.AI_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/+$/, '');
const MODEL = process.env.AI_MODEL || 'llama-3.3-70b-versatile';

const SYSTEM =
  'Você é um editor de jornal brasileiro. Escreva sempre em português do Brasil. ' +
  'Nunca invente fatos, nomes, números, datas, locais ou citações que não estejam no texto original. ' +
  'Mantenha o sentido original. Responda apenas com o resultado pedido, sem explicações e sem comentários.';

const PROMPTS = {
  improve: (t) =>
    'Melhore o texto desta notícia: corrija ortografia, acentuação e pontuação, organize em parágrafos curtos ' +
    'e use linguagem jornalística clara e objetiva. Não acrescente informações novas.\n\nTEXTO:\n' + t,
  titles: (t) =>
    'Sugira 3 títulos jornalísticos para esta notícia: curtos (até 90 caracteres), claros, sem sensacionalismo ' +
    'e sem exageros, baseados somente no texto. Responda apenas com os 3 títulos, um por linha, sem numeração e sem aspas.\n\nTEXTO:\n' + t
};

// Limite simples por usuário: 20 usos por hora (protege a cota gratuita)
const hits = new Map();
function limited(id) {
  const now = Date.now();
  const arr = (hits.get(id) || []).filter((t) => now - t < 3600000);
  if (arr.length >= 20) { hits.set(id, arr); return true; }
  arr.push(now);
  hits.set(id, arr);
  return false;
}

router.post('/ai-helper', async (req, res) => {
  const user = req.user;
  if (!user || !hasAccess(user)) return res.status(401).json({ error: 'Entre na sua conta para usar o assistente.' });

  const key = process.env.AI_API_KEY || process.env.GROQ_API_KEY;
  if (!key) return res.status(503).json({ error: 'O assistente de IA ainda não foi configurado pelo administrador.' });

  const action = String(req.body.action || '');
  const text = String(req.body.text || '').trim().slice(0, 8000);
  if (!PROMPTS[action]) return res.status(400).json({ error: 'Ação inválida.' });
  if (text.length < 20) return res.status(400).json({ error: 'Escreva pelo menos 20 letras no texto primeiro.' });
  if (limited(String(user._id))) return res.status(429).json({ error: 'Você usou o assistente muitas vezes. Tente de novo daqui a pouco.' });

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25000);
  try {
    const r = await fetch(BASE + '/chat/completions', {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0.3,
        max_tokens: 1800,
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: PROMPTS[action](text) }
        ]
      })
    });

    if (!r.ok) {
      const detail = await r.text().catch(() => '');
      console.error('Erro da IA', r.status, detail.slice(0, 300));
      if (r.status === 429) return res.status(429).json({ error: 'O assistente está ocupado agora. Tente de novo em instantes.' });
      return res.status(502).json({ error: 'O assistente não respondeu agora. Tente de novo.' });
    }

    const data = await r.json();
    const out = data && data.choices && data.choices[0] && data.choices[0].message
      ? String(data.choices[0].message.content || '').trim()
      : '';
    if (!out) return res.status(502).json({ error: 'O assistente não retornou texto. Tente de novo.' });
    res.json({ result: out });
  } catch (e) {
    const timeout = e && e.name === 'AbortError';
    console.error('Falha ao chamar a IA:', e && e.message);
    res.status(timeout ? 504 : 502).json({ error: timeout ? 'Demorou demais. Tente de novo.' : 'Não foi possível falar com o assistente agora.' });
  } finally {
    clearTimeout(timer);
  }
});

module.exports = router;

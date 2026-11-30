const Setting = require('../models/Setting');
const Post = require('../models/Post');

async function getSettings() {
  let s = await Setting.findOne({ key: 'main' });
  if (!s) s = await Setting.create({ key: 'main' });
  return s;
}

function normalize(t) {
  return String(t || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

// Filtro moderador: true se achar palavra bloqueada
function hasBlockedWord(settings, ...texts) {
  if (!settings.moderatorEnabled) return false;
  const text = normalize(texts.join(' '));
  return settings.blockedWords.some((w) => {
    const n = normalize(w).trim();
    return n && text.includes(n);
  });
}

// Agendador: libera matérias cuja hora chegou (roda no máximo a cada 20s)
let lastRun = 0;
async function publishDue() {
  const now = Date.now();
  if (now - lastRun < 20000) return;
  lastRun = now;
  try {
    await Post.updateMany(
      { status: 'scheduled', publishAt: { $lte: new Date() } },
      { $set: { status: 'published' } }
    );
  } catch (e) {
    console.error('Erro no agendador:', e.message);
  }
}

module.exports = { getSettings, hasBlockedWord, publishDue };

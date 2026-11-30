const CATEGORIES = ['Urgente', 'Política', 'Esportes', 'Cidade', 'Entretenimento', 'Geral'];

const EMOJI = {
  Urgente: '🚨',
  'Política': '🏛️',
  Esportes: '⚽',
  Cidade: '🏙️',
  Entretenimento: '🎬',
  Geral: '📰'
};

function slugify(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

async function uniqueSlug(Model, base, field, excludeId) {
  let root = slugify(base) || 'item';
  let slug = root;
  let i = 1;
  while (true) {
    const q = { [field]: slug };
    if (excludeId) q._id = { $ne: excludeId };
    const exists = await Model.exists(q);
    if (!exists) return slug;
    i++;
    slug = root + '-' + i;
  }
}

function makeSummary(body, max) {
  const clean = String(body || '').replace(/\s+/g, ' ').trim();
  const limit = max || 160;
  return clean.length > limit ? clean.slice(0, limit).trim() + '…' : clean;
}

// Robô de divulgação: monta o texto pronto para WhatsApp
function makeShareText(post, blogName, url) {
  const emoji = EMOJI[post.category] || '📰';
  return (
    emoji + ' *' + post.title + '*\n\n' +
    (post.summary || '') + '\n\n' +
    '📰 ' + blogName + ' • Diamante News\n' +
    '👉 ' + url
  );
}

function fmtDate(d) {
  return new Date(d).toLocaleString('pt-BR', {
    timeZone: 'America/Bahia',
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
}

module.exports = { CATEGORIES, EMOJI, slugify, uniqueSlug, makeSummary, makeShareText, fmtDate };

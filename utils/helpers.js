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

// Formata "5571999998888" -> "+55 (71) 99999-8888" (só para exibir)
function formatPhone(d) {
  const s = String(d || '').replace(/\D/g, '');
  const m = s.match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  if (m) return '+55 (' + m[1] + ') ' + m[2] + '-' + m[3];
  return s;
}

function cleanLine(s, n) {
  return String(s || '').replace(/[\r\n]+/g, ' ').trim().slice(0, n);
}

// Texto pronto para divulgar a LOJA INTEIRA no WhatsApp.
// items: linhas prontas (no máximo 15); hasMore: true quando a lista
// foi cortada (aí termina com "e muito mais"); address: endereço já
// montado (addressLine). A foto na prévia do WhatsApp vem do og:image
// da página do perfil (a logo da loja).
function makeStoreShareText(blog, profileUrl, items, hasMore, address) {
  const out = [];
  out.push('🏪 *' + cleanLine(blog.blogName || 'Loja', 80) + '*');
  if (blog.blogBio) out.push(cleanLine(blog.blogBio, 200));
  if (address) out.push('📍 ' + cleanLine(address, 200));
  if (blog.contactWhatsapp) out.push('💬 WhatsApp: ' + formatPhone(blog.contactWhatsapp));
  if (items && items.length) {
    out.push('');
    out.push('*Confira:*');
    items.forEach((it) => out.push('• ' + cleanLine(it, 120)));
    if (hasMore) out.push('🛍️ e muito mais 👇');
  }
  out.push('');
  out.push('Venha conferir! 👉 ' + profileUrl);
  return out.join('\n');
}

function fmtDate(d) {
  return new Date(d).toLocaleString('pt-BR', {
    timeZone: 'America/Bahia',
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
}

module.exports = { CATEGORIES, EMOJI, slugify, uniqueSlug, makeSummary, makeShareText, formatPhone, makeStoreShareText, fmtDate };

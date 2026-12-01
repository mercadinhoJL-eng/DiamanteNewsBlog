// Ajuda com números de WhatsApp (Brasil por padrão)
function normalizePhone(v) {
  let d = String(v || '').replace(/\D/g, '');
  d = d.replace(/^0+/, '');
  // 10 ou 11 dígitos = DDD + número, falta o 55 do Brasil
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return d.length >= 12 && d.length <= 15 ? d : '';
}

// Monta o link que abre o WhatsApp já com a mensagem pronta
function waLink(phone, text) {
  const p = normalizePhone(phone);
  if (!p) return '';
  return 'https://wa.me/' + p + (text ? '?text=' + encodeURIComponent(text) : '');
}

module.exports = { normalizePhone, waLink };

// Ajudantes do catálogo: limite, miniaturas, valores em reais
const DEFAULT_LIMIT = 300; // produtos por conta (o dono pode mudar por usuário)
const MAX_IMAGES = 5;      // fotos por produto

// Miniatura leve para imagens do Cloudinary (economiza internet e carrega rápido)
function thumb(url, w) {
  url = String(url || '');
  if (!url) return '';
  if (url.indexOf('res.cloudinary.com') === -1) return url;
  if (url.indexOf('/image/upload/') === -1) return url;
  if (/\/image\/upload\/[a-z]+_/.test(url)) return url;
  return url.replace('/image/upload/', '/image/upload/w_' + (w || 600) + ',c_limit,q_auto,f_auto/');
}

// "25,90" -> 2590 | "1.250,50" -> 125050 | "" -> null | inválido -> NaN
function parsePrice(v) {
  let s = String(v == null ? '' : v).replace(/[^\d.,]/g, '');
  if (!s) return null;
  if (s.indexOf(',') > -1) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = parseFloat(s);
  if (!isFinite(n) || n < 0 || n > 9999999) return NaN;
  return Math.round(n * 100);
}

// 2590 -> "R$ 25,90" | null -> "Consulte"
function price(c) {
  if (c == null || isNaN(c)) return 'Consulte';
  const reais = String(Math.floor(c / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return 'R$ ' + reais + ',' + String(c % 100).padStart(2, '0');
}

// 2590 -> "25,90" (para preencher o campo)
function priceInput(c) {
  if (c == null || isNaN(c)) return '';
  return price(c).replace('R$ ', '').replace(/\./g, '');
}

module.exports = { DEFAULT_LIMIT, MAX_IMAGES, thumb, parsePrice, price, priceInput };

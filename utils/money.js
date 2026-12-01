// Converte "30", "30,50", "R$ 1.234,50" em centavos (3050). Retorna 0 se for inválido.
function parseMoney(v) {
  let s = String(v || '').replace(/[^\d.,]/g, '');
  if (!s) return 0;
  if (s.includes(',')) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, ''); // 1.500 = mil e quinhentos
  }
  const n = parseFloat(s);
  if (!isFinite(n) || n <= 0 || n > 1000000) return 0;
  return Math.round(n * 100);
}

function brl(cents) {
  return (Number(cents || 0) / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  });
}

module.exports = { parseMoney, brl };

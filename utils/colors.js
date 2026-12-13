// Cor do texto do perfil (nome e descrição/endereço).
// Só aceita cor no formato #RRGGBB; qualquer outra coisa vira '' (padrão do site).
// Assim nenhum texto livre entra no estilo da página pública.
function cleanColor(value) {
  const v = String(value || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : '';
}

module.exports = { cleanColor };

// Endereço do blog/negócio, montado a partir dos campos separados
const UFS = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];

// "Rua X, 123 • Bairro • Cidade - BA"
function addressLine(u) {
  u = u || {};
  const street = [u.addrStreet, u.addrNumber].filter(Boolean).join(', ');
  const cityUf = [u.city, u.addrState].filter(Boolean).join(' - ');
  return [street, u.addrNeighborhood, cityUf].filter(Boolean).join(' • ');
}

// Link "Como chegar" no Google Maps (só se tiver rua ou cidade)
function mapsLink(u) {
  u = u || {};
  if (!u.addrStreet && !u.city) return '';
  const q = [u.addrStreet, u.addrNumber, u.addrNeighborhood, u.city, u.addrState, 'Brasil'].filter(Boolean).join(', ');
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
}

module.exports = { UFS, addressLine, mapsLink };

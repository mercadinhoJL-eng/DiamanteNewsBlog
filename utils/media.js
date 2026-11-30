function videoEmbed(url) {
  const u = String(url || '').trim();
  let m = u.match(
    /(?:youtube\.com\/watch\?(?:.*&)?v=|youtu\.be\/|youtube\.com\/shorts\/|youtube\.com\/embed\/)([\w-]{11})/
  );
  if (m) return { type: 'iframe', src: 'https://www.youtube.com/embed/' + m[1] };
  m = u.match(/drive\.google\.com\/file\/d\/([\w-]+)/);
  if (m) return { type: 'iframe', src: 'https://drive.google.com/file/d/' + m[1] + '/preview' };
  return { type: 'video', src: u };
}

function parseUrls(input, max) {
  const list = Array.isArray(input) ? input : String(input || '').split(/\s+/);
  return list
    .map((s) => String(s).trim())
    .filter((s) => /^https?:\/\/\S+$/i.test(s))
    .slice(0, max || 20);
}

function cleanUrl(v) {
  const s = String(v || '').trim();
  return /^https?:\/\/\S+$/i.test(s) ? s.slice(0, 500) : '';
}

// Bahia = UTC-3 fixo
function toLocalInput(d) {
  if (!d) return '';
  return new Date(new Date(d).getTime() - 3 * 3600000).toISOString().slice(0, 16);
}

function fromLocalInput(v) {
  if (!v) return null;
  const d = new Date(String(v) + ':00-03:00');
  return isNaN(d) ? null : d;
}

module.exports = { videoEmbed, parseUrls, cleanUrl, toLocalInput, fromLocalInput };

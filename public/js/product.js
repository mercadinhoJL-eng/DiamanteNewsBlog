// Fotos do produto: comprime no celular, envia para o Cloudinary e monta a lista com legenda
(function () {
  var form = document.getElementById('pform');
  if (!form) return;
  var cloud = form.getAttribute('data-cloud');
  var preset = form.getAttribute('data-preset');
  var MAX = parseInt(form.getAttribute('data-max'), 10) || 5;
  var list = document.getElementById('pimgs');
  var stat = document.getElementById('pstat');
  var file = document.getElementById('pfile');
  var save = document.getElementById('psave');
  var items = [];
  var busy = 0;

  try { items = JSON.parse(document.getElementById('pinit').textContent) || []; } catch (e) { items = []; }

  function esc(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  }

  function render() {
    list.innerHTML = '';
    items.forEach(function (it, i) {
      var d = document.createElement('div');
      d.className = 'pf-img';
      d.innerHTML =
        '<img src="' + esc(it.url) + '" alt="">' +
        '<div class="col">' +
        '<input type="hidden" name="imgUrl" value="' + esc(it.url) + '">' +
        '<input type="text" name="imgCap" maxlength="100" placeholder="Legenda da foto (opcional)" value="' + esc(it.caption) + '">' +
        '<div class="b">' +
        (i === 0 ? '<span class="pf-cover">CAPA</span>' : '<button type="button" data-a="first">⭐ Usar como capa</button>') +
        '<button type="button" data-a="del">✕ Tirar</button>' +
        '</div></div>';
      d.querySelector('input[type=text]').addEventListener('input', function (e) { it.caption = e.target.value; });
      d.querySelectorAll('button').forEach(function (b) {
        b.addEventListener('click', function () {
          if (b.getAttribute('data-a') === 'del') items.splice(i, 1);
          else items.unshift(items.splice(i, 1)[0]);
          render();
        });
      });
      list.appendChild(d);
    });
  }

  function compress(f) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var u = URL.createObjectURL(f);
      img.onload = function () {
        var s = Math.min(1, 1280 / Math.max(img.width, img.height));
        var w = Math.round(img.width * s), h = Math.round(img.height * s);
        var c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(u);
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error('compress')); }, 'image/jpeg', 0.82);
      };
      img.onerror = function () { URL.revokeObjectURL(u); reject(new Error('img')); };
      img.src = u;
    });
  }

  function upload(blob) {
    var fd = new FormData();
    fd.append('file', blob, 'foto.jpg');
    fd.append('upload_preset', preset);
    return fetch('https://api.cloudinary.com/v1_1/' + cloud + '/image/upload', { method: 'POST', body: fd })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.secure_url) throw new Error((j.error && j.error.message) || 'upload');
        return j.secure_url;
      });
  }

  function status() {
    if (busy) stat.textContent = '⏳ Enviando ' + busy + ' foto(s)...';
    save.disabled = busy > 0;
  }

  file.addEventListener('change', function () {
    var files = Array.prototype.slice.call(file.files || []);
    file.value = '';
    var room = MAX - items.length - busy;
    if (files.length > room) {
      stat.textContent = 'Máximo de ' + MAX + ' fotos por produto.';
      files = files.slice(0, Math.max(room, 0));
    } else {
      stat.textContent = '';
    }
    files.forEach(function (f) {
      busy++; status();
      compress(f).then(upload).then(function (url) {
        items.push({ url: url, caption: '' });
        render();
      }).catch(function () {
        stat.textContent = '❌ Não consegui enviar uma das fotos. Tente de novo.';
      }).then(function () {
        busy--; status();
        if (!busy && stat.textContent.indexOf('⏳') === 0) stat.textContent = '';
      });
    });
  });

  render();
})();

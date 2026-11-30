(function () {
  const CLOUD = document.body.dataset.cloud;
  const PRESET = document.body.dataset.preset;
  const statusEl = document.getElementById('uploadStatus');
  const saveBtn = document.getElementById('saveBtn');
  let busy = 0;

  function say(t) { if (statusEl) statusEl.textContent = t || ''; }
  function setBusy(d) {
    busy += d;
    if (saveBtn) saveBtn.disabled = busy > 0;
  }

  async function upload(file, type) {
    if (!CLOUD || !PRESET) throw new Error('Envio de arquivos ainda não configurado (Cloudinary).');
    const fd = new FormData();
    fd.append('file', file);
    fd.append('upload_preset', PRESET);
    const r = await fetch('https://api.cloudinary.com/v1_1/' + CLOUD + '/' + type + '/upload', {
      method: 'POST',
      body: fd
    });
    const j = await r.json();
    if (!r.ok || !j.secure_url) throw new Error((j.error && j.error.message) || 'Falha no envio');
    return j.secure_url;
  }

  // Compressão no celular antes de enviar (Canvas)
  function compress(file, maxSide, quality) {
    return new Promise((resolve) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        let w = img.width, h = img.height;
        const k = Math.min(1, maxSide / Math.max(w, h));
        w = Math.round(w * k);
        h = Math.round(h * k);
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        c.toBlob((b) => resolve(b || file), 'image/jpeg', quality);
      };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
      img.src = url;
    });
  }

  // Foto única (logo / papel de parede)
  document.querySelectorAll('input[data-upload]').forEach((inp) => {
    inp.addEventListener('change', async () => {
      const f = inp.files[0];
      if (!f) return;
      setBusy(1);
      try {
        say('Enviando imagem...');
        const blob = await compress(f, 1600, 0.82);
        const url = await upload(blob, 'image');
        document.getElementById(inp.dataset.upload).value = url;
        say('✅ Imagem enviada!');
      } catch (e) {
        say('❌ ' + e.message);
      }
      setBusy(-1);
    });
  });

  // Várias fotos da matéria
  const imgFiles = document.getElementById('imgFiles');
  const imagesTA = document.getElementById('images');
  const thumbs = document.getElementById('imgThumbs');

  function lines() {
    return imagesTA.value.split(/\s+/).filter(Boolean);
  }
  function renderThumbs() {
    if (!thumbs) return;
    thumbs.innerHTML = '';
    lines().forEach((u, i) => {
      const im = document.createElement('img');
      im.src = u;
      im.title = 'Toque para remover';
      im.addEventListener('click', () => {
        const l = lines();
        l.splice(i, 1);
        imagesTA.value = l.join('\n');
        renderThumbs();
      });
      thumbs.appendChild(im);
    });
  }
  if (imagesTA) {
    imagesTA.addEventListener('input', renderThumbs);
    renderThumbs();
  }
  if (imgFiles) {
    imgFiles.addEventListener('change', async () => {
      const files = Array.from(imgFiles.files);
      if (!files.length) return;
      setBusy(1);
      let n = 0;
      for (const f of files) {
        n++;
        try {
          say('Enviando foto ' + n + ' de ' + files.length + '...');
          const blob = await compress(f, 1280, 0.8);
          const url = await upload(blob, 'image');
          imagesTA.value = (imagesTA.value.trim() + '\n' + url).trim();
          renderThumbs();
        } catch (e) {
          say('❌ ' + e.message);
        }
      }
      imgFiles.value = '';
      say('✅ Fotos enviadas! (toque numa miniatura para remover)');
      setBusy(-1);
    });
  }

  // Áudio por arquivo
  const audioFile = document.getElementById('audioFile');
  const audioInput = document.getElementById('audio');
  if (audioFile) {
    audioFile.addEventListener('change', async () => {
      const f = audioFile.files[0];
      if (!f) return;
      setBusy(1);
      try {
        say('Enviando áudio...');
        audioInput.value = await upload(f, 'video');
        say('✅ Áudio enviado!');
      } catch (e) {
        say('❌ ' + e.message);
      }
      setBusy(-1);
    });
  }

  // Gravador de áudio (microfone do celular)
  const recBtn = document.getElementById('recBtn');
  const recTime = document.getElementById('recTime');
  const recPreview = document.getElementById('recPreview');
  let recorder = null, chunks = [], timer = null, started = 0, stream = null;

  if (recBtn) {
    recBtn.addEventListener('click', async () => {
      if (recorder && recorder.state === 'recording') {
        recorder.stop();
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (e) {
        say('❌ Permita o uso do microfone no navegador.');
        return;
      }
      chunks = [];
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      recorder.onstop = async () => {
        clearInterval(timer);
        stream.getTracks().forEach((t) => t.stop());
        recBtn.textContent = '🎙️ Gravar de novo';
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        recPreview.src = URL.createObjectURL(blob);
        recPreview.hidden = false;
        setBusy(1);
        try {
          say('Enviando gravação...');
          audioInput.value = await upload(blob, 'video');
          say('✅ Gravação enviada!');
        } catch (e) {
          say('❌ ' + e.message);
        }
        setBusy(-1);
      };
      recorder.start();
      started = Date.now();
      recBtn.textContent = '⏹️ Parar';
      timer = setInterval(() => {
        const s = Math.floor((Date.now() - started) / 1000);
        recTime.textContent = '🔴 ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
      }, 500);
    });
  }
})();

(function () {
  function full(u) {
    return /^https?:/.test(u) ? u : location.origin + u;
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      const t = document.createElement('textarea');
      t.value = text;
      document.body.appendChild(t);
      t.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (x) {}
      t.remove();
      return ok;
    }
  }

  function toast(msg) {
    const d = document.createElement('div');
    d.textContent = msg;
    d.style.cssText =
      'position:fixed;left:50%;bottom:150px;transform:translateX(-50%);background:#e8eefc;color:#0b1220;padding:10px 18px;border-radius:999px;font-weight:700;z-index:99;font-size:.9rem';
    document.body.appendChild(d);
    setTimeout(() => d.remove(), 2200);
  }

  async function share(text) {
    await copy(text);
    if (navigator.share) {
      try {
        await navigator.share({ text: text });
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
      }
    }
    toast('Texto copiado! Cole no WhatsApp.');
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
  }

  // Alternar entrar / criar conta
  document.querySelectorAll('[data-show]').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      document.querySelectorAll('form.form[id^="f-"]').forEach((f) => (f.hidden = true));
      document.getElementById(a.dataset.show).hidden = false;
    });
  });

  // Compartilhar nos cards
  document.querySelectorAll('.share-mini').forEach((b) => {
    b.addEventListener('click', () => {
      share('📰 *' + b.dataset.title + '*\n👉 ' + full(b.dataset.url));
    });
  });

  // Botão grande na notícia (usa o texto montado pelo robô)
  const sb = document.getElementById('shareBtn');
  if (sb) {
    sb.addEventListener('click', () => {
      const t = document.getElementById('shareText').value;
      share(t);
    });
  }

  // Copiar link
  document.querySelectorAll('.copylink').forEach((b) => {
    b.addEventListener('click', async () => {
      const ok = await copy(full(b.dataset.url));
      toast(ok ? 'Link copiado!' : 'Não consegui copiar');
    });
  });

  // Player de áudio estilo mensagem de voz
  document.querySelectorAll('.voice').forEach((v) => {
    const audio = new Audio(v.dataset.src);
    audio.preload = 'metadata';
    const btn = v.querySelector('.vplay');
    const bar = v.querySelector('.vbar i');
    const time = v.querySelector('.vtime');
    const fmt = (s) => {
      s = Math.floor(s || 0);
      return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    };
    btn.addEventListener('click', () => {
      if (audio.paused) audio.play();
      else audio.pause();
    });
    audio.addEventListener('play', () => (btn.textContent = '⏸'));
    audio.addEventListener('pause', () => (btn.textContent = '▶'));
    audio.addEventListener('ended', () => {
      btn.textContent = '▶';
      bar.style.width = '0';
    });
    audio.addEventListener('timeupdate', () => {
      if (audio.duration) bar.style.width = (audio.currentTime / audio.duration) * 100 + '%';
      time.textContent = fmt(audio.currentTime);
    });
    audio.addEventListener('loadedmetadata', () => {
      if (isFinite(audio.duration)) time.textContent = fmt(audio.duration);
    });
  });

  // PWA
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }
})();

// Assistente IA do Estúdio: melhora o texto e sugere títulos
(function () {
  const body = document.querySelector('textarea[name="body"]');
  const title = document.querySelector('input[name="title"]');
  const bImprove = document.getElementById('aiImprove');
  const bTitles = document.getElementById('aiTitles');
  const bUndo = document.getElementById('aiUndo');
  const statusEl = document.getElementById('aiStatus');
  const list = document.getElementById('aiTitleList');
  if (!body || !bImprove || !bTitles) return;

  let previous = null;

  function say(t) { statusEl.textContent = t || ''; }
  function lock(v) { bImprove.disabled = v; bTitles.disabled = v; }

  async function call(action) {
    const text = body.value.trim();
    if (text.length < 20) { say('Escreva pelo menos 20 letras no texto primeiro.'); return null; }
    say('✨ Pensando...');
    lock(true);
    try {
      const r = await fetch('/api/ai-helper', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: action, text: text })
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Não foi possível usar o assistente agora.');
      return j.result;
    } catch (e) {
      say('❌ ' + e.message);
      return null;
    } finally {
      lock(false);
    }
  }

  bImprove.addEventListener('click', async () => {
    list.innerHTML = '';
    const out = await call('improve');
    if (!out) return;
    previous = body.value;
    body.value = out;
    bUndo.hidden = false;
    say('✅ Texto melhorado! Leia com atenção e confira nomes, números e datas antes de salvar.');
  });

  bUndo.addEventListener('click', () => {
    if (previous !== null) body.value = previous;
    previous = null;
    bUndo.hidden = true;
    say('Texto original de volta.');
  });

  bTitles.addEventListener('click', async () => {
    list.innerHTML = '';
    const out = await call('titles');
    if (!out) return;
    const lines = out
      .split('\n')
      .map((s) => s.replace(/^[\s\-\*\d\.\)]+/, '').replace(/^["“”]+|["“”]+$/g, '').trim())
      .filter(Boolean)
      .slice(0, 3);
    if (!lines.length) { say('❌ Não consegui sugerir títulos agora.'); return; }
    say('Toque em um título para usar:');
    lines.forEach((t) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn';
      b.textContent = t;
      b.style.textAlign = 'left';
      b.addEventListener('click', () => {
        title.value = t.slice(0, 150);
        list.innerHTML = '';
        say('✅ Título aplicado.');
      });
      list.appendChild(b);
    });
  });
})();

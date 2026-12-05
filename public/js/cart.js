// Carrinho do catálogo: fica no celular do cliente (localStorage), sem login
(function () {
  var root = document.getElementById('cxroot');
  if (!root) return;
  var slug = root.getAttribute('data-slug');
  var page = root.getAttribute('data-page');
  var KEY = 'dn_cart_' + slug, SENT = 'dn_sent_' + slug, CUST = 'dn_cust_' + slug;

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }

  var cart = [];
  function load() {
    try { cart = JSON.parse(lsGet(KEY) || '[]'); } catch (e) { cart = []; }
    if (!Array.isArray(cart)) cart = [];
    cart = cart.filter(function (i) { return i && i.id && i.q > 0; });
  }
  function save() { lsSet(KEY, JSON.stringify(cart)); }
  load();

  function money(c) {
    if (c == null || c === '' || isNaN(c)) return 'Consulte';
    c = Number(c);
    var r = String(Math.floor(c / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    var cc = String(c % 100); if (cc.length < 2) cc = '0' + cc;
    return 'R$ ' + r + ',' + cc;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  }
  function totals() {
    var n = 0, t = 0, unk = false;
    cart.forEach(function (i) {
      if (i.off) return;
      n += i.q;
      if (i.p == null || i.p === '') unk = true; else t += Number(i.p) * i.q;
    });
    return { n: n, t: t, unk: unk };
  }

  var toastTimer;
  function toast(msg) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg; el.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.style.display = 'none'; }, 1800);
  }

  function renderBar() {
    var bar = document.getElementById('cartbar');
    if (!bar) return;
    var t = totals();
    if (!t.n) { bar.style.display = 'none'; return; }
    bar.style.display = 'flex';
    bar.querySelector('.cb-n').textContent = t.n + (t.n === 1 ? ' item' : ' itens');
    bar.querySelector('.cb-t').textContent = t.t ? money(t.t) + (t.unk ? ' + a consultar' : '') : 'a consultar';
  }

  function addItem(id, name, price, q, note) {
    note = (note || '').trim();
    var found = null;
    cart.forEach(function (i) { if (i.id === id && (i.n || '') === note) found = i; });
    if (found) found.q = Math.min(99, found.q + q);
    else if (cart.length >= 30) { toast('Máximo de 30 itens diferentes.'); return; }
    else cart.push({ id: id, name: name, p: price === '' || price == null ? null : Number(price), q: Math.min(99, q), n: note });
    save(); renderBar();
    toast('✅ ' + name + ' adicionado');
  }

  // ---- Página do catálogo: botão "Adicionar"
  document.querySelectorAll('.cx-add').forEach(function (b) {
    b.addEventListener('click', function () {
      addItem(b.getAttribute('data-id'), b.getAttribute('data-name'), b.getAttribute('data-price'), 1, '');
    });
  });

  // ---- Página do produto: quantidade + observação
  var addBtn = document.getElementById('addBtn');
  if (addBtn) {
    var qv = 1, qEl = document.getElementById('qVal');
    document.getElementById('qMinus').addEventListener('click', function () { if (qv > 1) { qv--; qEl.textContent = qv; } });
    document.getElementById('qPlus').addEventListener('click', function () { if (qv < 99) { qv++; qEl.textContent = qv; } });
    addBtn.addEventListener('click', function () {
      var note = document.getElementById('qNote');
      addItem(addBtn.getAttribute('data-id'), addBtn.getAttribute('data-name'), addBtn.getAttribute('data-price'), qv, note.value);
      qv = 1; qEl.textContent = 1; note.value = '';
    });
  }

  renderBar();
  window.addEventListener('pageshow', function (e) { if (e.persisted) { load(); renderBar(); } });

  // ---- Página "Meu pedido"
  if (page !== 'cart') return;

  var list = document.getElementById('cartList');
  var totalBox = document.getElementById('cartTotal');
  var emptyBox = document.getElementById('cartEmpty');
  var form = document.getElementById('orderForm');

  function draw() {
    var t = totals();
    emptyBox.style.display = cart.length ? 'none' : 'block';
    list.innerHTML = cart.map(function (i, k) {
      return '<div class="ct-row" data-k="' + k + '">' +
        (i.img ? '<img src="' + esc(i.img) + '" alt="">' : '<div class="ph">🛍️</div>') +
        '<div class="ct-info"><b>' + esc(i.name) + '</b>' +
        '<small>' + money(i.p) + (i.q > 1 && i.p != null ? ' cada' : '') + '</small>' +
        (i.off ? '<div class="ct-off">Indisponível agora. Não será enviado no pedido.</div>' : '') +
        '<input type="text" class="ct-note" maxlength="100" placeholder="Observação (ex: sem cebola)" value="' + esc(i.n) + '">' +
        '<div class="ct-qty"><button type="button" data-a="minus">−</button><span>' + i.q + '</span><button type="button" data-a="plus">+</button>' +
        '<button type="button" class="ct-del" data-a="del" title="Tirar" style="margin-left:auto">✕</button></div></div></div>';
    }).join('');
    if (t.n) {
      totalBox.style.display = 'block';
      totalBox.innerHTML = '<b>Total dos itens: ' + (t.t ? money(t.t) : 'a consultar') + '</b>' +
        (t.unk && t.t ? '<small>Tem item sem valor fixo (a consultar).</small>' : '') +
        '<small>A taxa de entrega, se houver, é combinada com o estabelecimento.</small>';
      if (form) form.style.display = 'grid';
    } else {
      totalBox.style.display = 'none';
      if (form) form.style.display = 'none';
    }
    renderBar();
  }

  list.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-a]');
    if (!b) return;
    var row = b.closest('.ct-row');
    var k = parseInt(row.getAttribute('data-k'), 10);
    var a = b.getAttribute('data-a');
    if (a === 'plus' && cart[k].q < 99) cart[k].q++;
    else if (a === 'minus') cart[k].q--;
    else if (a === 'del') cart[k].q = 0;
    cart = cart.filter(function (i) { return i.q > 0; });
    save(); draw();
  });
  list.addEventListener('input', function (e) {
    if (!e.target.classList.contains('ct-note')) return;
    var k = parseInt(e.target.closest('.ct-row').getAttribute('data-k'), 10);
    cart[k].n = e.target.value;
    save();
  });

  // Atualiza preços e disponibilidade com o que está no banco agora
  var ids = cart.map(function (i) { return i.id; }).filter(function (v, k, a) { return a.indexOf(v) === k; });
  if (ids.length) {
    fetch('/blog/' + slug + '/itens?ids=' + ids.join(','))
      .then(function (r) { return r.json(); })
      .then(function (arr) {
        var map = {};
        arr.forEach(function (x) { map[x.id] = x; });
        cart.forEach(function (i) {
          var s = map[i.id];
          if (!s) { i.q = 0; return; }
          i.name = s.name; i.p = s.priceCents; i.img = s.img; i.off = !s.available;
        });
        cart = cart.filter(function (i) { return i.q > 0; });
        save(); draw();
      })
      .catch(draw);
  }
  draw();

  // Forma de receber e pagamento
  var addrBox = document.getElementById('addrBox');
  var trocoBox = document.getElementById('trocoBox');
  function syncForm() {
    if (!form) return;
    var ent = form.modo.value === 'entrega';
    addrBox.style.display = ent ? 'grid' : 'none';
    form.rua.required = ent; form.bairro.required = ent;
    trocoBox.style.display = form.pag.value === 'Dinheiro' ? 'grid' : 'none';
  }
  if (form) {
    // Preenche com os dados da última vez
    try {
      var c = JSON.parse(lsGet(CUST) || '{}');
      if (c.nome) form.nome.value = c.nome;
      if (c.rua) form.rua.value = c.rua;
      if (c.bairro) form.bairro.value = c.bairro;
      if (c.ref) form.ref.value = c.ref;
      if (c.modo) form.modo.value = c.modo;
      if (c.pag) form.pag.value = c.pag;
    } catch (e) {}
    form.addEventListener('change', syncForm);
    syncForm();

    form.addEventListener('submit', function (e) {
      var ok = cart.filter(function (i) { return !i.off; }).map(function (i) { return { id: i.id, q: i.q, n: i.n || '' }; });
      if (!ok.length) { e.preventDefault(); toast('Seu pedido está vazio.'); return; }
      document.getElementById('itemsJson').value = JSON.stringify(ok);
      lsSet(CUST, JSON.stringify({
        nome: form.nome.value, rua: form.rua.value, bairro: form.bairro.value,
        ref: form.ref.value, modo: form.modo.value, pag: form.pag.value
      }));
      lsSet(SENT, String(Date.now()));
    });
  }

  // Ao voltar do WhatsApp: pergunta se já enviou, para limpar o carrinho
  var sentBox = document.getElementById('sentBox');
  function checkSent() {
    sentBox.style.display = lsGet(SENT) && cart.length ? 'block' : 'none';
  }
  document.getElementById('sentYes').addEventListener('click', function () {
    cart = []; save(); lsDel(SENT); checkSent(); draw();
  });
  document.getElementById('sentNo').addEventListener('click', function () {
    lsDel(SENT); checkSent();
  });
  checkSent();
  window.addEventListener('pageshow', function (e) { if (e.persisted) location.reload(); });
})();

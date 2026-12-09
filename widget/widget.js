/* widget.js — embeddable Support AI chat widget (vanilla JS, no framework).
 *
 * Any store can add it with two lines:
 *   <link rel="stylesheet" href="https://<your-site>/widget.css">
 *   <script src="https://<your-site>/widget.js" data-api="https://<your-site>"></script>
 *
 * data-api = base URL of the server (defaults to the same origin).
 * It talks to POST /api/chat and renders product cards from productDetails.
 */
(function () {
  var API = (document.currentScript && document.currentScript.getAttribute('data-api')) || window.location.origin;

  var LANGS = [
    ['en', 'English'], ['hi', 'हिन्दी'], ['mr', 'मराठी'], ['ta', 'தமிழ்'],
    ['bn', 'বাংলা'], ['te', 'తెలుగు'], ['es', 'Español'],
  ];
  var QUICK = ['Track my order', 'Recommend shoes for running', 'What size should I take?', 'Return policy', 'Talk to human'];

  // --- build the DOM ---
  var btn = document.createElement('button');
  btn.id = 'saa-btn'; btn.setAttribute('aria-label', 'Chat with support');
  btn.textContent = '💬 Help';
  var panel = document.createElement('div');
  panel.id = 'saa-panel'; panel.style.display = 'none';
  panel.innerHTML =
    '<div id="saa-head"><strong>ShoeStore Support</strong><span>AI agent · replies in your language</span><button id="saa-close" aria-label="Close">✕</button></div>' +
    '<div id="saa-lang"></div>' +
    '<div id="saa-msgs"></div>' +
    '<div id="saa-quick"></div>' +
    '<div id="saa-input-row"><input id="saa-input" placeholder="Ask about shoes, orders, returns…" autocomplete="off"><button id="saa-send">Send</button></div>';
  document.body.appendChild(btn);
  document.body.appendChild(panel);

  var msgs = panel.querySelector('#saa-msgs');
  var input = panel.querySelector('#saa-input');

  // Language picker — just a hint label; the agent auto-detects the language
  // you actually type in. Picking one inserts a greeting in that language.
  var langDiv = panel.querySelector('#saa-lang');
  var greetings = {
    en: 'Hello! How can I help you?', hi: 'नमस्ते! मैं आपकी कैसे मदद कर सकता हूँ?',
    mr: 'नमस्कार! मी तुमची कशी मदत करू शकतो?', ta: 'வணக்கம்! நான் உங்களுக்கு எப்படி உதவ முடியும்?',
    bn: 'নমস্কার! আমি কীভাবে সাহায্য করতে পারি?', te: 'నమస్కారం! నేను మీకు ఎలా సహాయం చేయగలను?',
    es: '¡Hola! ¿Cómo puedo ayudarte?',
  };
  LANGS.forEach(function (l) {
    var b = document.createElement('button');
    b.className = 'saa-lang-btn'; b.textContent = l[1];
    b.onclick = function () { addMsg('user', greetings[l[0]]); send(greetings[l[0]]); };
    langDiv.appendChild(b);
  });

  var quickDiv = panel.querySelector('#saa-quick');
  QUICK.forEach(function (q) {
    var b = document.createElement('button');
    b.className = 'saa-quick-btn'; b.textContent = q;
    b.onclick = function () { addMsg('user', q); send(q); };
    quickDiv.appendChild(b);
  });

  function addMsg(who, text, products) {
    var d = document.createElement('div');
    d.className = 'saa-msg saa-' + who;
    d.textContent = text;
    msgs.appendChild(d);
    (products || []).forEach(function (p) {
      var c = document.createElement('div');
      c.className = 'saa-card';
      c.innerHTML = '<img src="' + p.image_url + '" alt=""><div><strong></strong><br><span></span></div>';
      c.querySelector('strong').textContent = p.name + ' — ₹' + p.price;
      c.querySelector('span').textContent = p.brand + ' · ★ ' + p.rating + ' · ' + p.category + ' · Sizes ' + p.sizes.join(', ');
      c.onclick = function () { if (window.ShoeStore && window.ShoeStore.openProduct) window.ShoeStore.openProduct(p.id); };
      msgs.appendChild(c);
    });
    msgs.scrollTop = msgs.scrollHeight;
  }

  function send(text) {
    var typing = document.createElement('div');
    typing.className = 'saa-msg saa-bot saa-typing'; typing.textContent = 'Typing…';
    msgs.appendChild(typing); msgs.scrollTop = msgs.scrollHeight;
    fetch(API + '/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: text }),
    })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        typing.remove();
        addMsg('bot', data.reply || 'Sorry, something went wrong.', data.productDetails);
      })
      .catch(function () {
        typing.remove();
        addMsg('bot', 'Could not reach the support server. Is it running? (npm run dev)');
      });
  }

  panel.querySelector('#saa-send').onclick = function () {
    var v = input.value.trim();
    if (!v) return;
    addMsg('user', v); input.value = ''; send(v);
  };
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter') panel.querySelector('#saa-send').click(); });
  btn.onclick = function () {
    var open = panel.style.display !== 'none';
    panel.style.display = open ? 'none' : 'flex';
    if (!open && !msgs.children.length) addMsg('bot', 'Hello! Ask me about any shoe — running, sneakers, formal, sports — or track your order. Try: “Recommend shoes for running”.');
  };
  panel.querySelector('#saa-close').onclick = function () { panel.style.display = 'none'; };
})();

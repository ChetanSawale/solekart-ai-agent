/* widget.js — embeddable Support AI chat widget (vanilla JS, no framework).
 *
 * Any store can add it with two lines:
 *   <link rel="stylesheet" href="https://<your-site>/widget.css">
 *   <script src="https://<your-site>/widget.js" data-api="https://<your-site>"></script>
 *
 * data-api = base URL of the server (defaults to the same origin).
 * It talks to POST /api/chat and renders product rows from productDetails.
 *
 * SoleKart styling lives in widget.css (minimalist, white primary:
 * white/charcoal/light grey + one tiny safety-orange accent). The panel is part of the product, not an ad:
 * quiet ASK AI launcher, no auto-open, no greeting bubble, welcome state
 * with suggested questions, conversation survives minimize/page change.
 */
(function () {
  var API = (document.currentScript && document.currentScript.getAttribute('data-api')) || window.location.origin;

  var LANGS = [
    ['en', 'English'], ['hi', 'हिन्दी'], ['mr', 'मराठी'], ['ta', 'தமிழ்'],
    ['bn', 'বাংলা'], ['te', 'తెలుగు'], ['es', 'Español'],
  ];
  // Suggested opening questions in the welcome state (tap to ask).
  var SUGGESTED = [
    'Recommend shoes for running under ₹5000',
    'Compare Nike Air Zoom Runner and Adidas Ultraboost Flow',
    'What size should I take? I have wide feet',
    'Track my order ORD1002',
    'मुझे running के लिए जूते बताओ',
  ];

  // --- build the DOM ---
  var btn = document.createElement('button');
  btn.id = 'saa-btn'; btn.setAttribute('aria-label', 'Ask SoleKart AI');
  btn.innerHTML = '<span class="saa-dot" aria-hidden="true"></span><span>Ask AI</span>';
  var panel = document.createElement('div');
  panel.id = 'saa-panel'; panel.style.display = 'none';
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'SoleKart AI support chat');
  panel.innerHTML =
    '<div id="saa-head"><div class="saa-avatar">AI</div>' +
    '<div class="saa-head-text"><strong>SoleKart AI</strong>' +
    '<span class="saa-status"><i></i>Online — answers from the catalog</span></div>' +
    '<button class="saa-head-btn" id="saa-lang-btn" title="Language" aria-label="Choose language">Lang</button>' +
    '<button class="saa-head-btn" id="saa-call-btn" title="Voice support via Twilio" aria-label="Voice call support">Call</button>' +
    '<button class="saa-head-btn" id="saa-min" title="Minimize" aria-label="Minimize chat">–</button>' +
    '<button id="saa-close" aria-label="Close chat">✕</button></div>' +
    '<div id="saa-lang"></div>' +
    '<div id="saa-msgs"></div>' +
    '<div id="saa-composer">' +
    '<div id="saa-input-row">' +
    '<input id="saa-input" placeholder="Ask about a shoe, size, order…" autocomplete="off" aria-label="Ask the AI agent">' +
    '<button id="saa-voice-btn" title="Voice support via Twilio" aria-label="Voice call support">Call</button>' +
    '<button id="saa-send">Send</button></div>' +
    '<div class="saa-hint"><span>English · हिन्दी · मराठी + 4 more</span>' +
    '<button type="button" id="saa-human">Talk to a human</button></div>' +
    '</div>';
  document.body.appendChild(btn);
  document.body.appendChild(panel);

  var msgs = panel.querySelector('#saa-msgs');
  var input = panel.querySelector('#saa-input');

  // Language picker — hidden until LANG is tapped; the agent auto-detects
  // the language you actually type in. Picking one sends a greeting in it.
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
    b.onclick = function () {
      langDiv.querySelectorAll('.saa-lang-btn').forEach(function (x) { x.classList.remove('active'); });
      b.classList.add('active');
      langDiv.classList.remove('open');
      addMsg('user', greetings[l[0]]); send(greetings[l[0]]);
    };
    langDiv.appendChild(b);
  });
  panel.querySelector('#saa-lang-btn').onclick = function () {
    langDiv.classList.toggle('open');
  };
  panel.querySelector('#saa-human').onclick = function () { ask('Talk to human'); };

  function fmt(n) { return '₹' + Number(n).toLocaleString('en-IN'); }
  function discount(p) {
    if (!p.mrp || p.mrp <= p.price) return 0;
    return Math.round((1 - p.price / p.mrp) * 100);
  }
  function nowTime() {
    var d = new Date();
    var h = d.getHours(), m = d.getMinutes();
    var ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
    return h + ':' + (m < 10 ? '0' : '') + m + ' ' + ap;
  }

  function addMsg(who, text, products) {
    var row = document.createElement('div');
    row.className = 'saa-row saa-row-' + who;
    var meta = document.createElement('div');
    meta.className = 'saa-meta';
    meta.innerHTML = '<b></b><span></span>';
    meta.querySelector('b').textContent = who === 'user' ? 'You' : 'SoleKart AI';
    meta.querySelector('span').textContent = nowTime();
    var d = document.createElement('div');
    d.className = 'saa-msg saa-' + who;
    d.textContent = text;
    row.appendChild(meta); row.appendChild(d);
    msgs.appendChild(row);
    (products || []).forEach(function (p) {
      var c = document.createElement('div');
      c.className = 'saa-card';
      var off = discount(p);
      c.innerHTML = '<img src="' + p.image_url + '" alt="" loading="lazy">' +
        '<div class="saa-card-body">' +
        '<span class="saa-card-brand"></span>' +
        '<span class="saa-card-name"></span>' +
        '<span class="saa-card-meta"></span>' +
        '<span class="saa-card-priceline"><span class="saa-card-price"></span>' +
        (p.mrp > p.price ? '<span class="saa-card-mrp"></span>' : '') +
        (off ? '<span class="saa-card-off"></span>' : '') + '</span>' +
        '<span class="saa-card-rating">★ ' + p.rating + '</span>' +
        '<span class="saa-card-actions">' +
        '<button type="button" class="saa-card-view">View</button>' +
        '<button type="button" class="saa-card-add">Add</button>' +
        '</span></div>';
      c.querySelector('.saa-card-brand').textContent = p.brand;
      c.querySelector('.saa-card-name').textContent = p.name;
      c.querySelector('.saa-card-meta').textContent = p.category + ' · UK ' + (p.sizes || []).join(', ');
      c.querySelector('.saa-card-price').textContent = fmt(p.price);
      var mrpEl = c.querySelector('.saa-card-mrp');
      if (mrpEl) mrpEl.textContent = fmt(p.mrp);
      var offEl = c.querySelector('.saa-card-off');
      if (offEl) offEl.textContent = off + '% off';
      // View and Add both open the complete product PAGE because a UK size
      // is mandatory before anything goes in the bag. Close the panel first
      // so the page is fully visible.
      function openProduct(e) {
        if (e) e.stopPropagation();
        closePanel();
        if (window.ShoeStore && window.ShoeStore.openProduct) window.ShoeStore.openProduct(p.id);
      }
      c.querySelector('.saa-card-add').onclick = openProduct;
      c.querySelector('.saa-card-view').onclick = openProduct;
      c.onclick = function () { openProduct(null); };
      msgs.appendChild(c);
    });
    msgs.scrollTop = msgs.scrollHeight;
  }

  // Welcome state: calm hierarchy, one sentence, suggested questions.
  function showWelcome() {
    var w = document.createElement('div');
    w.className = 'saa-welcome';
    w.innerHTML =
      '<div class="saa-kicker">SoleKart Support</div>' +
      '<h2>How can I help?</h2>' +
      '<p>I explain and compare all 60 shoes, help with sizes, track orders ' +
      'and explain returns — in your language, from the real catalog.</p>' +
      '<div class="saa-suggest-label">Try asking</div>';
    SUGGESTED.forEach(function (q) {
      var b = document.createElement('button');
      b.className = 'saa-suggest'; b.type = 'button'; b.textContent = q;
      b.onclick = function () { ask(q); };
      w.appendChild(b);
    });
    msgs.appendChild(w);
    msgs.scrollTop = msgs.scrollHeight;
  }

  var sendPending = false; // rapid double-sends used to stack duplicate
  // typing indicators and answers. Send is disabled while a reply flies.
  var sendBtn = panel.querySelector('#saa-send');
  function send(text) {
    if (sendPending) return;
    sendPending = true; sendBtn.disabled = true;
    var typing = document.createElement('div');
    typing.className = 'saa-row saa-row-bot';
    typing.innerHTML = '<div class="saa-msg saa-bot saa-typing">Thinking' +
      '<span class="saa-sq"></span><span class="saa-sq"></span><span class="saa-sq"></span></div>';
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
      })
      .then(function () { sendPending = false; sendBtn.disabled = false; input.focus(); });
  }

  function ask(text) {
    if (panel.style.display === 'none') openPanel();
    addMsg('user', text); send(text);
  }

  function openPanel() {
    panel.style.display = 'flex';
    btn.style.display = 'none'; // panel replaces the launcher, never stacks on it
    if (!msgs.children.length) showWelcome();
    setTimeout(function () { input.focus(); }, 50);
  }
  // Minimize and close both keep the conversation in the DOM; reopening
  // restores it exactly, across page navigation too.
  function closePanel() {
    panel.style.display = 'none';
    btn.style.display = 'flex';
  }
  // The Voice answer is given by the widget itself (the agent brain has no
  // voice intent and used to answer with random shoe recommendations).
  function showVoiceInfo() {
    if (panel.style.display === 'none') openPanel();
    addMsg('bot', 'Voice support runs on Twilio — the same agent brain as this chat, spoken aloud in your language.\n\nCall the store number and just talk: ask about any shoe, your size, or an order, and the agent answers on the call. If it cannot help, it connects you to a human.\n\nTo go live, the store sets TWILIO_PHONE_NUMBER in .env and points it at the /voice webhook. Until then, chat here — it answers the same questions.');
  }

  sendBtn.onclick = function () {
    var v = input.value.trim();
    if (!v) return;
    addMsg('user', v); input.value = ''; send(v);
  };
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter') sendBtn.click(); });
  btn.onclick = function () {
    if (panel.style.display === 'none') openPanel();
    else closePanel();
  };
  panel.querySelector('#saa-close').onclick = closePanel;
  panel.querySelector('#saa-min').onclick = closePanel;
  panel.querySelector('#saa-voice-btn').onclick = showVoiceInfo;
  panel.querySelector('#saa-call-btn').onclick = showVoiceInfo;

  // Public handle so the store can drive the agent (hero button, Ask AI
  // per shoe). close() hides the panel before Quick View / navigation.
  window.SoleKartAgent = { open: openPanel, ask: ask, close: closePanel, voice: showVoiceInfo };
  window.ShoeStoreAgent = window.SoleKartAgent;
})();

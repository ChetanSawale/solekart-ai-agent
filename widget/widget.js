/* widget.js — embeddable Support AI chat widget (vanilla JS, no framework).
 *
 * Any store can add it with two lines:
 *   <link rel="stylesheet" href="https://<your-site>/widget.css">
 *   <script src="https://<your-site>/widget.js" data-api="https://<your-site>"></script>
 *
 * data-api = base URL of the server (defaults to the same origin).
 * It talks to POST /api/chat and renders product cards from productDetails.
 *
 * The agent is the hero of this widget: the floating button is prominent,
 * opening the chat shows suggested questions, and every agent answer can
 * carry inline product cards (price + MRP + discount + rating, Myntra-style).
 */
(function () {
  var API = (document.currentScript && document.currentScript.getAttribute('data-api')) || window.location.origin;

  var LANGS = [
    ['en', 'English'], ['hi', 'हिन्दी'], ['mr', 'मराठी'], ['ta', 'தமிழ்'],
    ['bn', 'বাংলা'], ['te', 'తెలుగు'], ['es', 'Español'],
  ];
  var QUICK = ['Track my order', 'Recommend shoes for running', 'What size should I take?', 'Return policy', 'Talk to human'];
  // Suggested questions shown the first time the chat opens (tap to ask).
  var SUGGESTED = [
    'Recommend shoes for running under ₹5000',
    'Compare Nike Air Zoom Runner and Adidas Ultraboost Flow',
    'What size should I take? I have wide feet',
    'Track my order ORD1002',
    'मुझे running के लिए जूते बताओ',
  ];

  // --- build the DOM ---
  var btn = document.createElement('button');
  btn.id = 'saa-btn'; btn.setAttribute('aria-label', 'Chat with the AI support agent');
  btn.innerHTML = '<span class="saa-dot" aria-hidden="true"></span><span class="saa-spark" aria-hidden="true">✦</span><span>AI Help<span class="saa-btn-sub">Ask in 7 languages</span></span>';
  var panel = document.createElement('div');
  panel.id = 'saa-panel'; panel.style.display = 'none';
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'AI support chat');
  panel.innerHTML =
    '<div id="saa-head"><div class="saa-avatar">✦</div>' +
    '<div class="saa-head-text"><strong>SoleKart AI Agent</strong>' +
    '<span class="saa-status"><i></i>Online · replies in your language · 7 languages</span></div>' +
    '<button class="saa-voice" id="saa-voice-btn" title="Voice support via Twilio">📞 Voice</button>' +
    '<button id="saa-close" aria-label="Close">✕</button></div>' +
    '<div id="saa-lang"></div>' +
    '<div id="saa-msgs"></div>' +
    '<div id="saa-quick"></div>' +
    '<div id="saa-input-row"><input id="saa-input" placeholder="Ask about shoes, orders, returns…" autocomplete="off" aria-label="Ask the AI agent"><button id="saa-send">Send</button></div>' +
    '<div class="saa-footnote">Answers come from the SoleKart catalog — prices &amp; stock are never guessed. Voice calls run on Twilio.</div>';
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
    // FIX: picking a language gave no visual feedback — the button looked
    // dead. It now shows as selected.
    b.onclick = function () {
      langDiv.querySelectorAll('.saa-lang-btn').forEach(function (x) { x.classList.remove('active'); });
      b.classList.add('active');
      addMsg('user', greetings[l[0]]); send(greetings[l[0]]);
    };
    langDiv.appendChild(b);
  });

  var quickDiv = panel.querySelector('#saa-quick');
  QUICK.forEach(function (q) {
    var b = document.createElement('button');
    b.className = 'saa-quick-btn'; b.textContent = q;
    b.onclick = function () { ask(q); };
    quickDiv.appendChild(b);
  });

  function fmt(n) { return '₹' + Number(n).toLocaleString('en-IN'); }
  function discount(p) {
    if (!p.mrp || p.mrp <= p.price) return 0;
    return Math.round((1 - p.price / p.mrp) * 100);
  }

  function addMsg(who, text, products) {
    var d = document.createElement('div');
    d.className = 'saa-msg saa-' + who;
    d.textContent = text;
    msgs.appendChild(d);
    (products || []).forEach(function (p) {
      var c = document.createElement('div');
      c.className = 'saa-card';
      var off = discount(p);
      c.innerHTML = '<img src="' + p.image_url + '" alt="" loading="lazy">' +
        '<div class="saa-card-body"><span class="saa-card-name"></span>' +
        '<span class="saa-card-meta"></span><br>' +
        '<span class="saa-card-price"></span> ' +
        (p.mrp > p.price ? '<span class="saa-card-mrp"></span> ' : '') +
        (off ? '<span class="saa-card-off"></span>' : '') + '<br>' +
        '<span class="saa-card-rating">★ ' + p.rating + '</span> ' +
        '<span class="saa-card-view">View →</span><br>' +
        '<button type="button" class="saa-card-add">Add to Bag</button></div>';
      c.querySelector('.saa-card-name').textContent = p.name;
      c.querySelector('.saa-card-meta').textContent = p.brand + ' · ' + p.category + ' · Sizes ' + (p.sizes || []).join(', ');
      c.querySelector('.saa-card-price').textContent = fmt(p.price);
      var mrpEl = c.querySelector('.saa-card-mrp');
      if (mrpEl) mrpEl.textContent = fmt(p.mrp);
      var offEl = c.querySelector('.saa-card-off');
      if (offEl) offEl.textContent = off + '% off';
      // FIX: agent cards used to be View-only — there was no Add to Bag, even
      // though the task calls for one. Both actions route through the product
      // modal because a UK size is mandatory before anything goes in the bag;
      // adding sizeless from the chat was one of the dead-end behaviours.
      // Also FIX: the chat panel floats above the modal (z-index), so the
      // modal used to open invisibly behind the panel. Close the panel first.
      c.querySelector('.saa-card-add').onclick = function (e) {
        e.stopPropagation();
        closePanel();
        if (window.ShoeStore && window.ShoeStore.openProduct) window.ShoeStore.openProduct(p.id);
      };
      c.onclick = function () {
        closePanel();
        if (window.ShoeStore && window.ShoeStore.openProduct) window.ShoeStore.openProduct(p.id);
      };
      msgs.appendChild(c);
    });
    msgs.scrollTop = msgs.scrollHeight;
  }

  function showSuggested() {
    var label = document.createElement('div');
    label.className = 'saa-suggest-label'; label.textContent = 'Try asking — tap one:';
    msgs.appendChild(label);
    SUGGESTED.forEach(function (q) {
      var b = document.createElement('button');
      b.className = 'saa-suggest'; b.type = 'button'; b.textContent = q;
      b.onclick = function () { ask(q); };
      msgs.appendChild(b);
    });
    msgs.scrollTop = msgs.scrollHeight;
  }

  var sendPending = false; // FIX: rapid double-sends used to stack duplicate
  // typing indicators and answers. The Send button is disabled while a
  // reply is in flight.
  var sendBtn = panel.querySelector('#saa-send');
  function send(text) {
    if (sendPending) return;
    sendPending = true; sendBtn.disabled = true;
    var typing = document.createElement('div');
    typing.className = 'saa-msg saa-bot saa-typing'; typing.textContent = 'Agent is typing';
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
    if (!msgs.children.length) {
      addMsg('bot', 'Hello! I\'m the SoleKart AI agent. Ask me about any shoe — running, sneakers, formal, sports — compare two shoes, check your size, or track your order. I reply in your language.');
      showSuggested();
    }
    setTimeout(function () { input.focus(); }, 50);
  }
  function closePanel() { panel.style.display = 'none'; }
  // FIX: the Voice button used to send "How do I talk to support on a voice
  // call?" to the agent — but the agent has no voice intent, so it answered
  // with random running-shoe recommendations. The voice answer is now given
  // by the widget itself (the agent brain is unchanged, as required).
  function showVoiceInfo() {
    if (panel.style.display === 'none') openPanel();
    addMsg('bot', '📞 Voice support runs on Twilio — the same agent brain as this chat, spoken aloud in your language.\n\nCall the store number and just talk: ask about any shoe, your size, or an order, and the agent answers on the call. If it cannot help, it connects you to a human.\n\nTo go live, the store sets TWILIO_PHONE_NUMBER in .env and points it at the /voice webhook. Until then, chat here — it answers the same questions.');
  }

  panel.querySelector('#saa-send').onclick = function () {
    var v = input.value.trim();
    if (!v) return;
    addMsg('user', v); input.value = ''; send(v);
  };
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter') panel.querySelector('#saa-send').click(); });
  btn.onclick = function () {
    if (panel.style.display === 'none') openPanel();
    else panel.style.display = 'none';
  };
  panel.querySelector('#saa-close').onclick = closePanel;
  panel.querySelector('#saa-voice-btn').onclick = showVoiceInfo;

  // Public handle so the store can drive the agent (hero button, product modal).
  // close() lets the store hide the panel before opening a modal/drawer —
  // the panel floats above them, so an open panel used to cover them.
  window.SoleKartAgent = { open: openPanel, ask: ask, close: closePanel, voice: showVoiceInfo };
  window.ShoeStoreAgent = window.SoleKartAgent;
})();

/* widget.js — embeddable Support AI voice-first widget (vanilla JS).
 *
 * Any store can add it with two lines:
 *   <link rel="stylesheet" href="https://<your-site>/widget.css">
 *   <script src="https://<your-site>/widget.js" data-api="https://<your-site>"></script>
 *
 * data-api = base URL of the server (defaults to the same origin).
 *
 * VOICE-FIRST (20 Dec 2026, user: "when i click on Ask ai it should show
 * pop up and should be able to talk in natural language not talk by
 * typing"): clicking Ask AI opens the popup in voice mode — big mic,
 * "Tap and talk", live transcript. Speech-to-text is the browser Web
 * Speech API (SpeechRecognition); the transcript goes to POST /api/chat
 * (Gemini text brain when GEMINI_API_KEY is set in .env, grounded
 * rule-based fallback otherwise — existing scaffold); the reply is
 * spoken aloud with speechSynthesis and shown with product rows, then
 * listening restarts for a natural conversation loop. Typing is only a
 * small "Type instead" fallback. This is NOT Gemini Live streaming —
 * that is the next step once the Gemini key arrives.
 *
 * SoleKart styling lives in widget.css (minimalist, white primary).
 */
(function () {
  var API = (document.currentScript && document.currentScript.getAttribute('data-api')) || window.location.origin;

  var LANGS = [
    ['en', 'English', 'en-IN'], ['hi', 'हिन्दी', 'hi-IN'], ['mr', 'मराठी', 'mr-IN'],
    ['ta', 'தமிழ்', 'ta-IN'], ['bn', 'বাংলা', 'bn-IN'], ['te', 'తెలుగు', 'te-IN'],
    ['es', 'Español', 'es-ES'],
  ];
  function bcp47(code) {
    for (var i = 0; i < LANGS.length; i++) if (LANGS[i][0] === code) return LANGS[i][2];
    return 'en-IN';
  }
  var SUGGESTED = [
    'Recommend shoes for running under ₹5000',
    'Compare Nike Air Zoom Runner and Adidas Ultraboost Flow',
    'What size should I take? I have wide feet',
    'Track my order ORD1002',
    'मुझे running के लिए जूते बताओ',
  ];

  // --- build the DOM ---
  var btn = document.createElement('button');
  btn.id = 'saa-btn'; btn.setAttribute('aria-label', 'Ask SoleKart AI by voice');
  btn.innerHTML = '<span class="saa-dot" aria-hidden="true"></span><span>Ask AI</span>';
  var panel = document.createElement('div');
  panel.id = 'saa-panel'; panel.style.display = 'none';
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'SoleKart AI voice assistant');
  panel.innerHTML =
    '<div id="saa-head"><div class="saa-avatar">AI</div>' +
    '<div class="saa-head-text"><strong>SoleKart AI</strong>' +
    '<span class="saa-status"><i></i><span id="saa-brain">Online — answers from the catalog</span></span></div>' +
    '<button class="saa-head-btn" id="saa-lang-btn" title="Language" aria-label="Choose language">Lang</button>' +
    '<button class="saa-head-btn" id="saa-min" title="Minimize" aria-label="Minimize chat">–</button>' +
    '<button id="saa-close" aria-label="Close chat">✕</button></div>' +
    '<div id="saa-lang"></div>' +
    // Voice stage: the popup opens here. Big mic, tap and talk.
    '<div id="saa-voice">' +
    '<div id="saa-voice-context" class="saa-hidden"></div>' +
    '<button id="saa-mic" type="button" aria-label="Tap and talk">' +
    '<span class="saa-mic-ring" aria-hidden="true"></span>' +
    '<svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>' +
    '</button>' +
    '<div id="saa-voice-prompt">Tap and talk</div>' +
    '<div id="saa-transcript" aria-live="polite"></div>' +
    '<div id="saa-voice-error" class="saa-hidden" role="alert"></div>' +
    '<div id="saa-voice-controls">' +
    '<label class="saa-voice-lang-label">Language ' +
    '<select id="saa-voice-lang" aria-label="Voice language"></select></label>' +
    '<button type="button" id="saa-stop" class="saa-hidden">Stop</button>' +
    '<button type="button" id="saa-end" class="saa-hidden">End conversation</button>' +
    '<button type="button" id="saa-type-toggle">Type instead</button>' +
    '</div></div>' +
    '<div id="saa-msgs"></div>' +
    '<div id="saa-composer" class="saa-hidden">' +
    '<div id="saa-input-row">' +
    '<input id="saa-input" placeholder="Ask about a shoe, size, order…" autocomplete="off" aria-label="Ask the AI agent">' +
    '<button id="saa-voice-btn" title="Talk instead" aria-label="Talk to the AI agent">Talk</button>' +
    '<button id="saa-send">Send</button></div>' +
    '<div class="saa-hint"><span>English · हिन्दी · मराठी + 4 more</span>' +
    '<button type="button" id="saa-human">Talk to a human</button></div>' +
    '</div>';
  document.body.appendChild(btn);
  document.body.appendChild(panel);

  var msgs = panel.querySelector('#saa-msgs');
  var input = panel.querySelector('#saa-input');
  var composer = panel.querySelector('#saa-composer');
  var brainEl = panel.querySelector('#saa-brain');
  var voiceStage = panel.querySelector('#saa-voice');
  var micBtn = panel.querySelector('#saa-mic');
  var promptEl = panel.querySelector('#saa-voice-prompt');
  var transcriptEl = panel.querySelector('#saa-transcript');
  var errorEl = panel.querySelector('#saa-voice-error');
  var contextEl = panel.querySelector('#saa-voice-context');
  var stopBtn = panel.querySelector('#saa-stop');
  var endBtn = panel.querySelector('#saa-end');
  var typeToggle = panel.querySelector('#saa-type-toggle');
  var langSelect = panel.querySelector('#saa-voice-lang');

  var currentLang = 'en';
  var pendingContext = '';   // e.g. shoe the user tapped Ask AI on; sent
                             // with their first spoken question, not shown
  var voiceState = 'idle';   // idle | listening | thinking | speaking
  var wantLoop = false;      // conversation active: re-listen after reply
  var recognition = null;
  var finalHandled = false;
  var speakQueue = [];
  var restartTimer = null;

  var RecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  var canListen = !!RecognitionCtor;
  var canSpeak = 'speechSynthesis' in window;

  LANGS.forEach(function (l) {
    var o = document.createElement('option');
    o.value = l[0]; o.textContent = l[1];
    langSelect.appendChild(o);
  });
  langSelect.value = currentLang;
  langSelect.onchange = function () { setLanguage(langSelect.value); };

  // Header language picker mirrors the voice selector.
  var langDiv = panel.querySelector('#saa-lang');
  LANGS.forEach(function (l) {
    var b = document.createElement('button');
    b.className = 'saa-lang-btn'; b.textContent = l[1]; b.dataset.lang = l[0];
    if (l[0] === currentLang) b.classList.add('active');
    b.onclick = function () { setLanguage(l[0]); langDiv.classList.remove('open'); };
    langDiv.appendChild(b);
  });
  panel.querySelector('#saa-lang-btn').onclick = function () { langDiv.classList.toggle('open'); };
  panel.querySelector('#saa-human').onclick = function () { ask('Talk to human'); };

  function setLanguage(code) {
    currentLang = code;
    langSelect.value = code;
    langDiv.querySelectorAll('.saa-lang-btn').forEach(function (x) {
      x.classList.toggle('active', x.dataset.lang === code);
    });
    if (voiceState === 'idle') setPrompt('Tap and talk');
  }

  function setPrompt(text) { promptEl.textContent = text; }
  function showError(text) {
    errorEl.textContent = text;
    errorEl.classList.remove('saa-hidden');
  }
  function clearError() { errorEl.textContent = ''; errorEl.classList.add('saa-hidden'); }
  function setBrain(source) {
    brainEl.textContent = source === 'gemini'
      ? 'Online — Gemini brain, answers from the catalog'
      : 'Online — catalog brain (Gemini key not in yet)';
  }
  function refreshBrain() {
    fetch(API + '/api/health').then(function (r) { return r.json(); })
      .then(function (d) { setBrain(d.llm); }).catch(function () { /* keep default */ });
  }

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
      function openProduct(e) {
        if (e) e.stopPropagation();
        stopVoice();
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

  function showWelcome() {
    var w = document.createElement('div');
    w.className = 'saa-welcome';
    w.innerHTML =
      '<div class="saa-kicker">SoleKart Support</div>' +
      '<h2>How can I help?</h2>' +
      '<p>Tap the mic and just talk — I explain and compare all 60 shoes, ' +
      'help with sizes, track orders and explain returns, in your language.</p>' +
      '<div class="saa-suggest-label">Or tap a question</div>';
    SUGGESTED.forEach(function (q) {
      var b = document.createElement('button');
      b.className = 'saa-suggest'; b.type = 'button'; b.textContent = q;
      b.onclick = function () { ask(q, { speak: true }); };
      w.appendChild(b);
    });
    msgs.appendChild(w);
    msgs.scrollTop = msgs.scrollHeight;
  }

  var sendPending = false;
  var sendBtn = panel.querySelector('#saa-send');
  // opts.speak: speak the reply aloud and keep the voice loop going.
  function send(text, opts) {
    opts = opts || {};
    if (sendPending) return Promise.resolve();
    sendPending = true; sendBtn.disabled = true;
    if (opts.speak) { voiceState = 'thinking'; renderVoiceState(); setPrompt('Thinking…'); }
    var typing = document.createElement('div');
    typing.className = 'saa-row saa-row-bot';
    typing.innerHTML = '<div class="saa-msg saa-bot saa-typing">Thinking' +
      '<span class="saa-sq"></span><span class="saa-sq"></span><span class="saa-sq"></span></div>';
    msgs.appendChild(typing); msgs.scrollTop = msgs.scrollHeight;
    var wireText = pendingContext ? pendingContext + ' ' + text : text;
    pendingContext = '';
    contextEl.classList.add('saa-hidden'); contextEl.textContent = '';
    return fetch(API + '/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: wireText }),
    })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        typing.remove();
        if (data.source) setBrain(data.source);
        if (data.language && LANGS.some(function (l) { return l[0] === data.language; })) {
          currentLang = data.language; langSelect.value = currentLang;
        }
        var reply = data.reply || 'Sorry, something went wrong.';
        addMsg('bot', reply, data.productDetails);
        voiceStage.classList.add('compact');
        endBtn.classList.remove('saa-hidden');
        if (opts.speak && wantLoop) speak(reply);
        else if (voiceState === 'thinking') { voiceState = 'idle'; renderVoiceState(); }
      })
      .catch(function () {
        typing.remove();
        addMsg('bot', 'Could not reach the support server. Is it running? (npm run dev)');
        voiceState = 'idle'; wantLoop = false; renderVoiceState();
        setPrompt('Tap and talk');
      })
      .then(function () { sendPending = false; sendBtn.disabled = false; });
  }

  function ask(text, opts) {
    if (opts && opts.speak) wantLoop = true;
    if (panel.style.display === 'none') openPanel();
    addMsg('user', text);
    return send(text, opts || {});
  }

  // ---------- voice: listen ----------
  function renderVoiceState() {
    voiceStage.dataset.state = voiceState;
    micBtn.classList.toggle('listening', voiceState === 'listening');
    micBtn.classList.toggle('speaking', voiceState === 'speaking');
    micBtn.setAttribute('aria-label',
      voiceState === 'listening' ? 'Listening — tap to stop' :
      voiceState === 'speaking' ? 'Speaking — tap to interrupt and talk' : 'Tap and talk');
    var active = voiceState === 'listening' || voiceState === 'speaking' || voiceState === 'thinking';
    stopBtn.classList.toggle('saa-hidden', !active);
  }

  function unsupportedMessage() {
    if (!window.isSecureContext) {
      return 'Voice needs a secure page (HTTPS or localhost). You can type instead below.';
    }
    return 'Voice talking is not supported in this browser. Please use Chrome or Edge, or type instead below.';
  }

  function startListening() {
    clearError();
    if (!canListen) {
      showError(unsupportedMessage());
      showComposer();
      return;
    }
    stopSpeaking();
    if (recognition) { try { recognition.abort(); } catch (e) { /* already stopped */ } }
    recognition = new RecognitionCtor();
    recognition.lang = bcp47(currentLang);
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;
    finalHandled = false;
    var sawError = false;

    recognition.onresult = function (event) {
      var interim = '', finalText = '';
      for (var i = event.resultIndex; i < event.results.length; i++) {
        var res = event.results[i];
        if (res.isFinal) finalText += res[0].transcript;
        else interim += res[0].transcript;
      }
      transcriptEl.textContent = finalText || interim;
      if (finalText.trim() && !finalHandled) {
        finalHandled = true;
        wantLoop = true;
        addMsg('user', finalText.trim());
        send(finalText.trim(), { speak: true });
      }
    };
    recognition.onerror = function (event) {
      sawError = true;
      voiceState = 'idle'; wantLoop = false; renderVoiceState();
      setPrompt('Tap and talk');
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        showError('Microphone permission was blocked. Allow the mic in your browser address bar, then tap the mic again — or type instead below.');
        showComposer();
      } else if (event.error === 'no-speech') {
        showError('I did not hear anything. Tap the mic and speak again.');
      } else if (event.error === 'audio-capture') {
        showError('No microphone was found on this device. You can type instead below.');
        showComposer();
      } else if (event.error === 'network') {
        showError('Voice recognition needs an internet connection and it dropped. Tap the mic to retry, or type instead.');
      } else if (event.error !== 'aborted') {
        showError('Voice stopped (' + event.error + '). Tap the mic to try again, or type instead.');
      }
    };
    recognition.onend = function () {
      recognition = null;
      if (voiceState === 'listening' && !finalHandled && !sawError) {
        voiceState = 'idle'; renderVoiceState();
        setPrompt('Tap and talk');
        if (!transcriptEl.textContent.trim()) {
          showError('I did not hear anything. Tap the mic and speak again.');
        }
      }
    };
    try {
      recognition.start();
      voiceState = 'listening'; wantLoop = true;
      transcriptEl.textContent = '';
      setPrompt('Listening… speak now');
      renderVoiceState();
    } catch (e) {
      voiceState = 'idle'; renderVoiceState();
      showError('Could not start the microphone. Tap again, or type instead below.');
      showComposer();
    }
  }

  function stopListening() {
    if (recognition) { try { recognition.abort(); } catch (e) { /* noop */ } recognition = null; }
    if (voiceState === 'listening') voiceState = 'idle';
  }

  // ---------- voice: speak ----------
  function pickVoice(langCode) {
    if (!canSpeak) return null;
    var voices = window.speechSynthesis.getVoices() || [];
    var want = bcp47(langCode).toLowerCase();
    var prefix = want.split('-')[0];
    return voices.filter(function (v) { return v.lang && v.lang.toLowerCase() === want; })[0] ||
           voices.filter(function (v) { return v.lang && v.lang.toLowerCase().indexOf(prefix) === 0; })[0] ||
           null;
  }
  if (canSpeak && window.speechSynthesis.onvoiceschanged !== undefined) {
    window.speechSynthesis.onvoiceschanged = function () { /* voices warm up */ };
  }

  function speak(text) {
    if (!canSpeak) {
      voiceState = 'idle'; renderVoiceState(); setPrompt('Tap and talk');
      return;
    }
    stopSpeaking();
    // Speak sentence by sentence: one long utterance gets cut off by Chrome.
    var clean = String(text).replace(/[*_#>`]/g, '').replace(/\s+/g, ' ').trim();
    speakQueue = clean.match(/[^.!?।]+[.!?।]*/g) || [clean];
    voiceState = 'speaking'; renderVoiceState();
    setPrompt('Speaking… tap the mic to interrupt');
    speakNext();
  }
  function speakNext() {
    if (!speakQueue.length) {
      voiceState = 'idle'; renderVoiceState();
      if (wantLoop && panel.style.display !== 'none' && canListen) {
        setPrompt('Your turn — listening…');
        restartTimer = setTimeout(function () {
          if (wantLoop && panel.style.display !== 'none' && voiceState === 'idle') startListening();
        }, 400);
      } else {
        setPrompt('Tap and talk');
      }
      return;
    }
    var u = new SpeechSynthesisUtterance(speakQueue.shift());
    u.lang = bcp47(currentLang);
    var v = pickVoice(currentLang);
    if (v) u.voice = v;
    u.rate = 1;
    u.onend = function () { if (voiceState === 'speaking') speakNext(); };
    u.onerror = function () { if (voiceState === 'speaking') speakNext(); };
    window.speechSynthesis.speak(u);
  }
  function stopSpeaking() {
    speakQueue = [];
    if (restartTimer) { clearTimeout(restartTimer); restartTimer = null; }
    if (canSpeak) window.speechSynthesis.cancel();
    if (voiceState === 'speaking') voiceState = 'idle';
  }

  // Stop = halt mic + speech, keep conversation. End = reset to welcome.
  function stopVoice() {
    wantLoop = false;
    stopListening();
    stopSpeaking();
    voiceState = 'idle'; renderVoiceState();
    setPrompt('Tap and talk');
  }
  function endConversation() {
    stopVoice();
    pendingContext = '';
    contextEl.classList.add('saa-hidden'); contextEl.textContent = '';
    transcriptEl.textContent = '';
    clearError();
    msgs.innerHTML = '';
    voiceStage.classList.remove('compact');
    endBtn.classList.add('saa-hidden');
    showWelcome();
  }

  micBtn.onclick = function () {
    if (voiceState === 'listening') { stopVoice(); return; }
    // Speaking/thinking: tap interrupts and starts listening.
    wantLoop = true;
    startListening();
  };
  stopBtn.onclick = stopVoice;
  endBtn.onclick = endConversation;

  function showComposer() {
    composer.classList.remove('saa-hidden');
    typeToggle.textContent = 'Hide typing';
    setTimeout(function () { input.focus(); }, 50);
  }
  function hideComposer() {
    composer.classList.add('saa-hidden');
    typeToggle.textContent = 'Type instead';
  }
  typeToggle.onclick = function () {
    if (composer.classList.contains('saa-hidden')) showComposer();
    else hideComposer();
  };

  // ---------- panel open/close ----------
  function openPanel() {
    panel.style.display = 'flex';
    btn.style.display = 'none';
    if (!msgs.children.length) showWelcome();
    refreshBrain();
    if (!canListen) {
      showError(unsupportedMessage());
      showComposer();
    }
    renderVoiceState();
    setTimeout(function () { micBtn.focus(); }, 50);
  }
  // Minimize/close keep the conversation; voice stops so the mic is
  // never live behind a hidden panel.
  function closePanel() {
    stopVoice();
    panel.style.display = 'none';
    btn.style.display = 'flex';
  }
  // Ask AI on a shoe: open in voice mode with that shoe as context, so
  // the user can just talk ("is it good for running?").
  function openWithContext(context, label) {
    pendingContext = context || '';
    if (label) {
      contextEl.textContent = 'Talking about: ' + label;
      contextEl.classList.remove('saa-hidden');
    }
    openPanel();
    setPrompt('Tap and talk — ask me about this shoe');
  }
  function showVoiceInfo() {
    openPanel();
    addMsg('bot', 'Just tap the mic above and talk — I listen, answer from the catalog, and speak back in your language. English, हिन्दी and मराठी work best in Chrome.\n\nPhone-call voice on Twilio is the next step once the store number is set in .env.');
  }

  sendBtn.onclick = function () {
    var v = input.value.trim();
    if (!v) return;
    addMsg('user', v); input.value = ''; send(v, {});
  };
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter') sendBtn.click(); });
  btn.onclick = function () {
    if (panel.style.display === 'none') openPanel();
    else closePanel();
  };
  panel.querySelector('#saa-close').onclick = closePanel;
  panel.querySelector('#saa-min').onclick = closePanel;
  panel.querySelector('#saa-voice-btn').onclick = function () { hideComposer(); startListening(); };
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && panel.style.display !== 'none') closePanel();
  });

  // Public handle so the store can drive the agent.
  window.SoleKartAgent = {
    open: openPanel, ask: ask, close: closePanel,
    voice: function () { openPanel(); },
    openWithContext: openWithContext,
  };
  window.ShoeStoreAgent = window.SoleKartAgent;
})();

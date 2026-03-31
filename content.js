(function() {
  // ── Guard ──
  if (window.focusReadLoaded) return;
  window.focusReadLoaded = true;

  // ── State ──
  let words = [];
  let currentIndex = 0;
  let isPlaying = false;
  let isActivated = false;
  let utterance = null;
  let speedRate = 1.0;
  let selectedVoice = null;

  // ── Listen for messages from popup.js ──
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'activate') {
      speedRate = message.speed;
      selectedVoice = message.voice;
      activate();
      sendResponse({ status: 'activated' });
    }
    if (message.action === 'stop') {
      stopReading();
      sendResponse({ status: 'stopped' });
    }
    if (message.action === 'updateSpeed') {
      speedRate = message.speed;
      if (isPlaying) { stopReading(); playFrom(currentIndex); }
      sendResponse({ status: 'updated' });
    }
  });

  // ── Activation ──
  function activate() {
  if (isActivated) return;
  isActivated = true;

  injectWords();
  injectToolbar();
}

  function injectToolbar() {
    // Don't inject twice
    if (document.getElementById('focusread-toolbar')) return;

    const toolbar = document.createElement('div');
    toolbar.id = 'focusread-toolbar';
    toolbar.innerHTML = `
      <button class="fr-primary" id="fr-playpause">▶ Play</button>
      <button id="fr-stop">■ Stop</button>
      <div class="fr-divider"></div>
      <button id="fr-back10">« 10</button>
      <button id="fr-back1">‹ 1</button>
      <button id="fr-fwd1">1 ›</button>
      <button id="fr-fwd10">10 »</button>
      <div class="fr-divider"></div>
      <label>Speed</label>
      <input type="range" id="fr-speedRange" min="0.5" max="3" step="0.1" value="1.0">
      <input type="number" id="fr-speedVal" min="0.5" max="3" step="0.1" value="1.0">
      <div class="fr-divider"></div>
      <span class="fr-status" id="fr-status">Click a word</span>
      <button id="fr-close">✕</button>
    `;

    document.body.appendChild(toolbar);

    // Button events
    document.getElementById('fr-playpause').addEventListener('click', () => {
      if (isPlaying) {
        pauseReading();
      } else {
        playFrom(currentIndex);
      }
    });

    document.getElementById('fr-stop').addEventListener('click', () => {
      stopReading();
      setStatus('Stopped');
    });

    document.getElementById('fr-back10').addEventListener('click', () => skipWords(-10));
    document.getElementById('fr-back1').addEventListener('click', () => skipWords(-1));
    document.getElementById('fr-fwd1').addEventListener('click', () => skipWords(1));
    document.getElementById('fr-fwd10').addEventListener('click', () => skipWords(10));

    document.getElementById('fr-close').addEventListener('click', () => {
      stopReading();
      toolbar.remove();
      isActivated = false;
      window.focusReadLoaded = false;
    });

    // Speed controls
    document.getElementById('fr-speedRange').addEventListener('input', () => {
      speedRate = parseFloat(document.getElementById('fr-speedRange').value);
      document.getElementById('fr-speedVal').value = speedRate.toFixed(1);
      if (isPlaying) { stopReading(); playFrom(currentIndex); }
    });

    document.getElementById('fr-speedVal').addEventListener('change', () => {
      speedRate = Math.min(3, Math.max(0.5, parseFloat(document.getElementById('fr-speedVal').value)));
      document.getElementById('fr-speedRange').value = speedRate;
      document.getElementById('fr-speedVal').value = speedRate.toFixed(1);
      if (isPlaying) { stopReading(); playFrom(currentIndex); }
    });
  }

  // ── Inject clickable word spans into the page ──
  function injectWords() {
    const elements = [...document.querySelectorAll('p, h1, h2, h3, h4, li, blockquote')]
      .filter(el => el.textContent.trim().length > 40);

    console.log('FocusRead: found', elements.length, 'elements');

    words = [];
    let wordIdx = 0;

    elements.forEach(el => {
      const originalText = el.textContent.trim();
      if (!originalText) return;

      el.innerHTML = '';
      const tokens = originalText.split(/(\s+)/);

      tokens.forEach(tok => {
        if (/^\s+$/.test(tok)) {
          el.appendChild(document.createTextNode(tok));
          return;
        }
        if (!tok) return;

        const span = document.createElement('span');
        span.className = 'focusread-word';
        span.textContent = tok;
        const idx = wordIdx;
        span.dataset.index = idx;
        span.addEventListener('click', () => clickStart(idx));
        words.push({ text: tok, el: span, index: idx });
        el.appendChild(span);
        wordIdx++;
      });
    });

    console.log('FocusRead: created', words.length, 'word spans');
  }

  // ── Click to start from a word ──
  function clickStart(idx) {
    if (isPlaying) {
      stopReading();
      setTimeout(() => playFrom(idx), 80);
    } else {
      highlightWord(idx);
      currentIndex = idx;
    }
  }

  // ── Playback ──
  function playFrom(idx) {
    if (idx >= words.length) { finishReading(); return; }
    isPlaying = true;
    document.getElementById('fr-playpause').textContent = '⏸ Pause';
    setStatus('Reading...');

    const chunk = words.slice(idx, idx + 120).map(w => w.text).join(' ');
    utterance = new SpeechSynthesisUtterance(chunk);
    utterance.rate = speedRate;
    utterance.pitch = 1.0;

    const voices = speechSynthesis.getVoices();
    const match = voices.find(v => v.name === selectedVoice);
    if (match) utterance.voice = match;

    let chunkStartIdx = idx;
    utterance.onboundary = (e) => {
      if (e.name !== 'word') return;
      const charIdx = e.charIndex;
      let counted = 0;
      let wIdx = 0;
      const chunkWords = chunk.split(/\s+/);
      for (let i = 0; i < chunkWords.length; i++) {
        if (counted >= charIdx) { wIdx = i; break; }
        counted += chunkWords[i].length + 1;
        wIdx = i;
      }
      const absIdx = chunkStartIdx + wIdx;
      highlightWord(absIdx);
      currentIndex = absIdx;
    };

    utterance.onend = () => {
      const nextIdx = idx + 120;
      if (nextIdx < words.length && isPlaying) {
        playFrom(nextIdx);
      } else {
        finishReading();
      }
    };

    utterance.onerror = (e) => {
      if (e.error !== 'interrupted') {
        isPlaying = false;
      }
    };

    speechSynthesis.speak(utterance);
  }

  function stopReading() {
    isPlaying = false;
    speechSynthesis.cancel();
  }
  function pauseReading() {
  isPlaying = false;
  speechSynthesis.pause();
  document.getElementById('fr-playpause').textContent = '▶ Resume';
  setStatus('Paused');
  }

  function skipWords(n) {
    const wasPlaying = isPlaying;
    stopReading();
    currentIndex = Math.max(0, Math.min(words.length - 1, currentIndex + n));
    highlightWord(currentIndex);
    if (wasPlaying) setTimeout(() => playFrom(currentIndex), 80);
  }

  function setStatus(msg) {
    const el = document.getElementById('fr-status');
    if (el) el.textContent = msg;
  }

  function finishReading() {
    isPlaying = false;
    document.getElementById('fr-playpause').textContent = '▶ Play';
    setStatus('Finished ✓');
    words.forEach(w => {
      w.el.classList.remove('focusread-current');
      w.el.classList.add('focusread-read');
    });
  }

  function highlightWord(idx) {
    const prev = document.querySelector('.focusread-current');
    if (prev) {
      prev.classList.remove('focusread-current');
      prev.classList.add('focusread-read');
    }
    if (words[idx]) {
      words[idx].el.classList.add('focusread-current');
      words[idx].el.classList.remove('focusread-read');
      words[idx].el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

})();
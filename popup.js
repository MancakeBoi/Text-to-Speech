let voices = [];
let selectedVoice = null;

function loadVoices() {
  voices = speechSynthesis.getVoices().filter(v => v.lang.startsWith('en'));
  const sel = document.getElementById('voiceSelect');
  sel.innerHTML = '';
  voices.forEach((v, i) => {
    const opt = document.createElement('option');
    opt.value = v.name;
    opt.textContent = `${v.name} (${v.lang})`;
    sel.appendChild(opt);
  });
  const pref = voices.findIndex(v => /natural|neural|premium|enhanced/i.test(v.name));
  if (pref > -1) { sel.value = voices[pref].name; selectedVoice = voices[pref].name; }
  else if (voices[0]) { selectedVoice = voices[0].name; }
}

speechSynthesis.addEventListener('voiceschanged', loadVoices);
loadVoices();

// ── Speed controls ──
function updateSpeed(source) {
  const slider = document.getElementById('speedRange');
  const input = document.getElementById('speedVal');

  if (source === 'slider') {
    input.value = parseFloat(slider.value).toFixed(1);
  } else {
    const clamped = Math.min(3, Math.max(0.5, parseFloat(input.value)));
    input.value = clamped.toFixed(1);
    slider.value = clamped;
  }

  // Tell content.js the speed changed
  sendMessage({ action: 'updateSpeed', speed: parseFloat(input.value) });
}

document.getElementById('speedRange').addEventListener('input', () => updateSpeed('slider'));
document.getElementById('speedVal').addEventListener('change', () => updateSpeed('input'));
document.getElementById('voiceSelect').addEventListener('change', () => {
  selectedVoice = document.getElementById('voiceSelect').value;
});

// ── Buttons ──
document.getElementById('btnActivate').addEventListener('click', () => {
  const speed = parseFloat(document.getElementById('speedVal').value);

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (!tabs[0]) return;

    // Manually inject content.js and content.css into the page
    chrome.scripting.insertCSS({
      target: { tabId: tabs[0].id },
      files: ['content.css']
    }).then(() => {
      return chrome.scripting.executeScript({
        target: { tabId: tabs[0].id },
        files: ['content.js']
      });
    }).then(() => {
      // Now send the activate message
      chrome.tabs.sendMessage(tabs[0].id, {
        action: 'activate',
        speed: speed,
        voice: selectedVoice
      });
      setStatus('Click any word to start reading');
    }).catch(err => {
      setStatus('Error: ' + err.message);
      console.error(err);
    });
  });
});

document.getElementById('btnStop').addEventListener('click', () => {
  sendMessage({ action: 'stop' });
  setStatus('Stopped');
});

// ── Messaging ──
function sendMessage(message) {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (!tabs[0]) return;
    chrome.tabs.sendMessage(tabs[0].id, message, (response) => {
      if (chrome.runtime.lastError) {
        console.log('Message error:', chrome.runtime.lastError.message);
        setStatus('Error: ' + chrome.runtime.lastError.message);
      }
    });
  });
}

// ── Status ──
function setStatus(msg) {
  document.getElementById('status').textContent = msg;
}
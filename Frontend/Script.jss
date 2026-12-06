// ===== 1. API KEY & SMART MODELS =====
let API_KEY = localStorage.getItem('jarvis_key');
if (!API_KEY) {
  const enteredKey = prompt('Enter your Gemini API Key:');
  if (enteredKey && enteredKey.trim()) {
    API_KEY = enteredKey.trim();
    localStorage.setItem('jarvis_key', API_KEY);
  }
}

const MODELS = [
  "gemini-3.5-flash",
  "gemini-3.1-flash-lite",
  "gemini-flash-latest"
];

// ===== 2. MEMORY SYSTEM =====
let MEMORY = [];
try {
  const parsed = JSON.parse(localStorage.getItem('jarvis_memory') || '[]');
  if (Array.isArray(parsed)) {
    MEMORY = parsed.filter(
      m => m && (m.role === 'user' || m.role === 'model') && typeof m.text === 'string' && m.text.trim() !== ''
    );
  }
} catch {
  MEMORY = [];
}

function saveMemory() {
  try {
    localStorage.setItem('jarvis_memory', JSON.stringify(MEMORY.slice(-50)));
  } catch (e) {
    console.warn('Could not save memory to localStorage:', e);
  }
}

const chat = document.getElementById('chat');
const input = document.getElementById('msg');
const sendBtn = document.getElementById('send');
const micBtn = document.getElementById('mic-btn');
const clearBtn = document.getElementById('clear-btn');
const camBtn = document.getElementById('cam-btn');
const imgInput = document.getElementById('img-input');

MEMORY.forEach(m => {
  add((m.role === 'user' ? 'YOU: ' : 'J.A.R.V.I.S: ') + m.text, m.role === 'user' ? 'user' : 'ai');
});

function extractReplyText(data) {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts.map(p => p?.text || '').join('').trim();
}

// ===== 3. GEMINI BRAIN (MEMORY INTEGRATED) =====
async function callGemini(p) {
  if (!API_KEY) {
    throw new Error('Gemini API Key is missing. Reload and enter a valid API key.');
  }

  const contents = MEMORY.slice(-12).map(m => ({
    role: m.role,
    parts: [{ text: m.text }]
  }));
  contents.push({ role: 'user', parts: [{ text: p }] });

  let lastErr = new Error('All models failed to respond.');

  for (const m of MODELS) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(API_KEY)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents })
        }
      );

      const data = await res.json();

      if (!res.ok || data.error) {
        const msg = data?.error?.message || `HTTP ${res.status} error`;
        lastErr = new Error(msg);
        if (/high demand|temporar|quota|rate|unavailable|deprecated|not found|overloaded/i.test(msg)) {
          continue;
        }
        throw lastErr;
      }

      const text = extractReplyText(data);
      if (!text) {
        lastErr = new Error('Empty response received from model.');
        continue;
      }

      return text;
    } catch (e) {
      lastErr = e instanceof Error ? e : new Error(String(e));
    }
  }

  throw lastErr;
}

async function askGemini(p) {
  const aiMsgEl = add('J.A.R.V.I.S: Thinking...', 'ai');
  try {
    const reply = await callGemini(p);
    MEMORY.push({ role: 'user', text: p });
    MEMORY.push({ role: 'model', text: reply });
    saveMemory();
    if (aiMsgEl) aiMsgEl.innerText = 'J.A.R.V.I.S: ' + reply;
    speak(reply);
  } catch (e) {
    if (aiMsgEl) aiMsgEl.innerText = 'J.A.R.V.I.S: ERROR - ' + e.message;
  }
}

// ===== 4. VISION ENGINE (EYES) =====
if (camBtn && imgInput) {
  camBtn.onclick = () => imgInput.click();

  imgInput.onchange = () => {
    const file = imgInput.files && imgInput.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const resultStr = String(reader.result || '');
      const base64 = resultStr.includes(',') ? resultStr.split(',')[1] : '';
      if (!base64) {
        add('J.A.R.V.I.S: ERROR - Could not read image data.', 'ai');
        return;
      }

      const q = input && input.value.trim() ? input.value.trim() : 'What do you see? Describe briefly.';
      add('YOU: [IMAGE] ' + q, 'user');
      if (input) input.value = '';
      askVision(base64, file.type || 'image/jpeg', q);
      imgInput.value = '';
    };
    reader.onerror = () => {
      add('J.A.R.V.I.S: ERROR - Failed to load image file.', 'ai');
    };
    reader.readAsDataURL(file);
  };
}

async function askVision(base64, mime, q) {
  if (!API_KEY) {
    add('J.A.R.V.I.S: ERROR - Gemini API Key is missing.', 'ai');
    return;
  }

  const aiMsgEl = add('J.A.R.V.I.S: Analyzing image...', 'ai');
  let lastErr = new Error('Vision request failed.');

  for (const m of MODELS) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(API_KEY)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{
              role: 'user',
              parts: [
                { text: q },
                { inline_data: { mime_type: mime, data: base64 } }
              ]
            }]
          })
        }
      );

      const data = await res.json();

      if (!res.ok || data.error) {
        const msg = data?.error?.message || `HTTP ${res.status} error`;
        lastErr = new Error(msg);
        if (/high demand|temporar|quota|rate|unavailable|deprecated|not found|overloaded/i.test(msg)) {
          continue;
        }
        throw lastErr;
      }

      const reply = extractReplyText(data);
      if (!reply) {
        lastErr = new Error('Empty vision response received.');
        continue;
      }

      MEMORY.push({ role: 'user', text: `[Image Question] ${q}` });
      MEMORY.push({ role: 'model', text: reply });
      saveMemory();

      if (aiMsgEl) aiMsgEl.innerText = 'J.A.R.V.I.S: ' + reply;
      speak(reply);
      return;
    } catch (e) {
      lastErr = e instanceof Error ? e : new Error(String(e));
    }
  }

  if (aiMsgEl) aiMsgEl.innerText = 'J.A.R.V.I.S: ERROR - ' + lastErr.message;
}

// ===== 5. VOICE & UTILS =====
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SR && micBtn) {
  const rec = new SR();
  rec.lang = 'en-US';
  rec.interimResults = false;

  rec.onresult = e => {
    const t = e?.results?.[0]?.[0]?.transcript?.trim();
    if (!t) return;
    add('YOU: ' + t, 'user');
    askGemini(t);
  };

  rec.onerror = e => {
    console.warn('Speech recognition error:', e.error);
    micBtn.innerText = '🎤';
  };

  micBtn.onclick = () => {
    try {
      rec.start();
      micBtn.innerText = 'LISTENING...';
    } catch {
      micBtn.innerText = '🎤';
    }
  };

  rec.onend = () => {
    micBtn.innerText = '🎤';
  };
}

let voices = [];
function loadVoices() {
  if ('speechSynthesis' in window) {
    voices = speechSynthesis.getVoices();
  }
}
loadVoices();
if ('speechSynthesis' in window) {
  speechSynthesis.onvoiceschanged = loadVoices;
}

function speak(t) {
  if (!('speechSynthesis' in window) || !t) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(t);
    u.rate = 1.05;
    u.pitch = 0.85;
    const v = voices.find(voice => voice.lang && voice.lang.toLowerCase().startsWith('en'));
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  } catch (e) {
    console.warn('TTS error:', e);
  }
}

function handleSend() {
  if (!input) return;
  const t = input.value.trim();
  if (!t) return;
  add('YOU: ' + t, 'user');
  input.value = '';
  askGemini(t);
}

if (sendBtn) {
  sendBtn.onclick = handleSend;
}

if (input) {
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  });
}

if (clearBtn) {
  clearBtn.onclick = () => {
    MEMORY = [];
    saveMemory();
    if (chat) chat.innerHTML = '';
    add('SYSTEM: Memory cleared.', 'ai');
  };
}

function add(t, w) {
  if (!chat) return null;
  const d = document.createElement('div');
  d.className = 'msg ' + w;
  d.innerText = t;
  chat.appendChild(d);
  chat.scrollTop = chat.scrollHeight;
  return d;
}

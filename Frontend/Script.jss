// ===== 1. API KEY & SMART MODELS =====
let API_KEY = localStorage.getItem('jarvis_key');
if (!API_KEY) {
  API_KEY = prompt('Enter your Gemini API Key:');
  if (API_KEY) localStorage.setItem('jarvis_key', API_KEY.trim());
}

const MODELS = [
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-1.5-flash'
];

// ===== 2. MEMORY SYSTEM =====
let MEMORY = JSON.parse(localStorage.getItem('jarvis_memory') || '[]');
function saveMemory() {
  localStorage.setItem('jarvis_memory', JSON.stringify(MEMORY));
}

const chat = document.getElementById('chat');
const input = document.getElementById('msg');
const micBtn = document.getElementById('mic-btn');
const clearBtn = document.getElementById('clear-btn');
const camBtn = document.getElementById('cam-btn');
const imgInput = document.getElementById('img-input');

function add(text, who) {
  const d = document.createElement('div');
  d.className = 'msg ' + who;
  d.innerText = text;
  chat.appendChild(d);
  chat.scrollTop = chat.scrollHeight;
  return d;
}

// Restore previous chat
MEMORY.forEach(m => {
  add((m.role === 'user' ? 'YOU: ' : 'J.A.R.V.I.S: ') + m.text, m.role === 'user' ? 'user' : 'ai');
});

// ===== 3. GEMINI BRAIN (MEMORY INTEGRATED) =====
async function callGemini(promptText) {
  if (!API_KEY) throw new Error('API Key missing. Reload and enter your key.');

  const contents = MEMORY.slice(-12).map(m => ({
    role: m.role,
    parts: [{ text: m.text }]
  }));
  contents.push({ role: 'user', parts: [{ text: promptText }] });

  let lastErr = null;
  for (const m of MODELS) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents })
        }
      );
      const data = await res.json();
      if (data.error) {
        lastErr = new Error(data.error.message);
        if (/high demand|temporar|quota|rate|unavailable|deprecated|not found/i.test(data.error.message)) {
          continue;
        }
        throw lastErr;
      }
      const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (reply) return reply;
      throw new Error('Empty response from model.');
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('All models failed.');
}

async function askGemini(promptText) {
  const statusEl = add('J.A.R.V.I.S: Thinking...', 'ai');
  try {
    const reply = await callGemini(promptText);
    MEMORY.push({ role: 'user', text: promptText });
    MEMORY.push({ role: 'model', text: reply });
    saveMemory();
    statusEl.innerText = 'J.A.R.V.I.S: ' + reply;
    speak(reply);
  } catch (e) {
    statusEl.innerText = 'J.A.R.V.I.S: ERROR - ' + e.message;
  }
}

// ===== 4. VISION ENGINE (EYES) =====
if (camBtn && imgInput) {
  camBtn.onclick = () => imgInput.click();
  imgInput.onchange = () => {
    const file = imgInput.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = reader.result.split(',')[1];
      const q = input.value.trim() || 'What do you see? Describe briefly.';
      add('YOU: [IMAGE] ' + q, 'user');
      input.value = '';
      askVision(base64, file.type, q);
    };
    reader.readAsDataURL(file);
  };
}

async function askVision(base64, mime, q) {
  const statusEl = add('J.A.R.V.I.S: Analyzing image...', 'ai');
  let lastErr = null;
  for (const m of MODELS) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{
              parts: [
                { text: q },
                { inline_data: { mime_type: mime, data: base64 } }
              ]
            }]
          })
        }
      );
      const data = await res.json();
      if (data.error) {
        lastErr = new Error(data.error.message);
        if (/high demand|temporar|quota|rate|unavailable|deprecated|not found/i.test(data.error.message)) {
          continue;
        }
        throw lastErr;
      }
      const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (reply) {
        statusEl.innerText = 'J.A.R.V.I.S: ' + reply;
        speak(reply);
        return;
      }
      throw new Error('Empty vision response.');
    } catch (e) {
      lastErr = e;
    }
  }
  statusEl.innerText = 'J.A.R.V.I.S: ERROR - ' + (lastErr?.message || 'Vision failed.');
}

// ===== 5. VOICE & UTILS =====
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SR && micBtn) {
  const rec = new SR();
  rec.lang = 'en-US';
  rec.onresult = (e) => {
    const t = e.results[0][0].transcript;
    add('YOU: ' + t, 'user');
    askGemini(t);
  };
  micBtn.onclick = () => {
    rec.start();
    micBtn.innerText = 'LISTENING...';
  };
  rec.onend = () => {
    micBtn.innerText = '🎤';
  };
}

let voices = [];
function loadVoices() {
  voices = speechSynthesis.getVoices();
}
loadVoices();
speechSynthesis.onvoiceschanged = loadVoices;

function speak(text) {
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 1.05;
  u.pitch = 0.85;
  const v = voices.find(v => v.lang.startsWith('en'));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}

function sendMsg() {
  const t = input.value.trim();
  if (!t) return;
  add('YOU: ' + t, 'user');
  input.value = '';
  askGemini(t);
}

document.getElementById('sendmsg').onclick = sendMsg;
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') sendMsg();
});

if (clearBtn) {
  clearBtn.onclick = () => {
    if (!confirm('Clear all J.A.R.V.I.S memory?')) return;
    MEMORY = [];
    saveMemory();
    chat.innerHTML = '';
    add('SYSTEM: Memory cleared.', 'ai');
  };
}
const userData = {
  name: {
    main: "SIDDHU",
    nickname: "Rocky"
  },
  college: "Raghu Engineering College",
  native: "Vijayawada",
  family: {
    parents: ["Sudhakar", "Ashwini"],
    brothers: ["Prabhu Kumar", "Sharon"],
    sisters: ["Sathvika", "Akhila"],
    relatives: {
      peddanannaPeddamma: ["Prabhakar", "Hepsiba"]
    },
    grandparents: ["Susheela", "Varadayya"]
  }
};

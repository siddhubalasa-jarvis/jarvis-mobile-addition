// ===== 1. API KEY =====
let API_KEY = localStorage.getItem('jarvis_key');
if (!API_KEY) {
  API_KEY = prompt('Enter your Gemini API Key:');
  if (API_KEY) localStorage.setItem('jarvis_key', API_KEY.trim());
}

// ===== 2. SMART MODELS =====
const MODELS = ["gemini-3.5-flash-lite", "gemini-flash-latest", "gemini-3.6-flash"];

const chat = document.getElementById('chat');
const input = document.getElementById('msg');
const micBtn = document.getElementById('mic-btn');
const sendBtn = document.getElementById('send');

function add(t, w) {
  if (!chat) return;
  const d = document.createElement('div');
  d.className = 'msg ' + w;
  d.innerText = t;
  chat.appendChild(d);
  chat.scrollTop = chat.scrollHeight;
}

// ===== 3. GEMINI BRAIN =====
async function callGemini(p) {
  if (!API_KEY) throw new Error("API key missing. Refresh and enter your key.");
  let lastErr = new Error("No model responded.");

  for (const m of MODELS) {
    try {
      const res = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/" + m + ":generateContent?key=" + encodeURIComponent(API_KEY),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: p }] }]
          })
        }
      );
      const data = await res.json();
      if (data.error) {
        lastErr = new Error(m + ": " + data.error.message);
        if (/high demand|temporar|quota|rate|unavailable|no longer available|deprecated|not found/i.test(data.error.message)) {
          continue;
        }
        throw lastErr;
      }
      if (data.candidates && data.candidates[0]?.content?.parts?.[0]?.text) {
        return data.candidates[0].content.parts[0].text;
      }
      lastErr = new Error(m + ": Empty response");
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}

async function askGemini(p) {
  add('J.A.R.V.I.S: Thinking...', 'ai');
  try {
    const reply = await callGemini(p);
    if (chat && chat.lastChild) {
      chat.lastChild.innerText = 'J.A.R.V.I.S: ' + reply;
    }
    speak(reply);
  } catch (e) {
    if (chat && chat.lastChild) {
      chat.lastChild.innerText = 'J.A.R.V.I.S: ERROR - ' + e.message;
    }
  }
}

// ===== 4. SPEECH RECOGNITION =====
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;

if (SR) {
  rec = new SR();
  rec.lang = 'en-US'; // Use 'te-IN' for Telugu
  rec.interimResults = false;

  rec.onresult = (e) => {
    const t = e.results[0][0].transcript;
    if (input) input.value = t;
    add('YOU: ' + t, 'user');
    askGemini(t);
  };

  rec.onerror = (e) => {
    add('MIC ERROR: ' + e.error, 'ai');
  };

  rec.onend = () => {
    if (micBtn) micBtn.classList.remove('listening');
  };
}

if (micBtn) {
  micBtn.onclick = () => {
    if (!rec) {
      add('ERROR: Speech recognition not supported in this browser.', 'ai');
      return;
    }
    try {
      micBtn.classList.add('listening');
      rec.start();
    } catch (err) {
      add('MIC ERROR: ' + err.message, 'ai');
    }
  };
}

// ===== 5. TEXT-TO-SPEECH =====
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
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(t);
  u.rate = 1.05;
  u.pitch = 0.85;
  const v = voices.find(voice => voice.lang && voice.lang.startsWith('en'));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}

// ===== 6. TEXT SEND BUTTON =====
if (sendBtn) {
  sendBtn.onclick = () => {
    if (!input) return;
    const t = input.value.trim();
    if (!t) return;
    add('YOU: ' + t, 'user');
    input.value = '';
    askGemini(t);
  };
}

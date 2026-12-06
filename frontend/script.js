// ===== 1. API KEY (Safe: browser lo mathrame) =====
let API_KEY = localStorage.getItem('jarvis_key');
if (!API_KEY) {
  API_KEY = prompt('Enter your Gemini API Key:');
  if (API_KEY) localStorage.setItem('jarvis_key', API_KEY);
}

// ===== 2. SMART MODELS (Okati fail ayithe next auto try) =====
const MODELS = ["gemini-3.6-flash", "gemini-flash-latest"];

const chat = document.getElementById('chat');
const input = document.getElementById('msg');
const micBtn = document.getElementById('mic-btn');

// ===== 3. TOOLS (THE HANDS) =====
async function handleTools(text) {
  const t = text.toLowerCase();

  // 1. Time
  if (/\btime\b/.test(t) || t.includes('టైమ్') || t.includes('సమయం')) {
    return 'The time is ' + new Date().toLocaleTimeString() + ', Boss.';
  }

  // 2. Weather
  if (t.includes('weather') || t.includes('వాతావరణం')) {
    return await new Promise((res) => {
      navigator.geolocation.getCurrentPosition(async (p) => {
        try {
          const r = await fetch(
            `https://api.open-meteo.com/v1/forecast?latitude=${p.coords.latitude}&longitude=${p.coords.longitude}&current_weather=true`
          );
          const d = await r.json();
          res(`It is ${d.current_weather.temperature} degrees Celsius now, Boss.`);
        } catch (e) {
          res('Weather service error, Boss.');
        }
      }, () => res("I need location permission for weather, Boss."));
    });
  }

  // 3. Timer
  const m = t.match(/(\d+)\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?)/i);
  if ((t.includes('timer') || t.includes('టైమర్')) && m) {
    const amount = parseInt(m[1]);
    const unit = m[2].toLowerCase();
    const factor = /^(hours?|hrs?|h)/.test(unit)
      ? 3600000
      : /^(seconds?|secs?|s)/.test(unit)
      ? 1000
      : 60000;
    const duration = amount * factor;
    setTimeout(() => speak(`టైమర్ పూర్తయింది! ${amount} ${unit} అయ్యాయి.`), duration);
    return `Timer set for ${amount} ${unit}.`;
  }

  // 4. Translate
  if (t.includes('translate')) {
    const q = text.replace(/translate (this )?/i, '').trim() || 'hello';
    try {
      const r = await fetch(
        'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(q) + '&langpair=en|te'
      );
      const d = await r.json();
      return 'In Telugu: ' + d.responseData.translatedText;
    } catch (e) {
      return 'Translate error, Boss.';
    }
  }

  // 5. YouTube Play
  if (t.includes('play ') || t.includes('youtube ')) {
    const q = text.replace(/play |youtube (search )?/i, '').trim();
    if (q) {
      window.open('https://www.youtube.com/results?search_query=' + encodeURIComponent(q));
    }
    return 'Searching YouTube for ' + q + ', Boss.';
  }

  return null; // Tool match కాకపోతే Gemini Brain కి వెళ్తుంది
}

// ===== 4. GEMINI BRAIN (auto-fallback) =====
async function callGemini(p) {
  let lastErr;
  for (const m of MODELS) {
    try {
      const res = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/" + m + ":generateContent?key=" + API_KEY,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents: [{ parts: [{ text: p }] }] })
        }
      );
      const data = await res.json();
      if (data.error) {
        lastErr = new Error(data.error.message);
        if (/high demand|temporarily|quota|rate|unavailable|no longer available|deprecated/i.test(data.error.message)) continue;
        throw lastErr;
      }
      return data.candidates[0].content.parts[0].text;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}

async function askGemini(p) {
  add('J.A.R.V.I.S: Thinking...', 'ai');
  try {
    // Mundu local tools ni check chestundi
    const toolReply = await handleTools(p);
    if (toolReply) {
      chat.lastChild.innerText = 'J.A.R.V.I.S: ' + toolReply;
      speak(toolReply);
      return;
    }

    // Tool match kakapothe Gemini ki velthundi
    const reply = await callGemini(p);
    chat.lastChild.innerText = 'J.A.R.V.I.S: ' + reply;
    speak(reply);
  } catch (e) {
    chat.lastChild.innerText = 'J.A.R.V.I.S: ERROR - ' + e.message;
  }
}

// ===== 5. SPEECH RECOGNITION (Vindam) =====
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const rec = new SR();
rec.lang = 'en-US'; // Telugu ki 'te-IN'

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

// ===== 6. TEXT-TO-SPEECH (Matladadam) =====
let voices = [];
function loadVoices() {
  voices = speechSynthesis.getVoices();
}
loadVoices();
speechSynthesis.onvoiceschanged = loadVoices;

function speak(t) {
  const u = new SpeechSynthesisUtterance(t);
  u.rate = 1.05;
  u.pitch = 0.85;
  const v = voices.find((v) => v.lang.startsWith('en'));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}

// ===== 7. TEXT SEND BUTTON & ENTER KEY =====
function sendMessage() {
  const t = input.value.trim();
  if (!t) return;
  add('YOU: ' + t, 'user');
  input.value = '';
  askGemini(t);
}

document.getElementById('send').onclick = sendMessage;
input.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') sendMessage();
});

function add(t, w) {
  const d = document.createElement('div');
  d.className = 'msg ' + w;
  d.innerText = t;
  chat.appendChild(d);
  chat.scrollTop = chat.scrollHeight;
}

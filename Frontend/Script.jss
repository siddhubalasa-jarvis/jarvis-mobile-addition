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

// ===== SPOTIFY CONFIG (PKCE OAUTH) =====
const SPOTIFY_CLIENT_ID = 'YOUR_SPOTIFY_CLIENT_ID';
const SPOTIFY_REDIRECT_URI = window.location.origin + window.location.pathname;
const SPOTIFY_SCOPES = [
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-read-currently-playing'
].join(' ');

function generateRandomString(length = 64) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  const arr = new Uint8Array(length);
  crypto.getRandomValues(arr);
  return Array.from(arr, b => chars[b % chars.length]).join('');
}

async function generateCodeChallenge(verifier) {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function loginSpotify() {
  if (!SPOTIFY_CLIENT_ID || SPOTIFY_CLIENT_ID === 'YOUR_SPOTIFY_CLIENT_ID') {
    return 'Please set your SPOTIFY_CLIENT_ID in script.js first, Boss.';
  }
  const verifier = generateRandomString(64);
  const challenge = await generateCodeChallenge(verifier);
  localStorage.setItem('spotify_code_verifier', verifier);

  const params = new URLSearchParams({
    client_id: SPOTIFY_CLIENT_ID,
    response_type: 'code',
    redirect_uri: SPOTIFY_REDIRECT_URI,
    scope: SPOTIFY_SCOPES,
    code_challenge_method: 'S256',
    code_challenge: challenge
  });

  window.location.href = `https://accounts.spotify.com/authorize?${params.toString()}`;
  return 'Redirecting to Spotify login, Boss...';
}

async function handleSpotifyCallback() {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  const verifier = localStorage.getItem('spotify_code_verifier');
  if (!code || !verifier) return;

  try {
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: SPOTIFY_CLIENT_ID,
        grant_type: 'authorization_code',
        code,
        redirect_uri: SPOTIFY_REDIRECT_URI,
        code_verifier: verifier
      })
    });
    const data = await res.json();
    if (data.access_token) {
      const tokenPayload = {
        access_token: data.access_token,
        refresh_token: data.refresh_token || localStorage.getItem('spotify_refresh_token') || '',
        expires_at: Date.now() + (data.expires_in || 3600) * 1000
      };
      localStorage.setItem('spotify_token', JSON.stringify(tokenPayload));
      if (data.refresh_token) {
        localStorage.setItem('spotify_refresh_token', data.refresh_token);
      }
      window.history.replaceState({}, document.title, SPOTIFY_REDIRECT_URI);
    }
  } catch (e) {
    console.warn('Spotify token exchange failed:', e);
  }
}

async function refreshSpotifyToken(refreshToken) {
  if (!refreshToken || !SPOTIFY_CLIENT_ID) return null;
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: SPOTIFY_CLIENT_ID,
      grant_type: 'refresh_token',
      refresh_token: refreshToken
    })
  });
  const data = await res.json();
  if (!data.access_token) return null;

  const updated = {
    access_token: data.access_token,
    refresh_token: data.refresh_token || refreshToken,
    expires_at: Date.now() + (data.expires_in || 3600) * 1000
  };
  localStorage.setItem('spotify_token', JSON.stringify(updated));
  return updated.access_token;
}

async function getSpotifyToken() {
  const raw = localStorage.getItem('spotify_token');
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed.access_token && Date.now() < (parsed.expires_at || 0) - 15000) {
      return parsed.access_token;
    }
    const rt = parsed.refresh_token || localStorage.getItem('spotify_refresh_token');
    if (rt) {
      return await refreshSpotifyToken(rt);
    }
  } catch {
    return null;
  }
  return null;
}

async function spotifyPlayOrSearch(queryText) {
  const cleanQuery = queryText
    .replace(/\b(on spotify|spotify|play|song|music|track)\b/gi, '')
    .trim();

  if (!cleanQuery) {
    return 'Please tell me which song, artist, or playlist to play on Spotify, Boss.';
  }

  const token = await getSpotifyToken();
  if (!token) {
    return await loginSpotify();
  }

  try {
    const searchRes = await fetch(
      `https://api.spotify.com/v1/search?q=${encodeURIComponent(cleanQuery)}&type=track&limit=1`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const searchData = await searchRes.json();
    const track = searchData?.tracks?.items?.[0];

    if (!track) {
      return `I couldn't find "${cleanQuery}" on Spotify, Boss.`;
    }

    const trackName = track.name;
    const artistName = track.artists?.[0]?.name || 'Unknown Artist';
    const trackUri = track.uri;
    const externalUrl = track.external_urls?.spotify;

    const playRes = await fetch('https://api.spotify.com/v1/me/player/play', {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ uris: [trackUri] })
    });

    if (playRes.status === 204 || playRes.ok) {
      return `Playing "${trackName}" by ${artistName} on Spotify, Boss.`;
    }

    if (externalUrl) {
      window.open(externalUrl, '_blank', 'noopener,noreferrer');
    }
    return `Found "${trackName}" by ${artistName} on Spotify, Boss. (Open an active Spotify device if direct playback didn't start.)`;
  } catch (e) {
    return 'Spotify service error, Boss.';
  }
}

handleSpotifyCallback();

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

// ===== 3. TOOLS (THE HANDS) - 6 TOOLS =====
async function handleTools(text) {
  const t = String(text || '').toLowerCase();

  // 1. Time
  if (/\btime\b/.test(t) || t.includes('టైమ్') || t.includes('సమయం')) {
    return 'The time is ' + new Date().toLocaleTimeString() + ', Boss.';
  }

  // 2. Weather
  if (t.includes('weather') || t.includes('వాతావరణం')) {
    if (!navigator.geolocation) {
      return 'Geolocation is not supported on this device, Boss.';
    }
    return await new Promise(res => {
      navigator.geolocation.getCurrentPosition(
        async p => {
          try {
            const r = await fetch(
              `https://api.open-meteo.com/v1/forecast?latitude=${p.coords.latitude}&longitude=${p.coords.longitude}&current_weather=true`
            );
            const d = await r.json();
            res(`It is ${d.current_weather.temperature} degrees Celsius now, Boss.`);
          } catch (e) {
            res('Weather service error, Boss.');
          }
        },
        () => res('I need location permission for weather, Boss.')
      );
    });
  }

  // 3. Timer
  const m = t.match(/(\d+)\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?)/i);
  if ((t.includes('timer') || t.includes('టైమర్')) && m) {
    const amount = parseInt(m[1], 10);
    const unit = m[2].toLowerCase();
    const factor = /^(hours?|hrs?)$/.test(unit)
      ? 3600000
      : /^(seconds?|secs?)$/.test(unit)
      ? 1000
      : 60000;
    const duration = amount * factor;
    setTimeout(() => {
      if (typeof speak === 'function') {
        speak(`టైమర్ పూర్తయింది! ${amount} ${unit} అయ్యాయి.`);
      }
    }, duration);
    return `Timer set for ${amount} ${unit}.`;
  }

  // 4. Translate
  if (t.includes('translate')) {
    const q = text.replace(/translate (this )?/i, '').trim() || 'Hello';
    try {
      const r = await fetch(
        `https://api.mymemory.translated.net/get?q=${encodeURIComponent(q)}&langpair=en|te`
      );
      const d = await r.json();
      return 'In Telugu: ' + (d?.responseData?.translatedText || 'No translation found');
    } catch (e) {
      return 'Translate error, Boss.';
    }
  }

  // 5. YouTube Play
  if ((t.includes('play ') || t.includes('youtube ')) && !t.includes('spotify')) {
    const q = text.replace(/play |youtube (search )?/i, '').trim();
    if (q) {
      window.open(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`, '_blank', 'noopener,noreferrer');
    }
    return `Searching YouTube for "${q}", Boss.`;
  }

  // 6. Spotify Play
  if (t.includes('spotify')) {
    return await spotifyPlayOrSearch(text);
  }

  return null; // Tool match kakapothe Gemini Brain ki veltundi
}

// ===== 4. GEMINI BRAIN (MEMORY + TOOLS INTEGRATED) =====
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
    if (typeof handleTools === 'function') {
      const toolReply = await handleTools(p);
      if (toolReply) {
        MEMORY.push({ role: 'user', text: p });
        MEMORY.push({ role: 'model', text: toolReply });
        saveMemory();
        if (aiMsgEl) aiMsgEl.innerText = 'J.A.R.V.I.S: ' + toolReply;
        speak(toolReply);
        return;
      }
    }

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

// ===== 5. VISION ENGINE (EYES) =====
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

// ===== 6. VOICE & UTILS =====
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

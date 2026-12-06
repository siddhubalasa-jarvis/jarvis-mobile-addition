// ===== 4. MIC BUTTON (Speech to Text) =====
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

if (micBtn && SpeechRecognition) {
  const recognition = new SpeechRecognition();
  recognition.lang = 'en-US'; // Change to 'te-IN' if you want Telugu voice input
  recognition.interimResults = false;

  micBtn.addEventListener('click', () => {
    try {
      recognition.start();
    } catch (err) {
      console.log('Mic already active or error:', err);
    }
  });

  recognition.onstart = () => {
    micBtn.classList.add('listening');
    if (input) input.placeholder = 'Listening...';
  };

  recognition.onresult = (event) => {
    const transcript = event.results[0][0].transcript;
    if (input) input.value = transcript;
    if (typeof add === 'function') add('You: ' + transcript, 'user');
    askGemini(transcript);
  };

  recognition.onerror = (event) => {
    console.error('Speech error:', event.error);
    alert('Mic error: ' + event.error);
  };

  recognition.onend = () => {
    micBtn.classList.remove('listening');
    if (input) input.placeholder = 'Ask J.A.R.V.I.S...';
  };
} else if (micBtn) {
  micBtn.addEventListener('click', () => {
    alert('Speech Recognition is not supported in this browser.');
  });
}

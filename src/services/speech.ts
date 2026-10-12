// ElevenLabs TTS with browser SpeechSynthesis fallback

let currentAudio: HTMLAudioElement | null = null;
let currentAudioUrl: string | null = null;

// Pre-load voices for browser TTS fallback
if (typeof window !== 'undefined' && window.speechSynthesis) {
  window.speechSynthesis.getVoices();
  window.speechSynthesis.onvoiceschanged = () => {
    window.speechSynthesis.getVoices();
  };
}

const DIGIT_PL: Record<string, string> = {
  '0': 'zero',
  '1': 'jeden',
  '2': 'dwa',
  '3': 'trzy',
  '4': 'cztery',
  '5': 'pięć',
  '6': 'sześć',
  '7': 'siedem',
  '8': 'osiem',
  '9': 'dziewięć',
};

/** Read phone digits naturally in Polish (not as a huge number). */
function digitsToSpokenPolish(digits: string): string {
  const groups: string[] = [];
  for (let i = 0; i < digits.length; i += 3) {
    const chunk = digits.slice(i, i + 3);
    groups.push(
      [...chunk]
        .map((d) => DIGIT_PL[d] ?? d)
        .join(' ')
    );
  }
  return groups.join(', ');
}

/**
 * Expand phone-like sequences so TTS says them digit-by-digit.
 * Keeps ordinary numbers (prices, years, counts) unchanged.
 */
function expandPhoneNumbersForSpeech(text: string): string {
  // +48 601… / +48601… → spoken country code, then digits below
  let out = text.replace(/\+48[\s\-.]*/g, 'plus cztery osiem ');

  // Separated phones: 601-234-567, 601 234 567, (22) 800-11-22
  out = out.replace(
    /(?<![\wÀ-ž])(?:\(?\d{2,3}\)?[\s\-./]*){2,5}\d{2,4}(?![\wÀ-ž])/g,
    (match) => {
      const digits = match.replace(/\D/g, '');
      if (digits.length < 7 || digits.length > 15) return match;
      return digitsToSpokenPolish(digits);
    }
  );

  // Compact Polish mobiles / landlines: 9 digits (optional leading 0 → 10)
  out = out.replace(/(?<!\d)0?\d{9}(?!\d)/g, (match) =>
    digitsToSpokenPolish(match)
  );

  return out;
}

function cleanSpeechText(text: string): string {
  return expandPhoneNumbersForSpeech(
    text
      .replace(/\*\*/g, '')
      .replace(/\*/g, '')
      .replace(/#+/g, '')
      .replace(/`/g, '')
      .trim()
  );
}

function pickPolishVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang === 'pl-PL') ||
    voices.find((v) => v.lang.toLowerCase().startsWith('pl')) ||
    voices.find((v) => /polish|polski/i.test(v.name))
  );
}

function speakWithBrowser(
  text: string,
  onStart?: () => void,
  onEnd?: () => void
) {
  if (typeof window === 'undefined' || !window.speechSynthesis) {
    if (onEnd) onEnd();
    return;
  }

  const run = () => {
    try {
      window.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'pl-PL';
      utterance.rate = 1.05;
      utterance.pitch = 1.0;

      const plVoice = pickPolishVoice();
      if (plVoice) {
        utterance.voice = plVoice;
      }

      if (onStart) {
        utterance.onstart = () => onStart();
      }
      if (onEnd) {
        utterance.onend = () => onEnd();
        utterance.onerror = () => onEnd();
      }

      window.speechSynthesis.speak(utterance);
    } catch {
      if (onEnd) onEnd();
    }
  };

  // Mobile Chrome often loads voices asynchronously.
  if (window.speechSynthesis.getVoices().length === 0) {
    const onVoices = () => {
      window.speechSynthesis.onvoiceschanged = null;
      run();
    };
    window.speechSynthesis.onvoiceschanged = onVoices;
    window.setTimeout(run, 300);
    return;
  }

  run();
}

/**
 * Prefer ElevenLabs via server endpoint; fall back to browser SpeechSynthesis.
 */
export function speakText(
  text: string,
  onStart?: () => void,
  onEnd?: () => void,
  voiceId?: string
) {
  const cleanText = cleanSpeechText(text);
  if (!cleanText) {
    if (onEnd) onEnd();
    return;
  }

  stopSpeaking();

  void (async () => {
    try {
      const { authHeaders } = await import('./supabaseClient');
      const response = await fetch('/api/tts', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({ text: cleanText, voiceId }),
      });

      if (!response.ok) {
        speakWithBrowser(cleanText, onStart, onEnd);
        return;
      }

      const blob = await response.blob();
      if (!blob.size) {
        speakWithBrowser(cleanText, onStart, onEnd);
        return;
      }

      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      currentAudio = audio;
      currentAudioUrl = url;

      audio.onplay = () => {
        if (onStart) onStart();
      };
      audio.onended = () => {
        if (currentAudioUrl) URL.revokeObjectURL(currentAudioUrl);
        currentAudio = null;
        currentAudioUrl = null;
        if (onEnd) onEnd();
      };
      audio.onerror = () => {
        if (currentAudioUrl) URL.revokeObjectURL(currentAudioUrl);
        currentAudio = null;
        currentAudioUrl = null;
        speakWithBrowser(cleanText, onStart, onEnd);
      };

      await audio.play();
    } catch {
      speakWithBrowser(cleanText, onStart, onEnd);
    }
  })();
}

export function stopSpeaking() {
  if (currentAudio) {
    try {
      currentAudio.pause();
      currentAudio.removeAttribute('src');
      currentAudio.load();
    } catch {}
    currentAudio = null;
  }
  if (currentAudioUrl) {
    URL.revokeObjectURL(currentAudioUrl);
    currentAudioUrl = null;
  }
  if (typeof window !== 'undefined' && window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
}

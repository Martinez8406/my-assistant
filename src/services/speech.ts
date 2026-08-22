// Browser Speech Recognition + ElevenLabs TTS (with browser fallback)

// Type definitions for Web Speech API
interface SpeechRecognitionEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      [index: number]: {
        transcript: string;
        confidence: number;
      };
      isFinal: boolean;
    };
  };
}

interface SpeechRecognitionErrorEvent {
  error: string;
  message?: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives?: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  }
}

let recognitionInstance: SpeechRecognitionInstance | null = null;
let currentAudio: HTMLAudioElement | null = null;
let currentAudioUrl: string | null = null;
let recognitionSessionId = 0;
let recognitionStopRequested = false;
let flushActiveRecognition: (() => void) | null = null;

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

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function startSpeechRecognition(
  onInterim: (text: string) => void,
  onFinal: (text: string) => void,
  onStart: () => void,
  onEnd: () => void,
  onError: (err: string) => void
): boolean {
  if (!isSpeechRecognitionSupported()) {
    onError('Przeglądarka nie obsługuje rozpoznawania mowy. Możesz pisać na klawiaturze.');
    return false;
  }

  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) return false;

  // Free playback path — TTS and recognition share the audio stack on Windows.
  stopSpeaking();

  if (flushActiveRecognition) {
    flushActiveRecognition();
    flushActiveRecognition = null;
  }

  recognitionStopRequested = true;
  recognitionSessionId += 1;
  if (recognitionInstance) {
    try {
      recognitionInstance.abort();
    } catch {
      try {
        recognitionInstance.stop();
      } catch {}
    }
    recognitionInstance = null;
  }

  const sessionId = ++recognitionSessionId;
  recognitionStopRequested = false;

  let submitted = false;
  let finished = false;
  let startedOnce = false;
  let committed = '';
  let pending = '';
  let networkErrors = 0;

  const recognition = new SpeechRec();
  recognition.lang = 'pl-PL';
  // Restart-on-end is more reliable than continuous on Chrome/Edge.
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  const submitIfAny = (): boolean => {
    const text = `${committed} ${pending}`.replace(/\s+/g, ' ').trim();
    if (submitted) return false;
    submitted = true;
    recognitionStopRequested = true;
    if (text) {
      onFinal(text);
      return true;
    }
    return false;
  };

  const finish = () => {
    if (finished) return;
    finished = true;
    if (flushActiveRecognition === flush) {
      flushActiveRecognition = null;
    }
    if (recognitionInstance === recognition) {
      recognitionInstance = null;
    }
    onEnd();
  };

  const flush = () => {
    submitIfAny();
    finish();
  };

  flushActiveRecognition = flush;

  const tryStart = () => {
    if (sessionId !== recognitionSessionId || recognitionStopRequested || submitted) {
      return;
    }
    try {
      recognition.start();
    } catch (err: unknown) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'InvalidStateError') return;
      const message =
        err instanceof Error ? err.message : 'Nie udało się uruchomić mikrofonu';
      onError(message);
      finish();
    }
  };

  recognition.onstart = () => {
    if (sessionId !== recognitionSessionId) return;
    if (!startedOnce) {
      startedOnce = true;
      onStart();
    }
  };

  recognition.onresult = (event: SpeechRecognitionEvent) => {
    if (sessionId !== recognitionSessionId || submitted) return;

    let interim = '';
    let finals = '';

    for (let i = event.resultIndex; i < event.results.length; ++i) {
      const piece = event.results[i][0]?.transcript || '';
      if (event.results[i].isFinal) {
        finals += piece;
      } else {
        interim += piece;
      }
    }

    if (finals) {
      committed = `${committed} ${finals}`.replace(/\s+/g, ' ').trim();
      pending = '';
      onInterim(committed);
    }

    if (interim) {
      pending = interim;
      onInterim(`${committed} ${pending}`.replace(/\s+/g, ' ').trim());
    }
  };

  recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
    if (sessionId !== recognitionSessionId) return;

    if (event.error === 'no-speech' || event.error === 'aborted') {
      return;
    }

    if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
      recognitionStopRequested = true;
      onError('Brak zgody na mikrofon. Zezwól w przeglądarce i spróbuj ponownie.');
      return;
    }

    if (event.error === 'audio-capture') {
      recognitionStopRequested = true;
      onError('Nie wykryto mikrofonu. Sprawdź urządzenie audio w systemie.');
      return;
    }

    if (event.error === 'network') {
      networkErrors += 1;
      if (networkErrors >= 2) {
        recognitionStopRequested = true;
        onError(
          'Usługa rozpoznawania mowy nie działa (sieć). Sprawdź internet albo wpisz polecenie.'
        );
      }
      return;
    }

    console.warn('Speech recognition error:', event.error);
  };

  recognition.onend = () => {
    if (sessionId !== recognitionSessionId) return;

    if (recognitionStopRequested || submitted) {
      submitIfAny();
      finish();
      return;
    }

    // Keep listening while the mic is held — Chrome often ends after a pause.
    window.setTimeout(tryStart, 180);
  };

  recognitionInstance = recognition;

  // Do NOT open getUserMedia first — on Windows it can lock the mic so
  // SpeechRecognition hears silence. Start recognition directly.
  window.setTimeout(tryStart, 60);

  return true;
}

export function stopSpeechRecognition() {
  recognitionStopRequested = true;
  const sessionAtStop = recognitionSessionId;

  const flushNow = () => {
    if (flushActiveRecognition) {
      flushActiveRecognition();
      flushActiveRecognition = null;
    }
  };

  if (recognitionInstance) {
    try {
      recognitionInstance.stop();
    } catch {
      flushNow();
      return;
    }
    window.setTimeout(() => {
      if (sessionAtStop !== recognitionSessionId) return;
      flushNow();
    }, 900);
    return;
  }

  flushNow();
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
  onEnd?: () => void
) {
  const cleanText = cleanSpeechText(text);
  if (!cleanText) {
    if (onEnd) onEnd();
    return;
  }

  stopSpeaking();

  void (async () => {
    try {
      const response = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: cleanText }),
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

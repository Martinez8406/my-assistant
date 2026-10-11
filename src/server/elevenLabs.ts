import https from 'https';

export const DEFAULT_VOICE_ID = 'JBFqnCBsd6RMkjVDRZzb';
export const DEFAULT_MODEL_ID = 'eleven_v4';

export type AssistantVoice = {
  voiceId: string;
  name: string;
  category: string;
  gender: string;
};

export const FALLBACK_VOICES: AssistantVoice[] = [
  { voiceId: 'JBFqnCBsd6RMkjVDRZzb', name: 'George', category: 'premade', gender: 'male' },
  { voiceId: 'EXAVITQu4vr4xnSDxMaL', name: 'Sarah', category: 'premade', gender: 'female' },
  { voiceId: 'XB0fDUnXU5powFXDhCwa', name: 'Charlotte', category: 'premade', gender: 'female' },
  { voiceId: 'Xb7hH8MSUJpSbSDYk0k2', name: 'Alice', category: 'premade', gender: 'female' },
  { voiceId: 'nPczCjzI2devNBz1zQrb', name: 'Brian', category: 'premade', gender: 'male' },
  { voiceId: 'onwK4e9ZLuTAKqWW03F9', name: 'Daniel', category: 'premade', gender: 'male' },
  { voiceId: 'pFZP5JQG7xk7SV2X2K7b', name: 'Lily', category: 'premade', gender: 'female' },
  { voiceId: 'cgSgspJ2msm6clMCkdW9', name: 'Jessica', category: 'premade', gender: 'female' },
];

const VOICE_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;

export function sanitizeVoiceId(raw: unknown, fallback = DEFAULT_VOICE_ID): string {
  if (typeof raw === 'string' && VOICE_ID_RE.test(raw.trim())) {
    return raw.trim();
  }
  return fallback;
}

async function elevenLabsJson(
  path: string,
  apiKey: string
): Promise<{ statusCode: number; json: unknown }> {
  if (process.env.VERCEL || process.env.ELEVENLABS_USE_FETCH === '1') {
    const res = await fetch(`https://api.elevenlabs.io${path}`, {
      headers: { 'xi-api-key': apiKey, Accept: 'application/json' },
    });
    const json = await res.json().catch(() => null);
    return { statusCode: res.status, json };
  }

  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: 'api.elevenlabs.io',
        path,
        method: 'GET',
        headers: { 'xi-api-key': apiKey, Accept: 'application/json' },
        rejectUnauthorized: false,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json: unknown = null;
          try {
            json = JSON.parse(text);
          } catch {
            json = null;
          }
          resolve({ statusCode: res.statusCode || 500, json });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export async function listElevenLabsVoices(apiKey: string): Promise<AssistantVoice[]> {
  const { statusCode, json } = await elevenLabsJson('/v1/voices?show_legacy=false', apiKey);
  const payload = isRecord(json) ? json : {};
  const raw = Array.isArray(payload.voices) ? payload.voices : [];

  const mapped: AssistantVoice[] = raw
    .map((item) => {
      const voice = isRecord(item) ? item : {};
      const labels = isRecord(voice.labels) ? voice.labels : {};
      return {
        voiceId: typeof voice.voice_id === 'string' ? voice.voice_id : '',
        name: typeof voice.name === 'string' && voice.name.trim() ? voice.name.trim() : 'Głos',
        category: typeof voice.category === 'string' ? voice.category : 'premade',
        gender: typeof labels.gender === 'string' ? labels.gender : '',
      };
    })
    .filter((voice) => VOICE_ID_RE.test(voice.voiceId));

  if (statusCode >= 200 && statusCode < 300 && mapped.length > 0) {
    const own = mapped.filter((voice) =>
      ['cloned', 'generated', 'professional'].includes(voice.category)
    );
    const rest = mapped.filter((voice) => !own.some((item) => item.voiceId === voice.voiceId));
    own.sort((a, b) => a.name.localeCompare(b.name, 'pl'));
    rest.sort((a, b) => a.name.localeCompare(b.name, 'pl'));
    return [...own, ...rest];
  }

  if (statusCode < 200 || statusCode >= 300) {
    console.warn('ElevenLabs voices list failed with status:', statusCode);
  }
  return FALLBACK_VOICES;
}

export async function loadAssistantVoices(): Promise<{
  voices: AssistantVoice[];
  defaultVoiceId: string;
}> {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  const defaultVoiceId = sanitizeVoiceId(process.env.ELEVENLABS_VOICE_ID);
  if (!apiKey) {
    return { voices: FALLBACK_VOICES, defaultVoiceId };
  }
  try {
    const voices = await listElevenLabsVoices(apiKey);
    if (!voices.some((voice) => voice.voiceId === defaultVoiceId)) {
      const fallback = FALLBACK_VOICES.find((voice) => voice.voiceId === defaultVoiceId);
      if (fallback) voices.unshift(fallback);
    }
    return { voices, defaultVoiceId };
  } catch (error) {
    console.warn('Could not list ElevenLabs voices', error);
    return { voices: FALLBACK_VOICES, defaultVoiceId };
  }
}

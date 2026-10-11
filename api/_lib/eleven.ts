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

export async function loadAssistantVoices(): Promise<{
  voices: AssistantVoice[];
  defaultVoiceId: string;
}> {
  const defaultVoiceId = sanitizeVoiceId(process.env.ELEVENLABS_VOICE_ID);
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    return { voices: FALLBACK_VOICES, defaultVoiceId };
  }

  try {
    const res = await fetch('https://api.elevenlabs.io/v1/voices?show_legacy=false', {
      headers: { 'xi-api-key': apiKey, Accept: 'application/json' },
    });
    const json = (await res.json().catch(() => null)) as { voices?: unknown } | null;
    const raw = Array.isArray(json?.voices) ? json.voices : [];
    const mapped: AssistantVoice[] = raw
      .map((item) => {
        const voice = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        const labels =
          voice.labels && typeof voice.labels === 'object'
            ? (voice.labels as Record<string, unknown>)
            : {};
        return {
          voiceId: typeof voice.voice_id === 'string' ? voice.voice_id : '',
          name: typeof voice.name === 'string' && voice.name.trim() ? voice.name.trim() : 'Głos',
          category: typeof voice.category === 'string' ? voice.category : 'premade',
          gender: typeof labels.gender === 'string' ? labels.gender : '',
        };
      })
      .filter((voice) => VOICE_ID_RE.test(voice.voiceId));

    if (res.ok && mapped.length > 0) {
      return { voices: mapped, defaultVoiceId };
    }
  } catch (error) {
    console.warn('Could not list ElevenLabs voices', error);
  }

  return { voices: FALLBACK_VOICES, defaultVoiceId };
}

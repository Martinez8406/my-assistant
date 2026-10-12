export const DEFAULT_VOICE_ID = '21m00Tcm4TlvDq8ikWAM';
export const DEFAULT_MODEL_ID = 'eleven_v4';

export type AssistantVoice = {
  voiceId: string;
  name: string;
  category: string;
  gender: string;
};

/** Free API may only use ElevenLabs Default voices, not Voice Library (George, Sarah, …). */
export const FALLBACK_VOICES: AssistantVoice[] = [
  { voiceId: '21m00Tcm4TlvDq8ikWAM', name: 'Rachel', category: 'default', gender: 'female' },
  { voiceId: 'MF3mGyEYCl7XYWbV9V6O', name: 'Elli', category: 'default', gender: 'female' },
  { voiceId: 'AZnzlk1XvdvUeBnXmlld', name: 'Domi', category: 'default', gender: 'female' },
  { voiceId: 'piTKgcLEGmPE4e6mEKli', name: 'Nicole', category: 'default', gender: 'female' },
  { voiceId: 'pNInz6obpgDQGcFmaJgB', name: 'Adam', category: 'default', gender: 'male' },
  { voiceId: 'ErXwobaYiN019PkySvjV', name: 'Antoni', category: 'default', gender: 'male' },
  { voiceId: 'TxGEqnHWrfWFTfGW9XjX', name: 'Josh', category: 'default', gender: 'male' },
  { voiceId: 'VR6AewLTigWG4xSOukaG', name: 'Arnold', category: 'default', gender: 'male' },
];

const ALLOWED_VOICE_IDS = new Set(FALLBACK_VOICES.map((voice) => voice.voiceId));

export function sanitizeVoiceId(raw: unknown, fallback = DEFAULT_VOICE_ID): string {
  if (typeof raw === 'string' && ALLOWED_VOICE_IDS.has(raw.trim())) {
    return raw.trim();
  }
  return fallback;
}

export async function loadAssistantVoices(): Promise<{
  voices: AssistantVoice[];
  defaultVoiceId: string;
}> {
  return {
    voices: FALLBACK_VOICES,
    defaultVoiceId: sanitizeVoiceId(process.env.ELEVENLABS_VOICE_ID),
  };
}
